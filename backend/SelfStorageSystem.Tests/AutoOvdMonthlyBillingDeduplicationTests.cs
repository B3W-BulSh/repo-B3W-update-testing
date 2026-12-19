using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Payments;
using SelfStorageSystem.Contracts.Customer.Rentals;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #345: Paying AUTO-OVD / AUTO-RNW / manual renewal must not cause StorageLifecycleService
// to emit a duplicate AUTO-MTH invoice for the already-paid period and re-lock the customer's PIN.
public class AutoOvdMonthlyBillingDeduplicationTests
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    private static async Task<HttpClient> CreateCustomerClientAsync(Phase3Group1WebFactory factory)
    {
        var authClient = factory.CreateClient();
        var loginResp = await authClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = "cust1@test.local",
            Password = "Pass@123"
        });
        loginResp.EnsureSuccessStatusCode();
        var token = (await loginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts))!.Data!.AccessToken;

        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task SendSePayWebhookAsync(
        Phase3Group1WebFactory factory,
        CheckoutResponse checkout,
        long sePayTxId)
    {
        var hookClient = factory.CreateClient();
        hookClient.DefaultRequestHeaders.Add("X-Api-Key", factory.SePayApiKey);
        var resp = await hookClient.PostAsJsonAsync("/api/v1/webhooks/sepay", new SePayWebhookPayload
        {
            Id = sePayTxId,
            Gateway = "MBBank",
            TransferType = "in",
            TransferAmount = checkout.Amount,
            Content = checkout.VietQr!.TransferContent,
            ReferenceCode = $"FT-345-{sePayTxId}"
        });
        resp.EnsureSuccessStatusCode();
    }

    private static async Task RunLifecycleAsync(Phase3Group1WebFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IStorageLifecycleService>().RunCycleAsync();
    }

    private static async Task<(long AgreementId, long CredId, long UnitId)> SeedAgreementAsync(
        Phase3Group1WebFactory factory,
        DateOnly startDate,
        DateOnly endDate,
        string initialStatus = RentalAgreementStatusConstants.Active,
        int? bookingTermsMonths = null)
    {
        var now = DateTimeOffset.UtcNow;
        var suffix = Random.Shared.Next(10000, 99999);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();

        var unit = new StorageUnit
        {
            FacilityId = 1,
            UnitTypeId = 1,
            UnitCode = $"U345-{suffix}",
            PhysicalStatus = StorageUnitStatusConstants.Occupied,
            CreatedAt = now.AddDays(-60),
            UpdatedAt = now.AddDays(-60)
        };
        db.StorageUnits.Add(unit);
        await db.SaveChangesAsync();

        var rsv = new Reservation
        {
            ReservationCode = $"RSV-345-{suffix}",
            CustomerId = 10,
            FacilityId = 1,
            UnitTypeId = 1,
            StartDate = startDate,
            EndDate = endDate,
            QuotedTotal = 2_000_000m,
            Status = ReservationStatusConstants.CheckedIn,
            CreatedAt = now.AddDays(-60),
            UpdatedAt = now.AddDays(-60)
        };
        db.Reservations.Add(rsv);
        await db.SaveChangesAsync();

        if (bookingTermsMonths.HasValue)
        {
            db.BookingTerms.Add(new BookingTerms
            {
                ReservationId = rsv.Id,
                Months = bookingTermsMonths.Value,
                RentDiscountPercent = 0,
                VatPercent = 0
            });
        }

        var agr = new RentalAgreement
        {
            AgreementNo = $"AGR-345-{suffix}",
            ReservationId = rsv.Id,
            CustomerId = 10,
            FacilityId = 1,
            PolicyVersionId = 1,
            StartDate = startDate,
            EndDate = endDate,
            MonthlyRateSnapshot = 1_000_000m,
            DepositSnapshot = 1_000_000m,
            DepositBalance = 1_000_000m,
            Status = initialStatus,
            CheckedInAt = now.AddDays(-35),
            CreatedAt = now.AddDays(-35),
            UpdatedAt = now.AddDays(-35)
        };
        db.RentalAgreements.Add(agr);
        await db.SaveChangesAsync();

        db.UnitAllocations.Add(new UnitAllocation
        {
            AgreementId = agr.Id,
            StorageUnitId = unit.Id,
            AllocationKind = AllocationKindConstants.Rental,
            AllocationStartDate = startDate,
            AllocationEndDate = endDate,
            Status = AllocationStatusConstants.Active,
            CreatedAt = now.AddDays(-35)
        });

        var cred = new AccessCredential
        {
            AgreementId = agr.Id,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword("246810"),
            DisplayHint = PinProtectionHelper.Encrypt("246810"),
            Status = CredentialStatusConstants.Active,
            IssuedAt = now.AddDays(-35),
            CreatedAt = now.AddDays(-35)
        };
        db.AccessCredentials.Add(cred);
        await db.SaveChangesAsync();

        return (agr.Id, cred.Id, unit.Id);
    }

    [Fact]
    public async Task AutoOvdInvoicePaidViaSepay_NextLifecycleCycle_DoesNotGenerateDuplicateAutoMthOrReLockPin()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
        var oldEndDate = today.AddDays(-2);
        var startDate = oldEndDate.AddMonths(-1);
        var expectedExtendedEndDate = oldEndDate.AddMonths(1);

        var (agrId, credId, _) = await SeedAgreementAsync(factory, startDate, oldEndDate);

        // Seed the overdue AUTO-OVD invoice (as generated after EndDate)
        long ovdInvoiceId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var ovdInv = new Invoice
            {
                InvoiceNo = $"INV-OVD-{agrId}-{oldEndDate:yyMMdd}",
                AgreementId = agrId,
                CustomerId = 10,
                BillingPeriod = $"AUTO-OVD-{oldEndDate:yyyyMMdd}",
                IssueDate = oldEndDate,
                DueDate = oldEndDate,
                Currency = PaymentConstants.CurrencyVnd,
                SubtotalAmount = 1_000_000m,
                TotalAmount = 1_000_000m,
                PaidAmount = 0m,
                Status = InvoiceStatusConstants.Open,
                CreatedAt = DateTimeOffset.UtcNow.AddDays(-2),
                UpdatedAt = DateTimeOffset.UtcNow.AddDays(-2)
            };
            db.Invoices.Add(ovdInv);
            await db.SaveChangesAsync();
            ovdInvoiceId = ovdInv.Id;
        }

        // 1. Lifecycle run #1 -> overdue + PIN suspended
        await RunLifecycleAsync(factory);

        using (var check1 = factory.Services.CreateScope())
        {
            var db = check1.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var agr = await db.RentalAgreements.FindAsync(agrId);
            var cred = await db.AccessCredentials.FindAsync(credId);
            Assert.Equal(RentalAgreementStatusConstants.Overdue, agr!.Status);
            Assert.Equal(CredentialStatusConstants.Suspended, cred!.Status);
        }

        // 2. Customer pays AUTO-OVD via checkout + SePay webhook -> active, EndDate +1 month, PIN active
        var custClient = await CreateCustomerClientAsync(factory);
        var checkoutResp = await custClient.PostAsJsonAsync("/api/v1/payments/checkout", new CreateCheckoutRequest
        {
            InvoiceId = ovdInvoiceId
        });
        checkoutResp.EnsureSuccessStatusCode();
        var checkout = (await checkoutResp.Content.ReadFromJsonAsync<ApiResponse<CheckoutResponse>>(JsonOpts))!.Data!;

        await SendSePayWebhookAsync(factory, checkout, 934501);

        using (var check2 = factory.Services.CreateScope())
        {
            var db = check2.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var agr = await db.RentalAgreements.FindAsync(agrId);
            var cred = await db.AccessCredentials.FindAsync(credId);
            var inv = await db.Invoices.FindAsync(ovdInvoiceId);
            Assert.Equal(RentalAgreementStatusConstants.Active, agr!.Status);
            Assert.Equal(expectedExtendedEndDate, agr.EndDate);
            Assert.Equal(CredentialStatusConstants.Active, cred!.Status);
            Assert.Equal(InvoiceStatusConstants.Paid, inv!.Status);
        }

        // 3. Lifecycle run #2 -> MUST NOT create AUTO-MTH for oldEndDate, MUST keep agreement active and PIN active!
        await RunLifecycleAsync(factory);

        using (var check3 = factory.Services.CreateScope())
        {
            var db = check3.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var agr = await db.RentalAgreements.Include(a => a.Invoices).SingleAsync(a => a.Id == agrId);
            var cred = await db.AccessCredentials.FindAsync(credId);

            Assert.Equal(RentalAgreementStatusConstants.Active, agr.Status);
            Assert.Equal(expectedExtendedEndDate, agr.EndDate);
            Assert.Equal(CredentialStatusConstants.Active, cred!.Status);
            Assert.DoesNotContain(agr.Invoices, i =>
                i.BillingPeriod != null &&
                i.BillingPeriod.StartsWith("AUTO-MTH-", StringComparison.OrdinalIgnoreCase));
        }
    }

    [Fact]
    public async Task AutoRnwInvoicePaidViaSepay_NextLifecycleCycle_DoesNotGenerateDuplicateAutoMth()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
        var oldEndDate = today.AddDays(2);
        var startDate = oldEndDate.AddMonths(-1);
        var expectedExtendedEndDate = oldEndDate.AddMonths(1);

        var (agrId, credId, _) = await SeedAgreementAsync(factory, startDate, oldEndDate);

        // 1. Lifecycle run #1 (within T-7) -> generates AUTO-RNW-{oldEndDate}
        await RunLifecycleAsync(factory);

        long autoRnwInvoiceId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var rnwInv = await db.Invoices.SingleAsync(i =>
                i.AgreementId == agrId &&
                i.BillingPeriod == $"AUTO-RNW-{oldEndDate:yyyyMMdd}");
            autoRnwInvoiceId = rnwInv.Id;
        }

        // 2. Customer pays AUTO-RNW via checkout + SePay webhook -> EndDate +1 month, active
        var custClient = await CreateCustomerClientAsync(factory);
        var checkoutResp = await custClient.PostAsJsonAsync("/api/v1/payments/checkout", new CreateCheckoutRequest
        {
            InvoiceId = autoRnwInvoiceId
        });
        checkoutResp.EnsureSuccessStatusCode();
        var checkout = (await checkoutResp.Content.ReadFromJsonAsync<ApiResponse<CheckoutResponse>>(JsonOpts))!.Data!;

        await SendSePayWebhookAsync(factory, checkout, 934502);

        // 3. Lifecycle run #2 -> MUST NOT generate duplicate AUTO-MTH for oldEndDate
        await RunLifecycleAsync(factory);

        using (var check = factory.Services.CreateScope())
        {
            var db = check.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var agr = await db.RentalAgreements.Include(a => a.Invoices).SingleAsync(a => a.Id == agrId);
            var cred = await db.AccessCredentials.FindAsync(credId);

            Assert.Equal(RentalAgreementStatusConstants.Active, agr.Status);
            Assert.Equal(expectedExtendedEndDate, agr.EndDate);
            Assert.Equal(CredentialStatusConstants.Active, cred!.Status);
            Assert.DoesNotContain(agr.Invoices, i =>
                i.BillingPeriod != null &&
                i.BillingPeriod.StartsWith("AUTO-MTH-", StringComparison.OrdinalIgnoreCase));
        }
    }

    [Fact]
    public async Task ManualRenewalPaidViaSepay_NextLifecycleCycle_DoesNotGenerateDuplicateAutoMth()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
        var oldEndDate = today.AddDays(2);
        var startDate = oldEndDate.AddMonths(-1);
        var expectedExtendedEndDate = oldEndDate.AddMonths(2);

        var (agrId, credId, _) = await SeedAgreementAsync(factory, startDate, oldEndDate);

        // 1. Customer submits manual 2-month renewal and pays via checkout + SePay webhook
        var custClient = await CreateCustomerClientAsync(factory);
        var renewResp = await custClient.PostAsJsonAsync($"/api/v1/rentals/{agrId}/renew", new
        {
            durationMonths = 2
        });
        Assert.Equal(HttpStatusCode.Created, renewResp.StatusCode);
        var renewal = (await renewResp.Content.ReadFromJsonAsync<ApiResponse<RenewAgreementResponseDto>>(JsonOpts))!.Data!;

        var checkoutResp = await custClient.PostAsJsonAsync("/api/v1/payments/checkout", new CreateCheckoutRequest
        {
            RenewalId = renewal.RenewalId
        });
        checkoutResp.EnsureSuccessStatusCode();
        var checkout = (await checkoutResp.Content.ReadFromJsonAsync<ApiResponse<CheckoutResponse>>(JsonOpts))!.Data!;

        await SendSePayWebhookAsync(factory, checkout, 934503);

        // 2. Lifecycle run -> MUST NOT generate duplicate AUTO-MTH for the prepaid renewal months
        await RunLifecycleAsync(factory);

        using (var check = factory.Services.CreateScope())
        {
            var db = check.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var agr = await db.RentalAgreements.Include(a => a.Invoices).SingleAsync(a => a.Id == agrId);
            var cred = await db.AccessCredentials.FindAsync(credId);

            Assert.Equal(RentalAgreementStatusConstants.Active, agr.Status);
            Assert.Equal(expectedExtendedEndDate, agr.EndDate);
            Assert.Equal(CredentialStatusConstants.Active, cred!.Status);
            Assert.DoesNotContain(agr.Invoices, i =>
                i.BillingPeriod != null &&
                i.BillingPeriod.StartsWith("AUTO-MTH-", StringComparison.OrdinalIgnoreCase));
        }
    }

    [Fact]
    public async Task MultiMonthOriginalAgreement_WithoutCoveringRenewal_StillGeneratesMonthlyInvoice()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
        var startDate = today.AddDays(3).AddMonths(-1); // next monthly cycle is due in 3 days (within T-7 lead)
        var endDate = startDate.AddMonths(3);
        var expectedCycleDueDate = startDate.AddMonths(1);

        var (agrId, _, _) = await SeedAgreementAsync(factory, startDate, endDate, bookingTermsMonths: 3);

        await RunLifecycleAsync(factory);

        using var check = factory.Services.CreateScope();
        var db = check.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var agr = await db.RentalAgreements.Include(a => a.Invoices).SingleAsync(a => a.Id == agrId);

        Assert.Contains(agr.Invoices, i =>
            i.BillingPeriod == $"AUTO-MTH-{expectedCycleDueDate:yyyyMMdd}" &&
            i.Status == InvoiceStatusConstants.Open);
    }
}
