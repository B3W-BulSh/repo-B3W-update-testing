using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Admin;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using Line = SelfStorageSystem.Domain.Constants.InvoiceLineTypeConstants;

namespace SelfStorageSystem.Infrastructure.Services;

// Read-only FR-4-10 projection shared by Admin, BOM and facility dashboards.
internal sealed class RevenueReport
{
    public RevenueBreakdownDto Lifetime { get; } = new();
    public RevenueBreakdownDto ThisMonth { get; } = new();
    public RevenueBreakdownDto LastMonth { get; } = new();
    private readonly Dictionary<int, RevenueBreakdownDto[]> _months = new();
    public Dictionary<int, decimal?[]> MonthlyRevenue()
    {
        _months.TryAdd(_today.Year, new RevenueBreakdownDto[12]);
        return _months.ToDictionary(pair => pair.Key, pair => pair.Value.Select((month, i) =>
            pair.Key == _today.Year && i >= _today.Month ? (decimal?)null : month?.NetRevenue ?? 0m).ToArray());
    }

    public decimal DepositHeld => Lifetime.OpeningDeposit + Lifetime.DepositCollected - Lifetime.DepositReturned - Lifetime.DepositApplied;

    public List<(string Month, RevenueBreakdownDto Breakdown)> MonthlyTrend { get; }

    private readonly DateOnly _today = BusinessDate.Today();
    private readonly DateOnly? _from;
    private readonly DateOnly? _to;

    private RevenueReport(DateOnly? from = null, DateOnly? to = null)
    {
        _from = from;
        _to = to;
        MonthlyTrend = Enumerable.Range(0, 12)
            .Select(offset =>
            {
                var monthDate = new DateOnly(_today.Year, _today.Month, 1).AddMonths(offset - 11);
                return ($"{monthDate:yyyy-MM}", new RevenueBreakdownDto());
            })
            .ToList();
    }

    private void Post(DateTimeOffset instant, Action<RevenueBreakdownDto> entry)
    {
        var date = BusinessDate.FromInstant(instant);
        if (date > _today) return;
        if ((!_from.HasValue || date >= _from.Value) && (!_to.HasValue || date <= _to.Value))
            entry(Lifetime);
        if (!_months.TryGetValue(date.Year, out var months))
            _months[date.Year] = months = new RevenueBreakdownDto[12];
        entry(months[date.Month - 1] ??= new RevenueBreakdownDto());
        var monthsAgo = (_today.Year - date.Year) * 12 + _today.Month - date.Month;
        if (monthsAgo == 0) entry(ThisMonth);
        if (monthsAgo == 1) entry(LastMonth);
        if (monthsAgo >= 0 && monthsAgo < 12) entry(MonthlyTrend[11 - monthsAgo].Breakdown);
    }

