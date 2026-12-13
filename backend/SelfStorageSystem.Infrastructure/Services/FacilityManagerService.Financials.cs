using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Logging;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Rentals;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Contracts.Staff;
using SelfStorageSystem.Domain.Common;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

public partial class FacilityManagerService : IFacilityManagerService
{
    // ==========================================

    // 3. Phê Duyệt Tài Chính

    // ==========================================



    public async Task<IReadOnlyList<ManagerChargeProposalDto>> GetChargeProposalsAsync(

        long facilityId,

        long currentUserId,

        bool isSystemAdmin,

        CancellationToken cancellationToken = default)

    {

        await EnsureFacilityAccessAsync(facilityId, currentUserId, isSystemAdmin, cancellationToken);



        var proposals = await _dbContext.TicketChargeProposals

            .AsNoTracking()

            .Include(p => p.Ticket)

                .ThenInclude(t => t.Customer)

            .Include(p => p.Ticket)

                .ThenInclude(t => t.Agreement)

            .Include(p => p.ProposedByNavigation)

            .Include(p => p.TicketChargeApproval)

            .Where(p => p.Ticket.FacilityId == facilityId)

            .OrderByDescending(p => p.CreatedAt)

            .Select(p => new ManagerChargeProposalDto

            {

                Id = p.Id,

                TicketId = p.TicketId,

                TicketTitle = p.Ticket.Subject,

                CustomerId = p.Ticket.CustomerId,

                CustomerName = p.Ticket.Customer.FullName,

                AgreementId = p.Ticket.AgreementId,

                AgreementNo = p.Ticket.Agreement != null ? p.Ticket.Agreement.AgreementNo : null,

                ProposedBy = p.ProposedBy,

                ProposedByStaffName = p.ProposedByNavigation.FullName,

                Description = p.Description,

                Amount = p.Amount,

                Status = p.Status,

                CreatedAt = p.CreatedAt,

                Decision = p.TicketChargeApproval != null ? p.TicketChargeApproval.Decision : null,

                DecisionReason = p.TicketChargeApproval != null ? p.TicketChargeApproval.Reason : null,

                DecidedAt = p.TicketChargeApproval != null ? p.TicketChargeApproval.DecidedAt : null

            })

            .ToListAsync(cancellationToken);



        return proposals;

    }



    public async Task<ManagerChargeProposalDecisionDto> DecideChargeProposalAsync(

        long id,

        ManagerDecideChargeProposalRequest request,

        long currentUserId,

        bool isSystemAdmin,

        CancellationToken cancellationToken = default)

    {

        var proposal = await _dbContext.TicketChargeProposals

            .Include(p => p.Ticket)

            .Include(p => p.TicketChargeApproval)

            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);



        if (proposal == null)

        {

            throw AppException.FromError(ManagerErrors.ChargeProposalNotFound);

        }



        await EnsureFacilityAccessAsync(proposal.Ticket.FacilityId, currentUserId, isSystemAdmin, cancellationToken);



        if (proposal.Status != ProposalStatusConstants.Pending)

        {

            throw AppException.FromError(ManagerErrors.ChargeProposalAlreadyReviewed);

        }



        var decision = request.Decision.Trim().ToLowerInvariant();

        if (!ApprovalDecisionConstants.All.Contains(decision))

        {

            throw AppException.FromError(ManagerErrors.InvalidDecision);

        }



        var managerEmployeeId = await GetManagerEmployeeIdAsync(currentUserId, cancellationToken);

        var now = DateTimeOffset.UtcNow;



        var approval = new TicketChargeApproval

        {

            ProposalId = proposal.Id,

            Decision = decision,

            DecidedBy = managerEmployeeId,

            Reason = request.Reason?.Trim(),

            DecidedAt = now

        };

        _dbContext.TicketChargeApprovals.Add(approval);



        string? generatedInvoiceNo = null;

        long? generatedInvoiceId = null;



        if (decision == ApprovalDecisionConstants.Approved)

