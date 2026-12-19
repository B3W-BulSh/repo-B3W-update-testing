using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Enums;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using Microsoft.Extensions.Options;

namespace SelfStorageSystem.Infrastructure.Services;

public sealed class StorageLifecycleService : IStorageLifecycleService
{
    private readonly SelfStorageDbContext _db;
    private readonly IReservationHoldExpiryService _holdExpiryService;
    private readonly IRealtimeNotifier? _realtimeNotifier;
    private readonly IEmailService? _emailService;
    private readonly RentalSettings _rentalSettings;
    private readonly ILogger<StorageLifecycleService> _logger;

    private readonly TimeProvider _clock;

    public StorageLifecycleService(
        SelfStorageDbContext db,
        IReservationHoldExpiryService? holdExpiryService = null,
        IRealtimeNotifier? realtimeNotifier = null,
        IOptions<RentalSettings>? rentalOptions = null,
        ILogger<StorageLifecycleService>? logger = null,
        TimeProvider? clock = null,
        IEmailService? emailService = null)
    {
        _clock = clock ?? TimeProvider.System;
        _db = db;
        _holdExpiryService = holdExpiryService ?? new ReservationHoldExpiryService(db);
        _realtimeNotifier = realtimeNotifier;
        _emailService = emailService;
        _rentalSettings = rentalOptions?.Value ?? new RentalSettings();
        _logger = logger ?? Microsoft.Extensions.Logging.Abstractions.NullLogger<StorageLifecycleService>.Instance;
    }

