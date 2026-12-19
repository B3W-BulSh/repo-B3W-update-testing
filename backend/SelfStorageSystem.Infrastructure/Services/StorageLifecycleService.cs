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
        // Project only pricing fields. Never load evidence into a billing batch.
        var pricingTerms = await _db.BookingTerms.AsNoTracking()
            .Where(t => reservationIds.Contains(t.ReservationId))
            .Select(t => new { t.ReservationId, t.Months, t.RentDiscountPercent, t.VatPercent })
            .ToDictionaryAsync(t => t.ReservationId, cancellationToken);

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
                    for (var k = 1; k <= 24; k++)
                    {
                        var cycleDueDate = ag.StartDate.AddMonths(k);
                        if (cycleDueDate > ag.EndDate.AddDays(-15)) break;
                        if (cycleDueDate.DayNumber - localToday.DayNumber > invoiceLeadDays) break;

                        var monthPeriod = $"AUTO-MTH-{cycleDueDate:yyyyMMdd}";
                        var hasMonthInvoice = ag.Invoices.Any(i =>
                            i.Status != InvoiceStatusConstants.Voided
                            && string.Equals(i.BillingPeriod, monthPeriod, StringComparison.OrdinalIgnoreCase));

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

        // 3. D+1 Overdue Detection, 5-day Call Tickets (EndDate..EndDate+4), Daily Late-Fee Accrual, PIN Suspension, & >4d Defaulted
        var agreementsToEvaluate = await _db.RentalAgreements
            .Include(a => a.Invoices)
                .ThenInclude(i => i.InvoiceLines)
            .Include(a => a.DelinquencyCases)
            .Include(a => a.AccessCredentials)
            .Include(a => a.MoveOutRequest)
            .Include(a => a.UnitAllocations)
                .ThenInclude(ua => ua.StorageUnit)
            .Include(a => a.Customer)
                .ThenInclude(c => c.User)
            .Where(a => a.Status == RentalAgreementStatusConstants.Active
                        || a.Status == RentalAgreementStatusConstants.ExpiringSoon
                        || a.Status == "extended"
                        || a.Status == RentalAgreementStatusConstants.Overdue
                        || a.Status == "defaulted")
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

            var activeAlloc = ag.UnitAllocations.FirstOrDefault(ua => ua.Status == AllocationStatusConstants.Active);
            var daysFromEnd = localToday.DayNumber - ag.EndDate.DayNumber;
            var onTimeMoveOut = LiquidationEligibilityHelper.HasOnTimeMoveOutInProgress(ag);

            // 3a. Auto-create daily SupportTicket for FM -> Staff phone call during 5-day window (EndDate .. EndDate + defaultAfterDays), unless an on-time move-out is in progress
            if (ag.Status is RentalAgreementStatusConstants.Active or RentalAgreementStatusConstants.ExpiringSoon or "extended" or RentalAgreementStatusConstants.Overdue
                && ag.MoveOutRequest?.Status != MoveOutStatusConstants.Completed
                && !onTimeMoveOut
                && activeAlloc != null
                && daysFromEnd >= 0
                && daysFromEnd <= policyDefaultAfterDays)
            {
                var callTicketNo = $"{LiquidationEligibilityHelper.CallTicketPrefix}{ag.Id}-{localToday:yyyyMMdd}";
                var ticketExists = await _db.SupportTickets.AnyAsync(t => t.TicketNo == callTicketNo, cancellationToken);
                var customerExists = await _db.CustomerProfiles.AnyAsync(c => c.UserId == ag.CustomerId, cancellationToken);
                if (!ticketExists && customerExists)
                {
                    var dayIndex = daysFromEnd + 1;
                    var totalCallDays = policyDefaultAfterDays + 1;
                    var unitCode = activeAlloc.StorageUnit?.UnitCode ?? "N/A";
                    var phone = ag.Customer?.User?.PhoneNumber;
                    var phoneDisplay = string.IsNullOrWhiteSpace(phone) ? "chưa có SĐT" : phone.Trim();
                    var subject = $"[Nhắc gọi ngày {dayIndex}/{totalCallDays}] HĐ #{ag.AgreementNo} ({unitCode})";
                    var description = $"Gọi nhắc khách {ag.Customer?.FullName ?? ""} (SĐT: {phoneDisplay}) cho HĐ #{ag.AgreementNo}, ô {unitCode}, hết hạn {ag.EndDate:dd/MM/yyyy} (ngày {dayIndex}/{totalCallDays}). Quá {policyDefaultAfterDays} ngày sau hết hạn sẽ thanh lý.";
                    var callTicket = new SupportTicket
                    {
                        TicketNo = callTicketNo.Length <= 255 ? callTicketNo : callTicketNo[..255],
                        FacilityId = ag.FacilityId,
                        CustomerId = ag.CustomerId,
                        AgreementId = ag.Id,
                        StorageUnitId = activeAlloc.StorageUnitId,
                        Category = TicketCategoryConstants.Payment,
                        Priority = TicketPriorityConstants.High,
                        Subject = subject.Length <= 255 ? subject : subject[..255],
                        Description = description.Length <= 255 ? description : description[..255],
                        Status = TicketStatusConstants.Open,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    _db.SupportTickets.Add(callTicket);
                    await _db.SaveChangesAsync(cancellationToken);

                    if (_realtimeNotifier != null)
                    {
                        try
                        {
                            await _realtimeNotifier.SendTicketUpdateAsync(ag.FacilityId, new
                            {
                                ticketId = callTicket.Id,
                                ticketNo = callTicket.TicketNo,
                                status = callTicket.Status,
                                subject = callTicket.Subject,
                                facilityId = callTicket.FacilityId
                            });
                        }
                        catch (Exception ex)
                        {
                            _logger.LogWarning(ex, "Skipped realtime broadcast for call ticket {TicketNo}", callTicket.TicketNo);
                        }
                    }
                }
            }

            var unpaidPastDue = LiquidationEligibilityHelper.GetEligiblePastDueInvoices(ag.Invoices, localToday);

            var hasActiveAlloc = activeAlloc != null;
            var expiredWithoutMoveOut = ag.EndDate < localToday
                && hasActiveAlloc
                && ag.MoveOutRequest?.Status != MoveOutStatusConstants.Completed
                && !onTimeMoveOut;

            // Ensure overdue invoice exists if agreement is strictly past EndDate with active allocation and no completed move-out (unless an on-time move-out is in progress)
            if (unpaidPastDue.Count == 0 && expiredWithoutMoveOut && ag.MonthlyRateSnapshot > 0
                && ag.Status is RentalAgreementStatusConstants.Active or RentalAgreementStatusConstants.ExpiringSoon or "extended" or RentalAgreementStatusConstants.Overdue)
            {
                var existingUnpaidAny = ag.Invoices.Any(i =>
                    i.Status is InvoiceStatusConstants.Open or InvoiceStatusConstants.PartiallyPaid or InvoiceStatusConstants.Overdue
                    && (i.TotalAmount - i.PaidAmount) > 0);
                var autoPeriod = $"AUTO-OVD-{ag.EndDate:yyyyMMdd}";
                var hasAutoOvdAlready = ag.Invoices.Any(i =>
                    string.Equals(i.BillingPeriod, autoPeriod, StringComparison.OrdinalIgnoreCase)
                    && i.Status != InvoiceStatusConstants.Voided);

                if (!existingUnpaidAny && !hasAutoOvdAlready)
                {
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
            {
                if (ag.Status == RentalAgreementStatusConstants.Overdue)
                {
                    var hasAnyUnpaidDebt = ag.Invoices.Any(i =>
                        i.Status is InvoiceStatusConstants.Open or InvoiceStatusConstants.PartiallyPaid or InvoiceStatusConstants.Overdue
                        && (i.TotalAmount - i.PaidAmount) > 0m);

                    if (!hasAnyUnpaidDebt)
                    {
                        foreach (var openCase in ag.DelinquencyCases.Where(c => c.ResolvedAt == null))
                        {
                            openCase.Status = DelinquencyCaseStatusConstants.Cured;
                            openCase.ResolvedAt = now;
                        }

                        if (ag.EndDate >= localToday)
                        {
                            ag.Status = ag.EndDate <= localToday.AddDays(7)
                                ? RentalAgreementStatusConstants.ExpiringSoon
                                : RentalAgreementStatusConstants.Active;
                            ag.UpdatedAt = now;

                            foreach (var cred in ag.AccessCredentials.Where(c => c.Status == CredentialStatusConstants.Suspended))
                            {
                                cred.Status = CredentialStatusConstants.Active;
                                cred.RevokedAt = null;
                            }
                        }
                        else
                        {
                            ag.Status = "expired";
                            ag.UpdatedAt = now;
                        }

                        await _db.SaveChangesAsync(cancellationToken);
                    }
                }
                continue;
            }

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

            // > default_after_days (default 4) past EndDate -> transition to defaulted + termination_started (unless an on-time move-out is in progress)
            var daysPastEndDate = localToday.DayNumber - ag.EndDate.DayNumber;
            if (daysPastEndDate > policyDefaultAfterDays && ag.Status == RentalAgreementStatusConstants.Overdue && !onTimeMoveOut)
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
                        note = $"Agreement transitioned to defaulted after {daysPastEndDate} days past EndDate.",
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
    }

    private async Task<(int GraceDays, int DefaultAfterDays)> LoadOverduePolicyAsync(CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(_clock.GetUtcNow(), TimeZoneHelper.ResolveTimeZone(null, _rentalSettings.DefaultTimezone)).DateTime);
        return await LiquidationEligibilityHelper.LoadOverduePolicyAsync(_db, today, cancellationToken);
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