        {

            proposal.Status = ProposalStatusConstants.Approved;



            // Generate automatic invoice for damage charge

            var today = BusinessDate.Today();

            generatedInvoiceNo = $"{ManagerConstants.DefaultInvoicePrefix}{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";



            var invoice = new Invoice

            {

                InvoiceNo = generatedInvoiceNo,

                CustomerId = proposal.Ticket.CustomerId,

                AgreementId = proposal.Ticket.AgreementId,

                TicketChargeProposalId = proposal.Id,

                IssueDate = today,

                DueDate = today.AddDays(ManagerConstants.DefaultInvoiceDueDays),

                Currency = PaymentConstants.CurrencyVnd,

                SubtotalAmount = proposal.Amount,

                TotalAmount = proposal.Amount,

                PaidAmount = 0m,

                Status = InvoiceStatusConstants.Open,

                CreatedAt = now,

                UpdatedAt = now

            };



            var invoiceLine = new InvoiceLine

            {

                Invoice = invoice,

                LineType = InvoiceLineTypeConstants.Damage,

                Description = proposal.Description,

                Quantity = 1,

                UnitPrice = proposal.Amount,

                Metadata = ManagerConstants.DefaultActionDetails

            };



            invoice.InvoiceLines.Add(invoiceLine);

            _dbContext.Invoices.Add(invoice);



            await _dbContext.SaveChangesAsync(cancellationToken);

            generatedInvoiceId = invoice.Id;

            if (_realtimeNotifier != null && proposal.Ticket.CustomerId > 0)
            {
                await _realtimeNotifier.SendNotificationToUserAsync(
                    proposal.Ticket.CustomerId,
                    $"Hóa đơn phụ phí mới #{generatedInvoiceNo} ({proposal.Amount:N0} đ)",
                    $"Quản lý cơ sở đã duyệt đề xuất phụ phí cho sự cố #{proposal.Ticket.TicketNo}. Vui lòng kiểm tra và thanh toán.",
                    new
                    {
                        type = "ticket_charge_invoice",
                        ticketId = proposal.TicketId,
                        invoiceId = invoice.Id,
                        invoiceNo = generatedInvoiceNo,
                        amount = proposal.Amount
                    });
            }

        }

        else

        {

            proposal.Status = ProposalStatusConstants.Rejected;

            await _dbContext.SaveChangesAsync(cancellationToken);

        }



        return new ManagerChargeProposalDecisionDto

