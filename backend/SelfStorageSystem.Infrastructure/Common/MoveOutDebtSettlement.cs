using System;
using System.Collections.Generic;
using System.Linq;
using System.Linq.Expressions;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;

namespace SelfStorageSystem.Infrastructure.Common;

/// <summary>
/// Move-out settlement rule (BR-FIN-02, decision 08/12, issue #72):
/// refund = deposit - unpaid rent - damage. Unpaid rent is taken from the deposit first,
/// then damage. Unused rent is never refunded. The refund estimate and the staff settlement
/// both use <see cref="IsUnpaidRentInvoice"/>, so the two amounts match.
/// </summary>
public static class MoveOutDebtSettlement
{
    /// <summary>Open, overdue or partially paid invoices of the agreement, except transfer invoices.</summary>
    public static Expression<Func<Invoice, bool>> IsUnpaidRentInvoice(long agreementId) =>
        i => i.AgreementId == agreementId &&
             (i.Status == InvoiceStatusConstants.Overdue ||
              i.Status == InvoiceStatusConstants.Open ||
              i.Status == InvoiceStatusConstants.PartiallyPaid) &&
             (i.BillingPeriod == null || !i.BillingPeriod.StartsWith(TransferConstants.BillingPeriodPrefix));

    /// <summary>
    /// #363: Same as <see cref="IsUnpaidRentInvoice(long)"/>, but excludes future-cycle unpaid AUTO-MTH invoices
    /// whose period starts after <paramref name="moveOutDate"/>.
    /// </summary>
    public static Expression<Func<Invoice, bool>> IsUnpaidRentInvoice(long agreementId, DateOnly moveOutDate) =>
        i => i.AgreementId == agreementId &&
             (i.Status == InvoiceStatusConstants.Overdue ||
              i.Status == InvoiceStatusConstants.Open ||
              i.Status == InvoiceStatusConstants.PartiallyPaid) &&
             (i.BillingPeriod == null || !i.BillingPeriod.StartsWith(TransferConstants.BillingPeriodPrefix)) &&
             (i.BillingPeriod == null || !i.BillingPeriod.StartsWith("AUTO-MTH-") || i.DueDate <= moveOutDate);

    /// <summary>Same filter as <see cref="IsUnpaidRentInvoice"/>, for several agreements in one query.</summary>
    public static Expression<Func<Invoice, bool>> IsUnpaidRentInvoiceOfAny(IReadOnlyCollection<long> agreementIds) =>
        i => i.AgreementId.HasValue && agreementIds.Contains(i.AgreementId.Value) &&
             (i.Status == InvoiceStatusConstants.Overdue ||
              i.Status == InvoiceStatusConstants.Open ||
              i.Status == InvoiceStatusConstants.PartiallyPaid) &&
             (i.BillingPeriod == null || !i.BillingPeriod.StartsWith(TransferConstants.BillingPeriodPrefix));

    public static decimal Outstanding(Invoice invoice) => Math.Max(0m, invoice.TotalAmount - invoice.PaidAmount);

    /// <summary>
    /// Pays the unpaid invoices from the deposit, oldest due date first, as far as the deposit goes.
    /// A fully covered invoice becomes <c>paid</c>; a partly covered one becomes <c>partially_paid</c>
    /// and keeps its remaining amount as debt. No payment row is created, because no new money arrives:
    /// the deposit was already received.
    /// </summary>
    /// <returns>The amount of deposit used for the debt.</returns>
    public static decimal ApplyDepositToDebt(decimal deposit, IEnumerable<Invoice> unpaidInvoices, DateTimeOffset now)
    {
        var remaining = Math.Max(0m, deposit);
        var used = 0m;

        foreach (var invoice in unpaidInvoices.OrderBy(i => i.DueDate).ThenBy(i => i.Id))
        {
            if (remaining <= 0m)
                break;

            var outstanding = Outstanding(invoice);
            if (outstanding <= 0m)
                continue;

            var take = Math.Min(outstanding, remaining);
            invoice.PaidAmount += take;
            invoice.Status = invoice.PaidAmount >= invoice.TotalAmount
                ? InvoiceStatusConstants.Paid
                : InvoiceStatusConstants.PartiallyPaid;
            invoice.UpdatedAt = now;

            remaining -= take;
            used += take;
        }

        return used;
    }
}
