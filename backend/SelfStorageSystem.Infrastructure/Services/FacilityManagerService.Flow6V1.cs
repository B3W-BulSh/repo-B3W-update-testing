using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Common;

namespace SelfStorageSystem.Infrastructure.Services;

public partial class FacilityManagerService
{
    public async Task<ManagerLiquidateAgreementResultDto> LiquidateAgreementAsync(
        long agreementId,
        ManagerLiquidateAgreementRequest request,
        long currentUserId,
        bool isSystemAdmin,
        CancellationToken cancellationToken = default)
    {
        // Acquire the agreement update lock before reading its balances. Serializable holds
        // invoice, allocation and notice reads through commit, including competing inserts.
        var sql = _dbContext.Database.IsSqlServer();
        await using var tx = sql && _dbContext.Database.CurrentTransaction == null
            ? await _dbContext.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, cancellationToken)
            : null;
        var agreements = sql
            ? _dbContext.RentalAgreements.FromSqlInterpolated(
                $"SELECT * FROM [core].[rental_agreements] WITH (UPDLOCK, HOLDLOCK) WHERE [id] = {agreementId}")
                .AsSplitQuery()
            : _dbContext.RentalAgreements.AsQueryable();
        var agreement = await agreements
            .Include(a => a.Facility)
            .Include(a => a.UnitAllocations)
                .ThenInclude(ua => ua.StorageUnit)
            .Include(a => a.AccessCredentials)
            .Include(a => a.Invoices)
            .Include(a => a.DelinquencyCases)
            .FirstOrDefaultAsync(a => a.Id == agreementId, cancellationToken);

        if (agreement == null)
            throw AppException.FromError(ManagerErrors.AgreementNotFound);

        await EnsureFacilityAccessAsync(agreement.FacilityId, currentUserId, isSystemAdmin, cancellationToken);

        if (agreement.Status is RentalAgreementStatusConstants.Terminated or RentalAgreementStatusConstants.Completed or RentalAgreementStatusConstants.Cancelled or "closed")
            throw AppException.FromError(ManagerErrors.AlreadyLiquidated);

        var now = _clock.GetUtcNow();
        if (agreement.Status != RentalAgreementStatusConstants.Defaulted)
            throw AppException.FromError(ManagerErrors.CannotLiquidateAgreement);