        {

            ProposalId = proposal.Id,

            Decision = decision,

            GeneratedInvoiceNo = generatedInvoiceNo,

            GeneratedInvoiceId = generatedInvoiceId,

            Amount = proposal.Amount,

            DecidedAt = now

        };

    }



    public async Task<IReadOnlyList<ManagerRefundApprovalDto>> GetRefundApprovalsAsync(

        long facilityId,

        long currentUserId,

        bool isSystemAdmin,

        CancellationToken cancellationToken = default)

    {

        await EnsureFacilityAccessAsync(facilityId, currentUserId, isSystemAdmin, cancellationToken);



        var refunds = await _dbContext.Refunds
            .AsNoTracking()
            .Include(r => r.Agreement)
                .ThenInclude(a => a!.Customer)
            .Include(r => r.Agreement)
                .ThenInclude(a => a!.Invoices)
                    .ThenInclude(i => i.InvoiceLines)
            .Include(r => r.Agreement)
                .ThenInclude(a => a!.Inspections)
                    .ThenInclude(i => i.InspectionItems)
            .Include(r => r.Agreement)
                .ThenInclude(a => a!.MoveOutRequest)
            .Include(r => r.RefundApproval)
            .Where(RefundAtFacility(facilityId))
            .OrderByDescending(r => r.CreatedAt)
            .ToListAsync(cancellationToken);

        var reservationInfo = await LoadReservationInfoForRefundsAsync(refunds, cancellationToken);
        var result = refunds.Select(r =>
        {
            var refundType = ResolveRefundType(r);
            var isDepositSettlement = refundType == RefundTypeDepositSettlement;
            var deposit = r.Agreement?.DepositSnapshot ?? 0m;
            if (deposit <= 0m && r.Amount > 0m)
            {
                deposit = r.Amount;
            }

            var inspectionDamage = r.Agreement?.Inspections?
                .OrderByDescending(i => i.CreatedAt)
                .FirstOrDefault()?
                .InspectionItems?
                .Sum(item => item.ChargeAmount) ?? 0m;

            var unpaidDamages = r.Agreement?.Invoices
                .Where(i => i.Status != InvoiceStatusConstants.Paid)
                .SelectMany(i => i.InvoiceLines)
                .Where(l => l.LineType == "damage" || l.LineType == "penalty")
                .Sum(l => l.UnitPrice * l.Quantity) ?? 0m;

            var overdueDebt = r.Agreement?.Invoices
                .Where(i => i.Status == InvoiceStatusConstants.Overdue)
                .Sum(i => i.TotalAmount - i.PaidAmount) ?? 0m;

            decimal estimatedDeductions;
            decimal recommendedRefund;
            if (!isDepositSettlement)
            {
                // Issue #103: cancellation / late / overpayment refunds were already priced by the
                // cancellation or payment policy when created. Do not recompute them from the deposit.
                estimatedDeductions = 0m;
                recommendedRefund = r.Amount;
            }
            else
            {
                var recordedDeduction = (deposit > r.Amount && r.Amount > 0m) ? (deposit - r.Amount) : 0m;
                estimatedDeductions = Math.Max(recordedDeduction, Math.Max(inspectionDamage, unpaidDamages + overdueDebt));
                recommendedRefund = (r.Amount > 0m && r.Amount <= deposit && recordedDeduction > 0m)
                    ? r.Amount
                    : Math.Max(0m, deposit - estimatedDeductions);
            }

            var (bankName, accNumber, holder, _) = RefundBankInfo(r);

            return new ManagerRefundApprovalDto

            {

                RefundId = r.Id,

                PaymentId = r.PaymentId,

                AgreementId = r.AgreementId,

                AgreementNo = r.Agreement?.AgreementNo,

                CustomerId = r.Agreement?.CustomerId ?? r.RequestedBy ?? reservationInfo.GetValueOrDefault(r.PaymentId)?.CustomerId ?? 0,

                CustomerName = r.Agreement?.Customer.FullName ?? reservationInfo.GetValueOrDefault(r.PaymentId)?.CustomerName ?? string.Empty,

                Amount = r.Amount,

                Reason = r.Reason,

                Status = r.Status,

                CreatedAt = r.CreatedAt,

                Decision = r.RefundApproval?.Decision,

                DecisionReason = r.RefundApproval?.Reason,

                DecidedAt = r.RefundApproval?.DecidedAt,

                OriginalDeposit = deposit,

                EstimatedDeductions = estimatedDeductions,

                RecommendedRefundAmount = recommendedRefund,

                RefundType = refundType,

                BankName = bankName,

                BankAccountNumber = accNumber,

                BankAccountHolder = holder,

                PayoutMethod = r.Provider

            };

        }).ToList();



        return result;

    }



    internal const string RefundTypeDepositSettlement = "deposit_settlement";
    internal const string RefundTypeCancellation = "cancellation";
    internal const string RefundTypePaymentAdjustment = "payment_adjustment";

    /// <summary>
    /// Issue #103: classify a refund so only move-out deposit settlements are recomputed as
    /// deposit minus deductions. Cancellation, late-payment and overpayment refunds keep their amount.
    /// </summary>
    internal static string ResolveRefundType(Refund refund)
    {
        var key = refund.IdempotencyKey ?? string.Empty;
        if (key.StartsWith("REFUND-CANCEL-", StringComparison.OrdinalIgnoreCase)
            || key.StartsWith("REFUND-EMERGENCY-CANCEL-", StringComparison.OrdinalIgnoreCase))
            return RefundTypeCancellation;

        if (key.StartsWith("REFUND-LATE-", StringComparison.OrdinalIgnoreCase)
            || key.StartsWith("REFUND-OVERPAY-", StringComparison.OrdinalIgnoreCase)
            || key.StartsWith("REFUND-EXPIRED-", StringComparison.OrdinalIgnoreCase))
            return RefundTypePaymentAdjustment;

        return RefundTypeDepositSettlement;
    }

    /// <summary>
    /// Issue #134: a refund belongs to a facility through its agreement or, when it has no agreement
    /// (REFUND-LATE, REFUND-EXPIRED), through the reservation of the invoice its payment paid.
    /// </summary>
    // A subquery, not the r.Payment navigation: a required navigation in a predicate becomes an inner join,
    // which would also drop agreement refunds whose payment row is missing.
    internal System.Linq.Expressions.Expression<Func<Refund, bool>> RefundAtFacility(long facilityId) =>
        r => (r.AgreementId != null && r.Agreement!.FacilityId == facilityId)
             || (r.AgreementId == null
                 && _dbContext.Payments.Any(p => p.Id == r.PaymentId
                     && p.TargetInvoice.Reservation != null
                     && p.TargetInvoice.Reservation.FacilityId == facilityId));

    /// <summary>Customer and facility of a refund that has no agreement, read through its payment's reservation (#134).</summary>
    internal sealed record RefundReservationInfo(
        long CustomerId, string? CustomerName, string? CustomerPhone, string? CustomerEmail,
        long? FacilityId, string? FacilityName, string? ReservationCode);

    internal async Task<Dictionary<long, RefundReservationInfo>> LoadReservationInfoForRefundsAsync(
        IEnumerable<Refund> refunds, CancellationToken cancellationToken)
    {
        var paymentIds = refunds.Where(r => r.AgreementId == null).Select(r => r.PaymentId).Distinct().ToList();
        if (paymentIds.Count == 0)
            return new Dictionary<long, RefundReservationInfo>();

        return await _dbContext.Payments
            .AsNoTracking()
            .Where(p => paymentIds.Contains(p.Id))
            .Select(p => new
            {
                p.Id,
                Info = new RefundReservationInfo(
                    p.CustomerId,
                    p.Customer.FullName,
                    p.Customer.User.PhoneNumber,
                    p.Customer.User.Email,
                    p.TargetInvoice.Reservation != null ? p.TargetInvoice.Reservation.FacilityId : (long?)null,
                    p.TargetInvoice.Reservation != null ? p.TargetInvoice.Reservation.Facility.Name : null,
                    p.TargetInvoice.Reservation != null ? p.TargetInvoice.Reservation.ReservationCode : null)
            })
            .ToDictionaryAsync(x => x.Id, x => x.Info, cancellationToken);
    }

    public async Task<ManagerRefundDecisionDto> DecideRefundApprovalAsync(

        long id,

        ManagerDecideRefundApprovalRequest request,

        long currentUserId,

        bool isSystemAdmin,

        CancellationToken cancellationToken = default)

    {

        var refund = await _dbContext.Refunds
            .Include(r => r.Agreement)
                .ThenInclude(a => a!.Invoices)
                    .ThenInclude(i => i.InvoiceLines)
            .Include(r => r.Payment)
                .ThenInclude(p => p.TargetInvoice)
                    .ThenInclude(i => i!.Agreement)
            .Include(r => r.Payment)
                .ThenInclude(p => p.TargetInvoice)
                    .ThenInclude(i => i!.Reservation)
            .Include(r => r.RefundApproval)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken);

        if (refund == null)
        {
            throw AppException.FromError(ManagerErrors.RefundNotFound);
        }

        long? refundFacilityId = refund.Agreement?.FacilityId
            ?? refund.Payment?.TargetInvoice?.Agreement?.FacilityId
            ?? refund.Payment?.TargetInvoice?.Reservation?.FacilityId;

        if (refundFacilityId.HasValue)
        {
            await EnsureFacilityAccessAsync(refundFacilityId.Value, currentUserId, isSystemAdmin, cancellationToken);
        }
        else if (!isSystemAdmin)
        {
            throw AppException.FromError(ManagerErrors.NotAssignedToFacility);
        }



        if (refund.RefundApproval != null)

        {

            throw AppException.FromError(ManagerErrors.RefundAlreadyReviewed);

        }



        var decision = request.Decision.Trim().ToLowerInvariant();

        if (!ApprovalDecisionConstants.All.Contains(decision))

        {

            throw AppException.FromError(ManagerErrors.InvalidDecision);

        }



        var managerEmployeeId = await GetManagerEmployeeIdAsync(currentUserId, cancellationToken);

        var now = DateTimeOffset.UtcNow;



        decimal approvedAmount = 0m;

        if (decision == ApprovalDecisionConstants.Approved)

        {

            if (request.OverrideAmount.HasValue && request.OverrideAmount.Value >= 0)

            {

                approvedAmount = request.OverrideAmount.Value;

            }

            else if (ResolveRefundType(refund) != RefundTypeDepositSettlement)

            {

                // Issue #103: non-deposit refunds keep the amount priced by the cancellation/payment policy.

                approvedAmount = refund.Amount;

            }

            else

            {

                // Formula: Deposit - Damages - Overdue

                var deposit = refund.Agreement?.DepositSnapshot ?? refund.Amount;

                var unpaidDamages = refund.Agreement?.Invoices

                    .Where(i => i.Status != InvoiceStatusConstants.Paid)

                    .SelectMany(i => i.InvoiceLines)

                    .Where(l => l.LineType == "damage" || l.LineType == "penalty")

                    .Sum(l => l.UnitPrice * l.Quantity) ?? 0m;



                var overdueDebt = refund.Agreement?.Invoices

                    .Where(i => i.Status == InvoiceStatusConstants.Overdue)

                    .Sum(i => i.TotalAmount - i.PaidAmount) ?? 0m;



                approvedAmount = Math.Max(0m, deposit - (unpaidDamages + overdueDebt));

            }



                        var maxAllowableRefund = Math.Max(refund.Payment?.Amount ?? 0m, refund.Agreement?.DepositSnapshot ?? 0m);
            if (approvedAmount > maxAllowableRefund)
            {
                throw new AppException(
                    Error.Validation(
                        ManagerErrors.RefundAmountExceedsPayment.Code,
                        $"Số tiền hoàn ({approvedAmount:N0} đ) không được vượt quá số tiền thanh toán/tiền cọc gốc ({maxAllowableRefund:N0} đ)."));
            }

            if (refund.Payment == null || refund.Payment.Amount < approvedAmount)
            {
                var agreementId = refund.AgreementId ?? 0L;
                var resId = refund.Agreement?.ReservationId ?? 0L;
                var eligiblePayment = await _dbContext.Payments
                    .Include(p => p.TargetInvoice)
                        .ThenInclude(inv => inv.InvoiceLines)
                    .Where(p => p.Status == PaymentConstants.StatusSucceeded &&
                        (p.TargetInvoice.AgreementId == agreementId || (resId > 0 && p.TargetInvoice.ReservationId == resId)))
                    .OrderByDescending(p => p.Amount)
                    .FirstOrDefaultAsync(p => p.Amount >= approvedAmount, cancellationToken);

                if (eligiblePayment != null)
                {
                    refund.PaymentId = eligiblePayment.Id;
                    refund.Payment = eligiblePayment;
                }
            }

            refund.Amount = approvedAmount;

            refund.Status = RefundStatusConstants.Approved;

        }

        else

        {

            refund.Status = RefundStatusConstants.Rejected;

        }



        var approval = new RefundApproval

        {

            RefundId = refund.Id,

            Decision = decision,

            DecidedBy = managerEmployeeId,

            Reason = request.Reason?.Trim(),

            DecidedAt = now

        };

        _dbContext.RefundApprovals.Add(approval);



        await _dbContext.SaveChangesAsync(cancellationToken);



        return new ManagerRefundDecisionDto

        {

            RefundId = refund.Id,

            Decision = decision,

            ApprovedAmount = approvedAmount,

            DecidedAt = now

        };

    }
}