    public async Task RunCycleAsync(CancellationToken cancellationToken = default)
    {
        var now = _clock.GetUtcNow();

        // 0. Release expired reservation holds (Flow 1)
        await _holdExpiryService.ReleaseExpiredHoldsAsync(respectGracePeriod: true, cancellationToken);

        var defaultTz = TimeZoneHelper.ResolveTimeZone(null, _rentalSettings.DefaultTimezone);
        var defaultToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, defaultTz).DateTime);
        var facilitiesById = await _db.Facilities
            .AsNoTracking()
            .ToDictionaryAsync(f => f.Id, cancellationToken);

        // 1. Mark Open non-transfer invoices past due date as Overdue
        var openCandidateInvoices = await _db.Invoices
            .Where(i => i.Status == InvoiceStatusConstants.Open &&
                        (i.BillingPeriod == null || !i.BillingPeriod.StartsWith(TransferConstants.BillingPeriodPrefix)) &&
                        !i.InvoiceNo.StartsWith(TransferConstants.InvoicePrefix))
            .OrderBy(i => i.DueDate)
            .ThenBy(i => i.Id)
            .Take(200)
            .ToListAsync(cancellationToken);

        var agreementIdsForInvoices = openCandidateInvoices
            .Where(i => i.AgreementId.HasValue)
            .Select(i => i.AgreementId!.Value)
            .Distinct()
            .ToList();
        var agreementFacilityMap = agreementIdsForInvoices.Count > 0
            ? await _db.RentalAgreements
                .AsNoTracking()
                .Where(a => agreementIdsForInvoices.Contains(a.Id))
                .ToDictionaryAsync(a => a.Id, a => a.FacilityId, cancellationToken)
            : new Dictionary<long, long>();

        var markedOverdueInvoices = 0;
        foreach (var inv in openCandidateInvoices)
        {
            var tz = inv.AgreementId.HasValue
                     && agreementFacilityMap.TryGetValue(inv.AgreementId.Value, out var facId)
                     && facilitiesById.TryGetValue(facId, out var fac)
                ? TimeZoneHelper.ResolveTimeZone(fac.Timezone, _rentalSettings.DefaultTimezone)
                : defaultTz;
            var localToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, tz).DateTime);
            if (inv.InvoiceNo.StartsWith("INV-PEN-", StringComparison.OrdinalIgnoreCase))
                localToday = BusinessDate.FromInstant(now);
            if (inv.DueDate < localToday)
            {
                inv.Status = InvoiceStatusConstants.Overdue;
                inv.UpdatedAt = now;
                markedOverdueInvoices++;
            }
        }
        if (markedOverdueInvoices > 0)
        {
            await _db.SaveChangesAsync(cancellationToken);
            _logger.LogInformation("StorageLifecycleService marked {Count} past-due invoices as overdue.", markedOverdueInvoices);
        }

        // Load active FeeRules (late_fee) & Overdue PolicyVersion
        var activeLateFeeRules = await _db.FeeRules
            .AsNoTracking()
            .Where(f => f.IsActive && f.FeeType == "late_fee")
            .OrderByDescending(f => f.ValidFrom)
            .ThenByDescending(f => f.Id)
            .ToListAsync(cancellationToken);

        var (policyGraceDays, policyDefaultAfterDays) = await LoadOverduePolicyAsync(cancellationToken);
        // #153: lead time for renewal and monthly invoices comes from the active renewal policy (default 7 days).
        var renewalPolicy = await RenewalPolicyReader.LoadAsync(_db, defaultToday, _rentalSettings, cancellationToken);
        var invoiceLeadDays = renewalPolicy.InvoiceDaysBeforeExpiry;

        // 2. T-7 Expiry Reminders, Renewal Invoice Generation, and ExpiringSoon Transition
        var candidateT7Agreements = await _db.RentalAgreements
            .Include(a => a.Invoices)
            .Include(a => a.MoveOutRequest)
            .Where(a => a.Status == RentalAgreementStatusConstants.Active || a.Status == RentalAgreementStatusConstants.ExpiringSoon)
            .OrderBy(a => a.EndDate)
            .ThenBy(a => a.Id)
            .Take(100)
            .ToListAsync(cancellationToken);

        var reservationIds = candidateT7Agreements.Select(a => a.ReservationId).ToArray();
        var candidateAgreementIds = candidateT7Agreements.Select(a => a.Id).ToArray();
        // Project only pricing fields. Never load evidence into a billing batch.
        var pricingTerms = await _db.BookingTerms.AsNoTracking()
            .Where(t => reservationIds.Contains(t.ReservationId))
            .Select(t => new { t.ReservationId, t.Months, t.RentDiscountPercent, t.VatPercent })
            .ToDictionaryAsync(t => t.ReservationId, cancellationToken);

        var settledRenewalsByAgreement = candidateAgreementIds.Length == 0
            ? new Dictionary<long, List<RentalRenewal>>()
            : (await _db.RentalRenewals.AsNoTracking()
                .Where(r => candidateAgreementIds.Contains(r.AgreementId)
                            && (r.Status == RenewalStatusConstants.Approved || r.Status == RenewalStatusConstants.Paid))
                .ToListAsync(cancellationToken))
                .GroupBy(r => r.AgreementId)
                .ToDictionary(g => g.Key, g => g.ToList());

        foreach (var ag in candidateT7Agreements)
        {
            var tz = facilitiesById.TryGetValue(ag.FacilityId, out var facT7)
                ? TimeZoneHelper.ResolveTimeZone(facT7.Timezone, _rentalSettings.DefaultTimezone)
                : defaultTz;
            var localToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, tz).DateTime);
            var daysToEnd = ag.EndDate.DayNumber - localToday.DayNumber;

            // Multi-month agreements (>= 45 days): generate monthly installment invoices (T-N before each monthly anniversary, N = renewal policy)
            if (ag.MonthlyRateSnapshot > 0 && ag.MoveOutRequest == null && (ag.EndDate.DayNumber - ag.StartDate.DayNumber) >= 45)
            {
                pricingTerms.TryGetValue(ag.ReservationId, out var terms);
                var paidUpfrontMultipleMonths = terms == null && ag.Invoices.Any(i =>
                    i.Status == InvoiceStatusConstants.Paid
                    && i.ReservationId != null
                    && i.SubtotalAmount >= ag.MonthlyRateSnapshot * 2m + ag.DepositSnapshot);

                if (!paidUpfrontMultipleMonths)
                {
                    settledRenewalsByAgreement.TryGetValue(ag.Id, out var agSettledRenewals);
                    var renewalsForAg = (IReadOnlyList<RentalRenewal>?)agSettledRenewals ?? [];

                    for (var k = 1; k <= 24; k++)
                    {
                        var cycleDueDate = ag.StartDate.AddMonths(k);
                        if (cycleDueDate > ag.EndDate.AddDays(-15)) break;
                        if (cycleDueDate.DayNumber - localToday.DayNumber > invoiceLeadDays) break;

                        var monthPeriod = $"AUTO-MTH-{cycleDueDate:yyyyMMdd}";
                        var hasMonthInvoice = IsMonthlyCycleAlreadyCovered(cycleDueDate, ag.Invoices, renewalsForAg);

                        if (!hasMonthInvoice)
                        {
                            var inTerm = terms != null && k < terms.Months;
                            var discount = inTerm ? BookingPolicy.Percent(ag.MonthlyRateSnapshot, terms!.RentDiscountPercent) : 0m;
                            var rentTax = inTerm ? BookingPolicy.Percent(ag.MonthlyRateSnapshot - discount, terms!.VatPercent) : 0m;
                            var monthlyInv = new Invoice
                            {
                                InvoiceNo = $"INV-MTH-{ag.Id}-{cycleDueDate:yyMMdd}",
                                AgreementId = ag.Id,
                                CustomerId = ag.CustomerId,
                                BillingPeriod = monthPeriod,
                                IssueDate = cycleDueDate < localToday ? cycleDueDate : localToday,
                                DueDate = cycleDueDate,
                                Currency = PaymentConstants.CurrencyVnd,
                                SubtotalAmount = ag.MonthlyRateSnapshot,
                                DiscountAmount = discount,
                                TaxAmount = rentTax,
                                TotalAmount = ag.MonthlyRateSnapshot - discount + rentTax,
                                PaidAmount = 0m,
                                Status = InvoiceStatusConstants.Draft,
                                CreatedAt = now,
                                UpdatedAt = now
                            };
                            _db.Invoices.Add(monthlyInv);
                            await _db.SaveChangesAsync(cancellationToken);

                            _db.InvoiceLines.Add(new InvoiceLine
                            {
                                InvoiceId = monthlyInv.Id,
                                LineType = InvoiceLineTypeConstants.Rent,
                                Description = $"Tiền thuê kho định kỳ tháng thứ {k + 1} - Hợp đồng #{ag.AgreementNo}",
                                Quantity = 1,
                                UnitPrice = ag.MonthlyRateSnapshot,
                                LineAmount = ag.MonthlyRateSnapshot,
                                Metadata = "{}"
                            });
                            if (discount > 0)
                                _db.InvoiceLines.Add(new InvoiceLine
                                {
                                    InvoiceId = monthlyInv.Id, LineType = InvoiceLineTypeConstants.Discount,
                                    Description = $"Ưu đãi {terms!.Months} tháng (−{terms.RentDiscountPercent}%)",
                                    Quantity = 1, UnitPrice = -discount, LineAmount = -discount, Metadata = "{}"
                                });
                            await _db.SaveChangesAsync(cancellationToken);

                            monthlyInv.Status = InvoiceStatusConstants.Open;
                            monthlyInv.UpdatedAt = DateTimeOffset.UtcNow;
                            await _db.SaveChangesAsync(cancellationToken);
                            ag.Invoices.Add(monthlyInv);

                            var mKey = $"monthly-bill-{ag.Id}-{cycleDueDate:yyyyMMdd}";
                            if (!await _db.Notifications.AnyAsync(n => n.DeduplicationKey == mKey, cancellationToken))
                            {
                                await AddNotificationSafeAsync(
                                    ag.CustomerId,
                                    "MONTHLY_BILLING_T7",
                                    $"Hóa đơn tiền thuê tháng mới - #{ag.AgreementNo}",
                                    $"Hóa đơn tiền thuê kỳ tiếp theo ({monthlyInv.TotalAmount:N0} đ) cho hợp đồng #{ag.AgreementNo} đã được phát hành, hạn thanh toán {cycleDueDate:dd/MM/yyyy}.",
                                    mKey,
                                    new { agreementId = ag.Id, agreementNo = ag.AgreementNo, dueDate = cycleDueDate },
                                    now,
                                    cancellationToken);
                            }
                        }
                    }
                }
            }

            // T-N .. T-0 (inclusive, N = renewal policy): generate reminder + auto renewal invoice if customer has not requested move-out
            if (daysToEnd >= 0 && daysToEnd <= invoiceLeadDays && ag.MoveOutRequest == null)
            {
                if (ag.Status == RentalAgreementStatusConstants.Active)
                {
                    ag.Status = RentalAgreementStatusConstants.ExpiringSoon;
                    ag.UpdatedAt = now;
                    await _db.SaveChangesAsync(cancellationToken);
                }

                var autoPeriod = $"AUTO-RNW-{ag.EndDate:yyyyMMdd}";
                var hasRenewalOrAutoInvoice = ag.Invoices.Any(i =>
                    i.Status != InvoiceStatusConstants.Voided &&
                    (string.Equals(i.BillingPeriod, autoPeriod, StringComparison.OrdinalIgnoreCase) ||
                     (i.BillingPeriod != null && i.BillingPeriod.StartsWith(PaymentConstants.RenewalInvoicePrefix, StringComparison.OrdinalIgnoreCase) && i.Status != InvoiceStatusConstants.Paid)));

                if (!hasRenewalOrAutoInvoice && ag.MonthlyRateSnapshot > 0)
                {
                    var renewalInv = new Invoice
                    {
                        InvoiceNo = $"INV-AUTO-{ag.Id}-{ag.EndDate:yyMMdd}",
                        AgreementId = ag.Id,
                        CustomerId = ag.CustomerId,
                        BillingPeriod = autoPeriod,
                        IssueDate = localToday,
                        DueDate = ag.EndDate < localToday ? localToday : ag.EndDate,
                        Currency = PaymentConstants.CurrencyVnd,
                        SubtotalAmount = ag.MonthlyRateSnapshot,
                        DiscountAmount = 0m,
                        TaxAmount = 0m,
                        TotalAmount = ag.MonthlyRateSnapshot,
                        PaidAmount = 0m,
                        Status = InvoiceStatusConstants.Draft,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    _db.Invoices.Add(renewalInv);
                    await _db.SaveChangesAsync(cancellationToken);

                    _db.InvoiceLines.Add(new InvoiceLine
                    {
                        InvoiceId = renewalInv.Id,
                        LineType = InvoiceLineTypeConstants.Rent,
                        Description = $"Gia hạn tự động kỳ tiếp theo cho hợp đồng #{ag.AgreementNo}",
                        Quantity = 1,
                        UnitPrice = ag.MonthlyRateSnapshot,
                        LineAmount = ag.MonthlyRateSnapshot,
                        Metadata = "{}"
                    });
                    await _db.SaveChangesAsync(cancellationToken);

                    renewalInv.Status = InvoiceStatusConstants.Open;
                    renewalInv.UpdatedAt = DateTimeOffset.UtcNow;
                    await _db.SaveChangesAsync(cancellationToken);
                    ag.Invoices.Add(renewalInv);
                }

                var t7Key = $"renewal-t7-{ag.Id}-{ag.EndDate:yyyyMMdd}";
                if (!await _db.Notifications.AnyAsync(n => n.DeduplicationKey == t7Key, cancellationToken))
                {
                    await AddNotificationSafeAsync(
                        ag.CustomerId,
                        "RENTAL_EXPIRY_T7",
                        $"Hợp đồng #{ag.AgreementNo} sắp hết hạn",
                        $"Hợp đồng lưu trữ #{ag.AgreementNo} sẽ hết hạn vào ngày {ag.EndDate:dd/MM/yyyy}. Vui lòng gia hạn để tránh gián đoạn truy cập.",
                        t7Key,
                        new { agreementId = ag.Id, agreementNo = ag.AgreementNo, endDate = ag.EndDate, daysRemaining = daysToEnd },
                        now,
                        cancellationToken);
                }
            }
        }

        // 2b. Suspend access for existing DelinquencyCases past GraceEndsAt before daily overdue scan
        var casesPastGrace = await _db.DelinquencyCases
            .Where(c => (c.Status == DelinquencyCaseStatusConstants.Delinquent || c.Status == DelinquencyCaseStatusConstants.Grace)
                        && c.GraceEndsAt <= now
                        && c.ResolvedAt == null)
            .OrderBy(c => c.GraceEndsAt)
            .ThenBy(c => c.Id)
            .Take(50)
            .ToListAsync(cancellationToken);

        if (casesPastGrace.Count > 0)
        {
            var caseAgreementIds = casesPastGrace.Select(c => c.AgreementId).Distinct().ToList();
            var activeCreds = await _db.AccessCredentials
                .Where(ac => caseAgreementIds.Contains(ac.AgreementId) && ac.Status == CredentialStatusConstants.Active)
                .ToListAsync(cancellationToken);

            var credsByAgreement = activeCreds.ToLookup(ac => ac.AgreementId);
            var changed = false;

            foreach (var dCase in casesPastGrace)
            {
                if (dCase.Status != DelinquencyCaseStatusConstants.TerminationStarted)
                {
                    dCase.Status = DelinquencyCaseStatusConstants.TerminationStarted;
                    changed = true;
                }

                var creds = credsByAgreement[dCase.AgreementId].ToList();
                if (creds.Count > 0)
                {
                    foreach (var cred in creds)
                    {
                        cred.Status = CredentialStatusConstants.Suspended;
                        cred.RevokedAt = null;
                    }

                    _db.DelinquencyActions.Add(new DelinquencyAction
                    {
                        DelinquencyCaseId = dCase.Id,
                        ActionType = DelinquencyActionTypeConstants.CredentialSuspended,
                        Details = JsonSerializer.Serialize(new
                        {
                            note = $"Grace period expired on {dCase.GraceEndsAt:yyyy-MM-dd HH:mm}. Access credentials suspended automatically.",
                            system = true
                        }),
                        PerformedBy = null,
                        OccurredAt = now
                    });
                    changed = true;
                }
            }

            if (changed)
            {
                await _db.SaveChangesAsync(cancellationToken);
            }
        }

        // 3. D+1 Overdue Detection, Daily Late-Fee Accrual (idempotent per day), PIN Suspension, & >30d Defaulted
        var agreementsToEvaluate = await _db.RentalAgreements
            .Include(a => a.Invoices)
                .ThenInclude(i => i.InvoiceLines)
            .Include(a => a.DelinquencyCases)
            .Include(a => a.AccessCredentials)
            .Include(a => a.MoveOutRequest)
            .Where(a => a.Status == RentalAgreementStatusConstants.Active
                        || a.Status == RentalAgreementStatusConstants.ExpiringSoon
                        || a.Status == RentalAgreementStatusConstants.Overdue)
            .OrderBy(a => a.EndDate)
            .ThenBy(a => a.Id)
            .Take(100)
            .ToListAsync(cancellationToken);

        foreach (var ag in agreementsToEvaluate)
        {
            var tz = facilitiesById.TryGetValue(ag.FacilityId, out var facOvd)
                ? TimeZoneHelper.ResolveTimeZone(facOvd.Timezone, _rentalSettings.DefaultTimezone)
                : defaultTz;
            var localToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, tz).DateTime);

            var unpaidPastDue = ag.Invoices
                .Where(i => (i.Status == InvoiceStatusConstants.Overdue || i.Status == InvoiceStatusConstants.Open || i.Status == InvoiceStatusConstants.PartiallyPaid)
                            && i.DueDate < localToday
                            && (i.TotalAmount - i.PaidAmount) > 0
                            && (i.BillingPeriod == null || !i.BillingPeriod.StartsWith(TransferConstants.BillingPeriodPrefix, StringComparison.OrdinalIgnoreCase))
                            && !i.InvoiceNo.StartsWith("INV-PEN-", StringComparison.OrdinalIgnoreCase)
                            && !i.InvoiceNo.StartsWith(TransferConstants.InvoicePrefix, StringComparison.OrdinalIgnoreCase))
                .OrderBy(i => i.DueDate)
                .ThenBy(i => i.Id)
                .ToList();

            var expiredWithoutMoveOut = ag.EndDate < localToday && ag.MoveOutRequest == null;

            // Ensure overdue invoice exists if agreement is strictly past EndDate with no move-out and no unpaid invoice
            if (unpaidPastDue.Count == 0 && expiredWithoutMoveOut && ag.MonthlyRateSnapshot > 0)
            {
                var existingUnpaidAny = ag.Invoices.Any(i =>
                    i.Status is InvoiceStatusConstants.Open or InvoiceStatusConstants.PartiallyPaid or InvoiceStatusConstants.Overdue
                    && (i.TotalAmount - i.PaidAmount) > 0);
                var allPaid = ag.Invoices.Any(i => i.Status == InvoiceStatusConstants.Paid);

                // Only generate auto-renewal overdue invoice if agreement was still active/overdue without an existing paid final settlement
                if (!existingUnpaidAny && !allPaid)
                {
                    var autoPeriod = $"AUTO-OVD-{ag.EndDate:yyyyMMdd}";
                    var ovdInv = new Invoice
                    {
                        InvoiceNo = $"INV-OVD-{ag.Id}-{ag.EndDate:yyMMdd}",
                        AgreementId = ag.Id,
                        CustomerId = ag.CustomerId,
                        BillingPeriod = autoPeriod,
                        IssueDate = ag.EndDate,
                        DueDate = ag.EndDate,
                        Currency = PaymentConstants.CurrencyVnd,
                        SubtotalAmount = ag.MonthlyRateSnapshot,
                        DiscountAmount = 0m,
                        TaxAmount = 0m,
                        TotalAmount = ag.MonthlyRateSnapshot,
                        PaidAmount = 0m,
                        Status = InvoiceStatusConstants.Draft,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    _db.Invoices.Add(ovdInv);
                    await _db.SaveChangesAsync(cancellationToken);

                    _db.InvoiceLines.Add(new InvoiceLine
                    {
                        InvoiceId = ovdInv.Id,
                        LineType = InvoiceLineTypeConstants.Rent,
                        Description = $"Gia hạn quá hạn hợp đồng #{ag.AgreementNo}",
                        Quantity = 1,
                        UnitPrice = ag.MonthlyRateSnapshot,
                        LineAmount = ag.MonthlyRateSnapshot,
                        Metadata = "{}"
                    });
                    await _db.SaveChangesAsync(cancellationToken);

                    // #164: draft -> overdue is rejected by trg_invoice_status_transition (SQL 51053); go through open.
                    ovdInv.Status = InvoiceStatusConstants.Open;
                    ovdInv.UpdatedAt = DateTimeOffset.UtcNow;
                    await _db.SaveChangesAsync(cancellationToken);
                    ovdInv.Status = InvoiceStatusConstants.Overdue;
                    ovdInv.UpdatedAt = DateTimeOffset.UtcNow;
                    await _db.SaveChangesAsync(cancellationToken);

                    ag.Invoices.Add(ovdInv);
                    unpaidPastDue.Add(ovdInv);
                }
            }

            if (unpaidPastDue.Count == 0)
                continue;

            foreach (var inv in unpaidPastDue.Where(i => i.Status == InvoiceStatusConstants.Open && i.DueDate < localToday))
            {
                inv.Status = InvoiceStatusConstants.Overdue;
                inv.UpdatedAt = now;
            }

            var targetInvoice = unpaidPastDue[0];
            var feeRule = ResolveLateFeeRule(activeLateFeeRules, ag.FacilityId, localToday);
            var effectiveGraceDays = feeRule != null ? feeRule.GraceDays : policyGraceDays;
            var daysPastDue = Math.Max(0, localToday.DayNumber - targetInvoice.DueDate.DayNumber);

            if (daysPastDue <= effectiveGraceDays)
                continue;

            // D+1 after grace: Transition agreement Active/ExpiringSoon -> Overdue
            if (ag.Status is RentalAgreementStatusConstants.Active or RentalAgreementStatusConstants.ExpiringSoon or "extended")
            {
                ag.Status = RentalAgreementStatusConstants.Overdue;
                ag.UpdatedAt = now;
            }

            // Open or get existing DelinquencyCase for targetInvoice
            var dCase = ag.DelinquencyCases
                .Where(c => c.ResolvedAt == null &&
                            c.Status != DelinquencyCaseStatusConstants.Cured &&
                            c.Status != DelinquencyCaseStatusConstants.Waived)
                .OrderByDescending(c => c.OpenedAt)
                .FirstOrDefault();

            var graceEndsAt = new DateTimeOffset(targetInvoice.DueDate.AddDays(effectiveGraceDays + 1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
            var outstandingTotal = unpaidPastDue.Sum(i => Math.Max(0m, i.TotalAmount - i.PaidAmount));

            if (dCase == null)
            {
                var openedAt = graceEndsAt < now ? graceEndsAt : now;
                dCase = new DelinquencyCase
                {
                    AgreementId = ag.Id,
                    InvoiceId = targetInvoice.Id,
                    Status = DelinquencyCaseStatusConstants.Delinquent,
                    OpenedAt = openedAt,
                    GraceEndsAt = graceEndsAt,
                    OutstandingSnapshot = Math.Max(1m, outstandingTotal),
                    Notes = $"Auto-opened by StorageLifecycleService ({daysPastDue}d past due)"
                };
                _db.DelinquencyCases.Add(dCase);
                await _db.SaveChangesAsync(cancellationToken);
            }

            // Suspend active PIN / access credentials immediately on D+1 overdue (idempotent)
            var activeCreds = ag.AccessCredentials
                .Where(c => c.Status == CredentialStatusConstants.Active || c.Status == CredentialStatusConstants.Pending)
                .ToList();

            if (activeCreds.Count > 0)
            {
                foreach (var cred in activeCreds)
                {
                    cred.Status = CredentialStatusConstants.Suspended;
                    cred.RevokedAt = null;
                }

                _db.DelinquencyActions.Add(new DelinquencyAction
                {
                    DelinquencyCaseId = dCase.Id,
                    ActionType = DelinquencyActionTypeConstants.CredentialSuspended,
                    Details = JsonSerializer.Serialize(new
                    {
                        note = $"Access suspended automatically due to overdue balance ({daysPastDue}d past due).",
                        suspendedCount = activeCreds.Count,
                        system = true
                    }),
                    PerformedBy = null,
                    OccurredAt = now
                });
                await _db.SaveChangesAsync(cancellationToken);
            }

            // Idempotent daily late_fee InvoiceLine accrual (at most 1 per calendar day in facility timezone)
            var feeDateMarker = $"\"feeDate\":\"{localToday:yyyy-MM-dd}\"";
            var alreadyChargedToday = targetInvoice.InvoiceLines.Any(l =>
                string.Equals(l.LineType, InvoiceLineTypeConstants.LateFee, StringComparison.OrdinalIgnoreCase) &&
                ((!string.IsNullOrEmpty(l.Metadata) && l.Metadata.Contains(feeDateMarker, StringComparison.Ordinal)) ||
                 (!string.IsNullOrEmpty(l.Description) && l.Description.Contains($"{localToday:yyyy-MM-dd}", StringComparison.Ordinal))));

            var dailyFee = ComputeDailyLateFee(feeRule, ag.MonthlyRateSnapshot);
            if (!alreadyChargedToday && dailyFee > 0m)
            {
                var feeLine = new InvoiceLine
                {
                    InvoiceId = targetInvoice.Id,
                    LineType = InvoiceLineTypeConstants.LateFee,
                    Description = $"Phí phạt quá hạn ngày {localToday:yyyy-MM-dd} (HĐ #{ag.AgreementNo})",
                    Quantity = 1,
                    UnitPrice = dailyFee,
                    LineAmount = dailyFee,
                    Metadata = JsonSerializer.Serialize(new
                    {
                        feeDate = localToday.ToString("yyyy-MM-dd"),
                        feeRuleCode = feeRule?.Code ?? "DEFAULT_LATE_FEE",
                        system = true
                    })
                };
                _db.InvoiceLines.Add(feeLine);

                if (_db.Database.IsSqlServer())
                {
                    await _db.SaveChangesAsync(cancellationToken);
                    await _db.Entry(targetInvoice).ReloadAsync(cancellationToken);
                }
                else
                {
                    targetInvoice.SubtotalAmount += dailyFee;
                    targetInvoice.TotalAmount += dailyFee;
                    targetInvoice.UpdatedAt = now;
                    await _db.SaveChangesAsync(cancellationToken);
                }

                dCase.OutstandingSnapshot = Math.Max(1m, unpaidPastDue.Sum(i => Math.Max(0m, i.TotalAmount - i.PaidAmount)));

                _db.DelinquencyActions.Add(new DelinquencyAction
                {
                    DelinquencyCaseId = dCase.Id,
                    ActionType = DelinquencyActionTypeConstants.LateFeeAdded,
                    Details = JsonSerializer.Serialize(new
                    {
                        feeDate = localToday.ToString("yyyy-MM-dd"),
                        amount = dailyFee,
                        invoiceNo = targetInvoice.InvoiceNo,
                        system = true
                    }),
                    PerformedBy = null,
                    OccurredAt = now
                });
                await _db.SaveChangesAsync(cancellationToken);
            }

            // > 30 days overdue -> transition to defaulted + termination_started
            var overdueFromEndDays = Math.Max(daysPastDue, localToday.DayNumber - ag.EndDate.DayNumber);
            if (overdueFromEndDays > policyDefaultAfterDays && ag.Status == RentalAgreementStatusConstants.Overdue)
            {
                ag.Status = "defaulted";
                ag.UpdatedAt = now;
                dCase.Status = DelinquencyCaseStatusConstants.TerminationStarted;

                _db.DelinquencyActions.Add(new DelinquencyAction
                {
                    DelinquencyCaseId = dCase.Id,
                    ActionType = DelinquencyActionTypeConstants.TerminationStarted,
                    Details = JsonSerializer.Serialize(new
                    {
                        note = $"Agreement transitioned to defaulted after {overdueFromEndDays} days overdue.",
                        system = true
                    }),
                    PerformedBy = null,
                    OccurredAt = now
                });
                await _db.SaveChangesAsync(cancellationToken);
            }

            // Notify customer and facility staff/manager once per day
            var custNotifyKey = $"overdue-cust-{ag.Id}-{localToday:yyyyMMdd}";
            if (!await _db.Notifications.AnyAsync(n => n.DeduplicationKey == custNotifyKey, cancellationToken))
            {
                await AddNotificationSafeAsync(
                    ag.CustomerId,
                    "AGREEMENT_OVERDUE",
                    $"Hợp đồng #{ag.AgreementNo} quá hạn thanh toán",
                    $"Hợp đồng #{ag.AgreementNo} đã quá hạn {daysPastDue} ngày. Mã PIN đã bị tạm khóa; vui lòng gia hạn hoặc thanh toán để mở lại quyền truy cập.",
                    custNotifyKey,
                    new { agreementId = ag.Id, agreementNo = ag.AgreementNo, daysPastDue, status = ag.Status },
                    now,
                    cancellationToken);

                var opsUserIds = await _db.StaffFacilityAssignments
                    .AsNoTracking()
                    .Where(s => s.FacilityId == ag.FacilityId && s.StartsAt <= now && (s.EndsAt == null || s.EndsAt > now))
                    .Select(s => s.EmployeeId)
                    .Distinct()
                    .ToListAsync(cancellationToken);

                foreach (var opsId in opsUserIds)
                {
                    var opsKey = $"overdue-ops-{ag.Id}-{opsId}-{localToday:yyyyMMdd}";
                    await AddNotificationSafeAsync(
                        opsId,
                        "AGREEMENT_OVERDUE_ALERT",
                        $"Cảnh báo quá hạn HĐ #{ag.AgreementNo}",
                        $"Hợp đồng #{ag.AgreementNo} quá hạn {daysPastDue} ngày ({ag.Status}). PIN đã bị khóa tự động.",
                        opsKey,
                        new { agreementId = ag.Id, facilityId = ag.FacilityId, daysPastDue, status = ag.Status },
                        now,
                        cancellationToken);
                }
            }
        }

        // 6. FR-2-11: Mark confirmed reservations past grace window as no_show
        await ProcessNoShowReservationsAsync(now, defaultTz, facilitiesById, cancellationToken);
    }

    private async Task ProcessNoShowReservationsAsync(
        DateTimeOffset now,
        TimeZoneInfo defaultTz,
        Dictionary<long, Facility> facilitiesById,
        CancellationToken cancellationToken)
    {
        var checkInGraceDays = ReservationSettings.DefaultCheckInGraceDays;

        var candidates = await _db.Reservations
            .Include(r => r.Appointments)
            .Include(r => r.RentalAgreement)
            .Include(r => r.UnitAllocation).ThenInclude(a => a!.StorageUnit)
            .Include(r => r.Customer)
            .Where(r => r.Status == ReservationStatusConstants.Confirmed)
            .OrderBy(r => r.StartDate)
            .Take(100)
            .ToListAsync(cancellationToken);

        foreach (var r in candidates)
        {
            var tz = facilitiesById.TryGetValue(r.FacilityId, out var fac)
                ? TimeZoneHelper.ResolveTimeZone(fac.Timezone, _rentalSettings.DefaultTimezone)
                : defaultTz;
            var localToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, tz).DateTime);

            var openCheckInAppts = r.Appointments
                .Where(a => a.AppointmentType == CheckInAppointmentHelper.AppointmentTypeCheckIn
                    && a.Status == CheckInAppointmentHelper.StatusScheduled)
                .OrderByDescending(a => a.CreatedAt)
                .ToList();

            var scheduledAppt = openCheckInAppts.FirstOrDefault();

            var effectiveCheckInDate = scheduledAppt != null
                ? DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(scheduledAppt.StartsAt, tz).DateTime)
                : r.StartDate;

            var anchorDate = r.StartDate > effectiveCheckInDate ? r.StartDate : effectiveCheckInDate;
            if (localToday <= anchorDate.AddDays(checkInGraceDays))
                continue;

            r.Status = ReservationStatusConstants.NoShow;
            r.UpdatedAt = now;

            if (r.RentalAgreement != null && r.RentalAgreement.Status == RentalAgreementStatusConstants.Draft)
            {
                r.RentalAgreement.Status = RentalAgreementStatusConstants.Cancelled;
                r.RentalAgreement.UpdatedAt = now;
            }

            foreach (var appt in openCheckInAppts)
            {
                appt.Status = CheckInAppointmentHelper.StatusCancelled;
                appt.UpdatedAt = now;
            }

            var staleCodes = await _db.CheckInCodes
                .Where(c => c.ReservationId == r.Id)
                .ToListAsync(cancellationToken);
            if (staleCodes.Count > 0)
            {
                _db.CheckInCodes.RemoveRange(staleCodes);
            }

            if (r.UnitAllocation != null)
            {
                r.UnitAllocation.Status = AllocationStatusConstants.Released;
                r.UnitAllocation.EndedAt = now;

                var unit = r.UnitAllocation.StorageUnit;
                if (unit != null && unit.PhysicalStatus == StorageUnitStatusConstants.Reserved)
                {
                    var hasOtherActiveAllocations = await _db.UnitAllocations.AnyAsync(a =>
                        a.StorageUnitId == unit.Id
                        && a.Id != r.UnitAllocation.Id
                        && a.Status == AllocationStatusConstants.Active,
                        cancellationToken);

                    if (!hasOtherActiveAllocations)
                    {
                        var oldStatus = unit.PhysicalStatus;
                        unit.PhysicalStatus = StorageUnitStatusConstants.Available;
                        unit.UpdatedAt = now;

                        _db.UnitStatusHistories.Add(new UnitStatusHistory
                        {
                            StorageUnitId = unit.Id,
                            OldStatus = oldStatus,
                            NewStatus = StorageUnitStatusConstants.Available,
                            Reason = $"Reservation {r.ReservationCode} marked no_show (FR-2-11).",
                            ChangedBy = null,
                            ChangedAt = now
                        });
                    }
                }
            }

            if (r.RentalAgreement != null)
            {
                var pendingPins = await _db.AccessCredentials
                    .Where(c => c.AgreementId == r.RentalAgreement.Id && c.Status != "revoked")
                    .ToListAsync(cancellationToken);
                foreach (var pin in pendingPins)
                {
                    pin.Status = "revoked";
                    pin.RevokedAt = now;
                }
            }

            // BR-RSV-05 / BR-INS-06: refund 100% deposit + 100% insurance (0% rent, keep booking fee)
            var bookingTerm = await _db.BookingTerms
                .AsNoTracking()
                .Where(t => t.ReservationId == r.Id)
                .Select(t => new { t.Premium })
                .FirstOrDefaultAsync(cancellationToken);
            var insuranceAmount = Math.Max(0m, bookingTerm?.Premium ?? 0m);
            var refundAmount = Math.Max(0m, r.DepositSnapshot) + insuranceAmount;

            if (refundAmount > 0 && r.RentalAgreement != null)
            {
                var existingRefund = await _db.Refunds.AnyAsync(rf =>
                    rf.AgreementId == r.RentalAgreement.Id && rf.Reason == "no_show",
                    cancellationToken);
                if (!existingRefund)
                {
                    var agreementInvoiceIds = _db.Invoices
                        .AsNoTracking()
                        .Where(i => i.AgreementId == r.RentalAgreement.Id || i.ReservationId == r.Id)
                        .Select(i => i.Id);

                    var settledPayments = await _db.Payments
                        .AsNoTracking()
                        .Where(p => agreementInvoiceIds.Contains(p.TargetInvoiceId)
                            && (p.Status == "succeeded" || p.Status == "partially_refunded"))
                        .OrderByDescending(p => p.PaidAt ?? p.CreatedAt)
                        .ToListAsync(cancellationToken);

                    if (settledPayments.Count > 0)
                    {
                        var paymentIds = settledPayments.Select(p => p.Id).ToArray();
                        var refundedByPayment = await _db.Refunds
                            .AsNoTracking()
                            .Where(rf => paymentIds.Contains(rf.PaymentId)
                                && (rf.Status == "succeeded" || rf.Status == "pending"))
                            .GroupBy(rf => rf.PaymentId)
                            .Select(g => new { PaymentId = g.Key, Total = g.Sum(x => x.Amount) })
                            .ToDictionaryAsync(x => x.PaymentId, x => x.Total, cancellationToken);

                        var remainingToRefund = refundAmount;
                        var partIdx = 0;
                        foreach (var payment in settledPayments)
                        {
                            if (remainingToRefund <= 0) break;
                            var alreadyRefunded = refundedByPayment.TryGetValue(payment.Id, out var prev) ? prev : 0m;
                            var availableOnPayment = Math.Max(0m, payment.Amount - alreadyRefunded);
                            if (availableOnPayment <= 0) continue;

                            var chunk = Math.Min(remainingToRefund, availableOnPayment);
                            partIdx++;
                            _db.Refunds.Add(new Refund
                            {
                                PaymentId = payment.Id,
                                AgreementId = r.RentalAgreement.Id,
                                Amount = chunk,
                                Currency = payment.Currency ?? "VND",
                                Reason = "no_show",
                                Provider = payment.Provider ?? "bank_transfer",
                                IdempotencyKey = $"no-show-refund-{r.Id}-{r.RentalAgreement.Id}-{partIdx}",
                                Status = "pending",
                                CreatedAt = now,
                                UpdatedAt = now
                            });
                            remainingToRefund -= chunk;
                        }
                    }
                }
            }

            await _db.SaveChangesAsync(cancellationToken);

            await AddNotificationSafeAsync(
                r.Customer.UserId,
                "RESERVATION_NO_SHOW",
                $"Đơn đặt chỗ {r.ReservationCode} đã quá hạn nhận kho",
                $"Đơn đặt chỗ {r.ReservationCode} đã được chuyển sang trạng thái không đến nhận kho (no-show). Khoản tiền cọc và phí bảo hiểm (nếu có) sẽ được xử lý hoàn trả theo chính sách.",
                $"no-show-cust-{r.Id}",
                new { reservationId = r.Id, reservationCode = r.ReservationCode, facilityId = r.FacilityId },
                now,
                cancellationToken);

            var managerUserIds = await _db.StaffFacilityAssignments
                .AsNoTracking()
                .Where(s => s.FacilityId == r.FacilityId && s.StartsAt <= now && (s.EndsAt == null || s.EndsAt > now))
                .Select(s => s.EmployeeId)
                .Distinct()
                .ToListAsync(cancellationToken);

            foreach (var mgrUserId in managerUserIds)
            {
                await AddNotificationSafeAsync(
                    mgrUserId,
                    "RESERVATION_NO_SHOW_FM",
                    $"Đơn {r.ReservationCode} đã chuyển no-show",
                    $"Đơn đặt chỗ {r.ReservationCode} đã quá hạn nhận kho và được tự động chuyển sang no-show, giải phóng ô kho.",
                    $"no-show-fm-{r.Id}-{mgrUserId}",
                    new { reservationId = r.Id, reservationCode = r.ReservationCode, facilityId = r.FacilityId },
                    now,
                    cancellationToken);
            }
        }
    }

    private async Task<(int GraceDays, int DefaultAfterDays)> LoadOverduePolicyAsync(CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, TimeZoneHelper.ResolveTimeZone(null, _rentalSettings.DefaultTimezone)).DateTime);
        var policy = await PolicyVersionHelper.GetActivePolicyAsync(_db, PolicyType.Overdue.ToDbValue(), today, cancellationToken);

        int graceDays = 0;
        int defaultAfterDays = 30;
        if (!string.IsNullOrWhiteSpace(policy?.Content))
        {
            try
            {
                using var doc = JsonDocument.Parse(policy.Content);
                if (doc.RootElement.TryGetProperty("grace_days", out var g) && g.TryGetInt32(out var gv))
                    graceDays = Math.Max(0, gv);
                if (doc.RootElement.TryGetProperty("default_after_days", out var d) && d.TryGetInt32(out var dv))
                    defaultAfterDays = Math.Max(1, dv);
            }
            catch (JsonException)
            {
                // Ignore malformed policy JSON
            }
        }
        return (graceDays, defaultAfterDays);
    }

    internal static bool IsMonthlyCycleAlreadyCovered(
        DateOnly cycleDueDate,
        IEnumerable<Invoice> invoices,
        IEnumerable<RentalRenewal> settledRenewals)
    {
        var dateStamp = cycleDueDate.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        var monthPeriod = $"AUTO-MTH-{dateStamp}";
        var ovdPeriod = $"AUTO-OVD-{dateStamp}";
        var rnwPeriod = $"AUTO-RNW-{dateStamp}";

        foreach (var inv in invoices)
        {
            if (string.Equals(inv.Status, InvoiceStatusConstants.Voided, StringComparison.OrdinalIgnoreCase))
                continue;

            var bp = inv.BillingPeriod;
            if (string.IsNullOrWhiteSpace(bp))
                continue;

            if (string.Equals(bp, monthPeriod, StringComparison.OrdinalIgnoreCase)
                || string.Equals(bp, ovdPeriod, StringComparison.OrdinalIgnoreCase)
                || string.Equals(bp, rnwPeriod, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (TryParseAutoPeriodStart(bp, out var periodStart)
                && cycleDueDate >= periodStart
                && cycleDueDate < periodStart.AddMonths(1))
            {
                return true;
            }
        }

        foreach (var renewal in settledRenewals)
        {
            var effectiveEnd = renewal.ApprovedEndDate ?? renewal.RequestedEndDate;
            if (cycleDueDate >= renewal.OldEndDate && cycleDueDate < effectiveEnd)
                return true;
        }

        return false;
    }

    private static bool TryParseAutoPeriodStart(string billingPeriod, out DateOnly periodStart)
    {
        periodStart = default;
        ReadOnlySpan<char> span = billingPeriod.AsSpan().Trim();
        if (!(span.StartsWith("AUTO-OVD-", StringComparison.OrdinalIgnoreCase)
              || span.StartsWith("AUTO-RNW-", StringComparison.OrdinalIgnoreCase)
              || span.StartsWith("AUTO-MTH-", StringComparison.OrdinalIgnoreCase)))
        {
            return false;
        }

        var datePart = span[9..];
        return datePart.Length == 8
            && DateOnly.TryParseExact(datePart, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out periodStart);
    }

    internal static FeeRule? ResolveLateFeeRule(IReadOnlyList<FeeRule> rules, long facilityId, DateOnly today)
    {
        return rules
            .Where(r => (r.FacilityId == facilityId || r.FacilityId == null)
                        && EffectivePeriod.Contains(r.ValidFrom, r.ValidTo, today))
            .OrderByDescending(r => r.FacilityId == facilityId ? 1 : 0)
            .ThenByDescending(r => r.ValidFrom)
            .ThenByDescending(r => r.Id)
            .FirstOrDefault();
    }

    // Daily rent = monthly rent / 30, the same month length as PricingEngine (free days)
    // and CustomerRentalService (proration).
    internal const decimal BillingDaysPerMonth = 30m;

    // BR-REN-02: a percentage late fee is a percentage of the daily rent, charged per day overdue.
    internal static decimal ComputeDailyLateFee(FeeRule? rule, decimal monthlyRate)
    {
        if (rule == null)
            return 0m;

        var method = rule.CalculationMethod.Trim().ToLowerInvariant();
        if (method == FeeCalculationMethod.Percentage.ToDbValue() || method == "percentage" || method == "percent")
        {
            var pct = rule.RatePercent ?? 0m;
            return Math.Round(monthlyRate * pct / 100m / BillingDaysPerMonth, 0, MidpointRounding.AwayFromZero);
        }

        return Math.Max(0m, rule.Amount ?? 0m);
    }

    private async Task AddNotificationSafeAsync(
        long recipientUserId,
        string templateCode,
        string subject,
        string body,
        string deduplicationKey,
        object payload,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        try
        {
            var exists = await _db.Notifications.AnyAsync(n => n.DeduplicationKey == deduplicationKey, cancellationToken);
            if (exists) return;

            var userEmail = await _db.Users
                .AsNoTracking()
                .Where(u => u.Id == recipientUserId)
                .Select(u => u.Email)
                .FirstOrDefaultAsync(cancellationToken);
            if (userEmail == null) return;

            _db.Notifications.Add(new Notification
            {
                UserId = recipientUserId,
                Channel = "in_app",
                TemplateCode = templateCode,
                Subject = subject.Length <= 255 ? subject : subject[..255],
                Payload = JsonSerializer.Serialize(new { body, data = payload }),
                Status = "sent",
                ScheduledAt = now,
                SentAt = now,
                Attempts = 1,
                DeduplicationKey = deduplicationKey,
                CreatedAt = now
            });
            await _db.SaveChangesAsync(cancellationToken);

            if (_realtimeNotifier != null)
            {
                await _realtimeNotifier.SendNotificationToUserAsync(recipientUserId, subject, body, payload);
            }

            if (_emailService != null && !string.IsNullOrWhiteSpace(userEmail))
            {
                try
                {
                    await _emailService.SendEmailAsync(
                        userEmail,
                        subject,
                        $"<p>{System.Net.WebUtility.HtmlEncode(body)}</p>",
                        cancellationToken);
                }
                catch (Exception emailEx)
                {
                    _logger.LogWarning(emailEx, "Skipped lifecycle email for user {UserId}: {Message}", recipientUserId, emailEx.Message);
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Skipped non-critical lifecycle notification for user {UserId}: {Message}", recipientUserId, ex.Message);
        }
    }
}