        var tz = TimeZoneHelper.ResolveTimeZone(agreement.Facility?.Timezone);
        var localToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, tz).DateTime);

        try
        {
            var activeAlloc = agreement.UnitAllocations.FirstOrDefault(ua => ua.Status == AllocationStatusConstants.Active);
            var unit = activeAlloc?.StorageUnit;
            if (activeAlloc == null || unit == null)
                throw AppException.FromError(ManagerErrors.LiquidationMissingActiveAllocation);

            var hasOtherActiveOwner = await _dbContext.UnitAllocations.AnyAsync(
                ua => ua.StorageUnitId == unit.Id
                      && ua.AgreementId != agreement.Id
                      && ua.Status == AllocationStatusConstants.Active,
                cancellationToken);
            if (hasOtherActiveOwner)
                throw AppException.FromError(ManagerErrors.LiquidationUnitOccupiedByOther);

            var eligibility = await LiquidationEligibility.LoadAsync(_dbContext, [agreement], now, cancellationToken);
            var current = agreement.DelinquencyCases.Where(LiquidationEligibility.IsOpen)
                .OrderByDescending(c => c.OpenedAt).ThenByDescending(c => c.Id).FirstOrDefault();
            if (eligibility.BlockReason(agreement, current) != null)
                throw AppException.FromError(ManagerErrors.CannotLiquidateAgreement);

            var deductedDeposit = request.DeductDeposit ? Math.Max(0m, agreement.DepositBalance) : 0m;
            if (request.DeductDeposit)
            {
                agreement.DepositBalance = 0m;
            }

            var proceeds = Math.Max(0m, request.AuctionProceedsAmount ?? 0m);
            var availableRecovery = deductedDeposit + proceeds;

            var unpaidInvoices = agreement.Invoices
                .Where(i => i.Status is InvoiceStatusConstants.Open or InvoiceStatusConstants.PartiallyPaid or InvoiceStatusConstants.Overdue
                            && (i.TotalAmount - i.PaidAmount) > 0)
                .OrderBy(i => i.DueDate)
                .ThenBy(i => i.Id)
                .ToList();

            var totalDebtBefore = unpaidInvoices.Sum(i => Math.Max(0m, i.TotalAmount - i.PaidAmount));
            decimal settledAmount = 0m;

            foreach (var inv in unpaidInvoices)
            {
                var remaining = Math.Max(0m, inv.TotalAmount - inv.PaidAmount);
                if (remaining <= 0 || availableRecovery <= 0)
                    continue;

                var applied = Math.Min(remaining, availableRecovery);
                inv.PaidAmount += applied;
                inv.Status = inv.PaidAmount >= inv.TotalAmount
                    ? InvoiceStatusConstants.Paid
                    : InvoiceStatusConstants.PartiallyPaid;
                inv.UpdatedAt = now;

                availableRecovery -= applied;
                settledAmount += applied;
            }

            var remainingDebt = Math.Max(0m, totalDebtBefore - settledAmount);

            // Resolve open delinquency cases
            foreach (var dc in agreement.DelinquencyCases.Where(c => c.ResolvedAt == null))
            {
                dc.Status = remainingDebt == 0m ? DelinquencyCaseStatusConstants.Cured : DelinquencyCaseStatusConstants.Waived;
                dc.ResolvedAt = now;
                _dbContext.DelinquencyActions.Add(new DelinquencyAction
                {
                    DelinquencyCaseId = dc.Id,
                    ActionType = DelinquencyActionTypeConstants.TerminationStarted,
                    PerformedBy = currentUserId,
                    Details = JsonSerializer.Serialize(new
                    {
                        action = "liquidation",
                        reason = request.Reason.Trim(),
                        deductedDeposit,
                        auctionProceeds = proceeds,
                        settledAmount,
                        remainingDebt
                    }),
                    OccurredAt = now
                });
            }

            // Revoke all non-revoked access credentials
            var revokedCount = 0;
            foreach (var cred in agreement.AccessCredentials.Where(c => c.Status != CredentialStatusConstants.Revoked))
            {
                cred.Status = CredentialStatusConstants.Revoked;
                cred.RevokedAt = now;
                revokedCount++;
            }

            // Release active allocation and transition unit to pending_inspection
            activeAlloc.Status = AllocationStatusConstants.Released;
            activeAlloc.EndedAt = now;
            if (localToday > activeAlloc.AllocationStartDate)
                activeAlloc.AllocationEndDate = localToday;
            else if (activeAlloc.AllocationEndDate <= activeAlloc.AllocationStartDate)
                activeAlloc.AllocationEndDate = activeAlloc.AllocationStartDate.AddDays(1);

            unit.PhysicalStatus = StorageUnitStatusConstants.PendingInspection;
            unit.UpdatedAt = now;

            agreement.Status = RentalAgreementStatusConstants.Terminated;
            agreement.ActualEndDate ??= localToday;
            agreement.UpdatedAt = now;
            await AccessCredentialRevoker.RevokeActiveAsync(_dbContext, agreement, now, cancellationToken);

            // Ensure a MoveOutRequest in InspectionPending status exists so Manager can immediately assign Staff to inspect the unit
            var existingMoveOut = await _dbContext.MoveOutRequests
                .FirstOrDefaultAsync(m => m.AgreementId == agreement.Id, cancellationToken);
            if (existingMoveOut == null)
            {
                _dbContext.MoveOutRequests.Add(new MoveOutRequest
                {
                    AgreementId = agreement.Id,
                    RequestedBy = agreement.CustomerId,
                    RequestedMoveOutDate = localToday,
                    Status = MoveOutStatusConstants.InspectionPending,
                    Reason = $"Chờ nghiệm thu kho sau thanh lý hợp đồng #{agreement.AgreementNo}: {request.Reason.Trim()}",
                    CreatedAt = now,
                    UpdatedAt = now
                });
            }
            else if (existingMoveOut.Status != MoveOutStatusConstants.Completed)
            {
                existingMoveOut.Status = MoveOutStatusConstants.InspectionPending;
                existingMoveOut.UpdatedAt = now;
            }

            _dbContext.AuditLogs.Add(new AuditLog
            {
                ActorUserId = currentUserId,
                ActorRole = "manager",
                EntitySchema = "core",
                Action = "agreement_liquidated",
                EntityType = "rental_agreement",
                EntityId = agreement.Id.ToString(),
                OldValues = RentalAgreementStatusConstants.Defaulted,
                NewValues = JsonSerializer.Serialize(new
                {
                    status = agreement.Status,
                    unitStatus = unit.PhysicalStatus,
                    deductedDeposit,
                    auctionProceeds = proceeds,
                    settledAmount,
                    remainingDebt,
                    reason = request.Reason.Trim()
                }),
                OccurredAt = now
            });

            // FR-6-11: notify the customer that the agreement was liquidated.
            var noticeSubject = $"[Thanh lý hợp đồng] HĐ #{agreement.AgreementNo}";
            var noticeMessage = $"Hợp đồng #{agreement.AgreementNo} đã bị thanh lý do quá hạn thanh toán vượt ngưỡng cho phép. "
                + $"Kho {unit.UnitCode} đang chờ kiểm tra và mã PIN đã bị thu hồi. "
                + $"Đã trừ cọc {deductedDeposit:N0} VND, cấn trừ nợ {settledAmount:N0} VND, nợ còn lại {remainingDebt:N0} VND. "
                + $"Vui lòng liên hệ {agreement.Facility?.Name ?? "cơ sở"} để được hướng dẫn về hàng hoá trong kho.";
            _dbContext.Notifications.Add(new Notification
            {
                UserId = agreement.CustomerId,
                Channel = "in_app",
                TemplateCode = "AGREEMENT_LIQUIDATED",
                Subject = noticeSubject.Length <= 255 ? noticeSubject : noticeSubject[..255],
                DeduplicationKey = $"agreement-liquidated-{agreement.Id}",
                Payload = JsonSerializer.Serialize(new
                {
                    agreementId = agreement.Id,
                    agreementNo = agreement.AgreementNo,
                    unitCode = unit.UnitCode,
                    deductedDeposit,
                    settledAmount,
                    remainingDebt,
                    message = noticeMessage
                }),
                // Readable immediately in the customer's rental history, even without SignalR.
                Status = "sent",
                SentAt = now,
                Attempts = 1,
                ScheduledAt = now,
                CreatedAt = now
            });

            await _dbContext.SaveChangesAsync(cancellationToken);
            if (tx != null) await tx.CommitAsync(cancellationToken);

            if (_realtimeNotifier != null)
            {
                try
                {
                    await _realtimeNotifier.SendNotificationToUserAsync(
                        agreement.CustomerId,
                        noticeSubject,
                        noticeMessage,
                        new { agreementId = agreement.Id, agreementNo = agreement.AgreementNo });
                }
                catch (Exception ex)
                {
                    // The liquidation is committed; a failed push must not turn it into an error.
                    _logger.LogWarning(ex, "Realtime liquidation notice failed for agreement {AgreementId}", agreement.Id);
                }
            }

            return new ManagerLiquidateAgreementResultDto
            {
                AgreementId = agreement.Id,
                AgreementNo = agreement.AgreementNo,
                AgreementStatus = agreement.Status,
                StorageUnitId = unit.Id,
                UnitCode = unit.UnitCode ?? string.Empty,
                UnitStatus = unit.PhysicalStatus,
                RevokedCredentialsCount = revokedCount,
                DeductedDepositAmount = deductedDeposit,
                SettledDebtAmount = settledAmount,
                RemainingDebtAmount = remainingDebt,
                LiquidatedAt = now
            };
        }
        catch
        {
            if (tx != null) await tx.RollbackAsync(cancellationToken);
            throw;
        }
    }
}