    public static async Task<RevenueReport> CalculateAsync(
        SelfStorageDbContext db,
        long? facilityId,
        CancellationToken ct,
        long? unitTypeId = null,
        DateOnly? from = null,
        DateOnly? to = null)
    {
        var report = new RevenueReport(from, to);
        var invoices = db.Invoices.AsNoTracking()
            .Where(i => i.Payments.Any(p => p.Status == PaymentConstants.StatusSucceeded));
        var moves = db.MoveOutRequests.AsNoTracking().Where(m => m.FinalizedAt != null);
        if (facilityId.HasValue)
        {
            invoices = invoices.Where(i => (i.Agreement != null && i.Agreement.FacilityId == facilityId)
                || (i.Reservation != null && i.Reservation.FacilityId == facilityId));
            moves = moves.Where(m => m.Agreement.FacilityId == facilityId);
        }
        if (unitTypeId.HasValue)
        {
            invoices = invoices.Where(i =>
                (i.Agreement != null && i.Agreement.UnitAllocations.Any(a => a.StorageUnit.UnitTypeId == unitTypeId.Value)) ||
                (i.Reservation != null && i.Reservation.UnitTypeId == unitTypeId.Value));
            moves = moves.Where(m => m.Agreement.UnitAllocations.Any(a => a.StorageUnit.UnitTypeId == unitTypeId.Value));
        }

        // One balance per booking, including invoices issued after check-in.
        var balances = new Dictionary<(long? Booking, long Invoice), Balance>();
        var returns = new List<Payout>();
        var rows = invoices.AsSplitQuery().Select(i => new
        {
            i.Id, Booking = i.ReservationId ?? (i.Agreement == null ? (long?)null : i.Agreement.ReservationId),
            i.TotalAmount, i.TaxAmount,
            Lines = i.InvoiceLines.Select(l => new { l.LineType, Amount = l.LineAmount ?? 0m,
                l.Metadata,
                MatchesTerms = l.LineType == Line.Service && db.BookingTerms.Any(t =>
                    t.ReservationId == i.ReservationId && t.Premium > 0 &&
                    t.Premium == l.LineAmount && t.Months == l.Quantity) }).ToList(),
            Payments = i.Payments.Where(p => p.Status == PaymentConstants.StatusSucceeded)
                .OrderBy(p => p.PaidAt ?? p.CreatedAt).ThenBy(p => p.Id)
                .Select(p => new
                {
                    At = p.PaidAt ?? p.CreatedAt, p.Amount,
                    Reconciliation = p.Provider == "system_deposit_reconciliation",
                    Allocation = p.PaymentAllocations.Where(a => a.InvoiceId == p.TargetInvoiceId)
                        .Select(a => (decimal?)a.AllocatedAmount).FirstOrDefault(),
                    Refunds = p.Refunds.Where(r => r.Status == RefundStatusConstants.Completed)
                        .Select(r => new { r.Id, r.IdempotencyKey, r.Amount, At = r.RefundedAt ?? r.UpdatedAt }).ToList()
                }).ToList()
        });

        await foreach (var row in rows.AsAsyncEnumerable().WithCancellation(ct))
        {
            var key = (row.Booking, row.Booking.HasValue ? 0L : row.Id);
            if (!balances.TryGetValue(key, out var balance)) balances[key] = balance = new();
            var deposit = row.Lines.Where(l => l.LineType == Line.Deposit).Sum(l => l.Amount);
            var tax = row.TaxAmount != 0 ? row.TaxAmount : row.Lines.Where(l => l.LineType == Line.Tax).Sum(l => l.Amount);
            // Paid lines are immutable. Older bookings wrote one untagged service for the entire term.
            var insurance = row.Lines.Where(l => l.LineType == Line.Service &&
                InsurancePremiumLine.Matches(l.Metadata, l.MatchesTerms)).Sum(l => l.Amount);
            var fees = row.Lines.Where(l => l.LineType is not
                (Line.Rent or Line.Renewal or Line.Deposit or Line.Discount or Line.Tax)).Sum(l => l.Amount) - insurance;

            // Header total is already net of discounts. Allocate partial receipts cumulatively
            // to avoid rounding the same VND twice across payment dates.
            decimal paid = 0;
            foreach (var payment in row.Payments)
            {
                if (BusinessDate.FromInstant(payment.At) > report._today) continue;
                if (payment.Reconciliation)
                {
                    // Legacy move-out creates an internal payment solely to reference a historical deposit.
                    balance.Deposit += payment.Amount;
                    report.Post(payment.At, x => x.OpeningDeposit += payment.Amount);
                    foreach (var r in payment.Refunds)
                        returns.Add(new Payout(r.Id, r.At, r.Amount, r.IdempotencyKey, balance, new Receipt()));
                    continue;
                }
                var amount = payment.Allocation ?? payment.Amount;
                if (row.Lines.Count > 0)
                    amount = Math.Min(amount, Math.Max(0, row.TotalAmount - paid));
                decimal Share(decimal value) => row.TotalAmount <= 0 ? 0 :
                    Math.Round(value * (paid + amount) / row.TotalAmount) - Math.Round(value * paid / row.TotalAmount);
                var principal = Share(deposit);
                var vat = Share(tax);
                var fee = Share(fees);
                var premium = Share(insurance);
                var unallocated = payment.Amount - amount;
                balance.Deposit += principal;
                balance.Premium += premium;
                var receipt = new Receipt { Excess = unallocated, Tax = vat, Taxable = amount - principal - premium };
                report.Post(payment.At, x =>
                {
                    x.GrossReceipts += payment.Amount;
                    x.DepositCollected += principal;
                    x.TaxCollected += vat;
                    x.FeeIncome += fee;
                    x.InsurancePremium += premium;
                    x.UnallocatedReceipts += unallocated;
                    if (row.Lines.Count == 0) x.UnclassifiedReceipts += amount - vat;
                    else x.RentalRevenue += amount - principal - vat - fee;
                });
                paid += amount;
                foreach (var r in payment.Refunds)
                    returns.Add(new Payout(r.Id, r.At, r.Amount, r.IdempotencyKey, balance, receipt));
            }
        }

        // Damage beyond the deposit is billed separately. Only the portion actually
        // settled from the deposit is reclassified here, without another cash receipt.
        await foreach (var m in moves.Select(m => new { m.Agreement.ReservationId, m.FinalizedAt,
            m.DamageDeductionAmount, m.OverdueDeductionAmount }).AsAsyncEnumerable().WithCancellation(ct))
        {
            if (!balances.TryGetValue((m.ReservationId, 0), out var b)
                || BusinessDate.FromInstant(m.FinalizedAt!.Value) > report._today) continue;
            var rent = Math.Min(b.Deposit, m.OverdueDeductionAmount);
            var damage = Math.Min(b.Deposit - rent, m.DamageDeductionAmount);
            b.Deposit -= rent + damage;
            report.Post(m.FinalizedAt.Value, x =>
            {
                x.DepositApplied += rent + damage;
                x.RentalRevenue += rent;
                x.FeeIncome += damage;
            });
        }
        foreach (var payout in returns.OrderBy(r => r.At).ThenBy(r => r.Id))
            report.ApplyRefund(payout);
        return report;
    }

