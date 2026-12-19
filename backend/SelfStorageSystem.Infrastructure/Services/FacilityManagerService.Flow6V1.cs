using System.Data;
using System.Text.Json;
using Microsoft.Data.SqlClient;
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
        var agreementFacilityId = await _dbContext.RentalAgreements
            .AsNoTracking()
            .Where(a => a.Id == agreementId)
            .Select(a => (long?)a.FacilityId)
            .FirstOrDefaultAsync(cancellationToken);

        if (!agreementFacilityId.HasValue)
            throw AppException.FromError(ManagerErrors.AgreementNotFound);

        await EnsureFacilityAccessAsync(agreementFacilityId.Value, currentUserId, isSystemAdmin, cancellationToken);

        await using var tx = _dbContext.Database.IsSqlServer() && _dbContext.Database.CurrentTransaction == null
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;

        try
        {
            if (_dbContext.Database.IsSqlServer())
            {
                var lockResource = $"liquidate-agreement-{agreementId}";
                var rcParam = new SqlParameter("@rc", SqlDbType.Int) { Direction = ParameterDirection.Output };
                var resParam = new SqlParameter("@res", SqlDbType.NVarChar, 255) { Value = lockResource };
                await _dbContext.Database.ExecuteSqlRawAsync(
                    "EXEC @rc = sp_getapplock @Resource = @res, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;",
                    new[] { rcParam, resParam },
                    cancellationToken);
                if (rcParam.Value is int rc && rc < 0)
                    throw AppException.FromError(ManagerErrors.CannotLiquidateAgreement);
            }

            var agreement = await _dbContext.RentalAgreements
                .Include(a => a.Facility)
                .Include(a => a.Customer)
                    .ThenInclude(c => c.User)
                .Include(a => a.UnitAllocations)
                    .ThenInclude(ua => ua.StorageUnit)
                .Include(a => a.AccessCredentials)
                .Include(a => a.Invoices)
                .Include(a => a.DelinquencyCases)
                .Include(a => a.MoveOutRequest)
                .FirstOrDefaultAsync(a => a.Id == agreementId, cancellationToken);

            if (agreement == null)
                throw AppException.FromError(ManagerErrors.AgreementNotFound);

            if (agreement.Status is RentalAgreementStatusConstants.Terminated or RentalAgreementStatusConstants.Completed or RentalAgreementStatusConstants.Cancelled or "closed")
                throw AppException.FromError(ManagerErrors.AlreadyLiquidated);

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

            var now = DateTimeOffset.UtcNow;
            var tz = TimeZoneHelper.ResolveTimeZone(agreement.Facility?.Timezone);
            var localToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, tz).DateTime);

            var (_, defaultAfterDays) = await LiquidationEligibilityHelper.LoadOverduePolicyAsync(
                _dbContext, localToday, cancellationToken);

            var noticePrefix = $"overdue-cust-{agreement.Id}-";
            var candidateNotices = await _dbContext.Notifications
                .AsNoTracking()
                .Where(n => n.UserId == agreement.CustomerId
                            && n.TemplateCode == LiquidationEligibilityHelper.OverdueNoticeTemplateCode
                            && n.Status == "sent"
                            && n.SentAt != null
                            && n.DeduplicationKey != null
                            && n.DeduplicationKey.StartsWith(noticePrefix))
                .ToListAsync(cancellationToken);

            if (!LiquidationEligibilityHelper.IsEligible(agreement, localToday, tz, defaultAfterDays, candidateNotices, hasOtherActiveOwner))
                throw AppException.FromError(ManagerErrors.CannotLiquidateAgreement);

            var previousStatus = agreement.Status;
            // BR-REN-04: after > 4 days past EndDate, 100% deposit and goods belong to the enterprise.
            var deductedDeposit = Math.Max(0m, agreement.DepositBalance);
            agreement.DepositBalance = 0m;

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
                        depositForfeited = true,
                        goodsOwnershipTransferred = true,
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
                OldValues = previousStatus,
                NewValues = JsonSerializer.Serialize(new
                {
                    status = agreement.Status,
                    unitStatus = unit.PhysicalStatus,
                    deductedDeposit,
                    depositForfeited = true,
                    goodsOwnershipTransferred = true,
                    auctionProceeds = proceeds,
                    settledAmount,
                    remainingDebt,
                    reason = request.Reason.Trim()
                }),
                OccurredAt = now
            });

            var liqSubject = $"Hợp đồng #{agreement.AgreementNo} đã bị thanh lý";
            var liqBody = $"Hợp đồng lưu trữ #{agreement.AgreementNo} (ô kho {unit.UnitCode}) đã bị thanh lý do quá hạn > {defaultAfterDays} ngày kể từ ngày kết thúc. Tiền cọc {deductedDeposit:N0} VND và quyền xử lý hàng hóa đã được chuyển sang doanh nghiệp; dư nợ còn lại: {remainingDebt:N0} VND.";
            var liqPayload = new
            {
                agreementId = agreement.Id,
                agreementNo = agreement.AgreementNo,
                unitCode = unit.UnitCode,
                deductedDeposit,
                depositForfeited = true,
                goodsOwnershipTransferred = true,
                settledAmount,
                remainingDebt,
                reason = request.Reason.Trim()
            };
            var liqNotifyKey = $"liquidated-cust-{agreement.Id}";
            if (!await _dbContext.Notifications.AnyAsync(n => n.DeduplicationKey == liqNotifyKey, cancellationToken))
            {
                _dbContext.Notifications.Add(new Notification
                {
                    UserId = agreement.CustomerId,
                    Channel = "in_app",
                    TemplateCode = "AGREEMENT_LIQUIDATED",
                    Subject = liqSubject.Length <= 255 ? liqSubject : liqSubject[..255],
                    Payload = JsonSerializer.Serialize(new { body = liqBody, data = liqPayload }),
                    Status = "sent",
                    ScheduledAt = now,
                    SentAt = now,
                    Attempts = 1,
                    DeduplicationKey = liqNotifyKey,
                    CreatedAt = now
                });
            }

            await _dbContext.SaveChangesAsync(cancellationToken);
            if (tx != null) await tx.CommitAsync(cancellationToken);

            if (_realtimeNotifier != null)
            {
                try
                {
                    await _realtimeNotifier.SendNotificationToUserAsync(
                        agreement.CustomerId, liqSubject, liqBody, liqPayload);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to send realtime liquidation notice for agreement {AgreementId}", agreement.Id);
                }
            }

            var customerEmail = agreement.Customer?.User?.Email;
            if (_emailService != null && !string.IsNullOrWhiteSpace(customerEmail))
            {
                try
                {
                    await _emailService.SendEmailAsync(
                        customerEmail,
                        liqSubject,
                        $"<p>{System.Net.WebUtility.HtmlEncode(liqBody)}</p>",
                        cancellationToken);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to send liquidation email for agreement {AgreementId}", agreement.Id);
                }
            }

            return new ManagerLiquidateAgreementResultDto
            {
                AgreementId = agreement.Id,
                AgreementNo = agreement.AgreementNo,
                AgreementStatus = agreement.Status,
                StorageUnitId = unit.Id,
                UnitCode = unit.UnitCode,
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