    private sealed class Balance
    {
        public decimal Deposit, Premium;
    }
    private sealed class Receipt
    {
        public decimal Tax, Taxable, Excess;
    }
    private sealed record Payout(long Id, DateTimeOffset At, decimal Amount, string Key, Balance Balance, Receipt Receipt);

    private void ApplyRefund(Payout r)
    {
        if (BusinessDate.FromInstant(r.At) > _today) return;
        var b = r.Balance;
        var receipt = r.Receipt;
        var excess = Math.Min(receipt.Excess, r.Amount);
        receipt.Excess -= excess;
        var remaining = r.Amount - excess;
        bool Matches(string prefix) => r.Key.StartsWith(prefix, StringComparison.OrdinalIgnoreCase);
        var cancellation = Matches("REFUND-CANCEL-RSV-") || Matches("REFUND-EMERGENCY-CANCEL-") || Matches("REFUND-EXPIRED-");
        var moveOut = Matches("REFUND-MOVEOUT-") || Matches(PaymentConstants.RefundMoveOutPrefix) || Matches("REFUND-AGR-");
        var deposit = cancellation || moveOut ? Math.Min(b.Deposit, remaining) : 0m;
        b.Deposit -= deposit;
        // A pre-check-in cancellation returns the non-taxable premium before any rent.
        var premium = cancellation ? Math.Min(b.Premium, remaining - deposit) : 0m;
        b.Premium -= premium;
        // Cancellation refunds contain VAT on the refunded rent. No separate tax line
        // exists on refunds, so prorate the source receipt's VAT over its gross taxable part.
        var taxable = Math.Clamp(remaining - deposit - premium, 0, Math.Max(0, receipt.Taxable));
        var tax = cancellation && receipt.Taxable > 0
            ? Math.Round(receipt.Tax * taxable / receipt.Taxable, MidpointRounding.AwayFromZero) : 0m;
        receipt.Tax -= tax;
        receipt.Taxable -= taxable;
        Post(r.At, x =>
        {
            x.Refunded += r.Amount;
            x.DepositReturned += deposit;
            x.TaxReturned += tax;
            x.UnallocatedReturned += excess;
        });
    }
}
