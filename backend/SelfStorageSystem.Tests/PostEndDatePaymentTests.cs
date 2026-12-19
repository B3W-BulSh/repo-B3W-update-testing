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
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

/// <summary>
/// FR-6-03 / FR-6-10 and clause 2026-12-19.1: an auto-renewal / overdue invoice paid after EndDate
/// must not extend the agreement or restore the PIN; paid on or before EndDate it extends one month.
/// Payments go through the real checkout + SePay webhook path.
/// </summary>
public class PostEndDatePaymentTests
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    private static DateOnly GetFacilityToday()
        => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

    private static async Task<HttpClient> CreateClientForAsync(Phase3Group1WebFactory factory, string email, string password)
    {
        var client = factory.CreateClient();
        var loginResp = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = email, Password = password });
        loginResp.EnsureSuccessStatusCode();
        var loginBody = await loginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", loginBody!.Data!.AccessToken);
        return client;
    }

    private static async Task<(long AgreementId, long CredentialId, DateOnly EndDate)> SeedAsync(
        Phase3Group1WebFactory factory,
        int endDateOffsetFromToday,
        bool paidInitialInvoice,
        bool seedAutoRnw = false)
    {
        var today = GetFacilityToday();
        var now = DateTimeOffset.UtcNow;
        var endDate = today.AddDays(endDateOffsetFromToday);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();

        var existing = await db.PolicyVersions.Where(p => p.PolicyType == "overdue").ToListAsync();
        if (existing.Count > 0) db.PolicyVersions.RemoveRange(existing);
        db.PolicyVersions.Add(new PolicyVersion
        {
            PolicyType = "overdue",
            Version = "2026.4D",
            Content = JsonSerializer.Serialize(new { grace_days = 0, default_after_days = 4 }),
            ValidFrom = today.AddDays(-90),
            CreatedBy = 30,
            CreatedAt = now
        });

        const long unitId = 101L;
        var unit = await db.StorageUnits.FindAsync(unitId);
        unit!.PhysicalStatus = StorageUnitStatusConstants.Occupied;

        var agrId = 8000L + Random.Shared.Next(100, 800);
        var agr = new RentalAgreement
        {
            Id = agrId,
            AgreementNo = $"AGR-PED-{agrId}",
            CustomerId = 10,
            FacilityId = 1,
            ReservationId = 0,
            PolicyVersionId = 1,
            StartDate = endDate.AddMonths(-1),
            EndDate = endDate,
            MonthlyRateSnapshot = 1_000_000m,
            DepositSnapshot = 1_000_000m,
            DepositBalance = 1_000_000m,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = now.AddDays(-30),
            CreatedAt = now.AddDays(-30),
            UpdatedAt = now
        };
        db.RentalAgreements.Add(agr);

        db.UnitAllocations.Add(new UnitAllocation
        {
            AgreementId = agrId,
            StorageUnitId = unitId,
            AllocationKind = "rental",
            AllocationStartDate = agr.StartDate,
            AllocationEndDate = agr.EndDate,
            Status = AllocationStatusConstants.Active,
            CreatedAt = now.AddDays(-30)
        });

        var cred = new AccessCredential
        {
            AgreementId = agrId,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword("135790"),
            DisplayHint = PinProtectionHelper.Encrypt("135790"),
            Status = CredentialStatusConstants.Active,
            IssuedAt = now.AddDays(-30),
            CreatedAt = now.AddDays(-30)
        };
        db.AccessCredentials.Add(cred);

        db.Invoices.Add(new Invoice
        {
            InvoiceNo = $"INV-PED-{agrId}",
            AgreementId = agrId,
            CustomerId = 10,
            BillingPeriod = paidInitialInvoice ? "2026-10" : $"AUTO-OVD-{endDate:yyyyMMdd}",
            IssueDate = paidInitialInvoice ? endDate.AddDays(-30) : endDate,
            DueDate = paidInitialInvoice ? endDate.AddDays(-30) : endDate,
            Currency = "VND",
            SubtotalAmount = 1_000_000m,
            TotalAmount = 1_000_000m,
            PaidAmount = paidInitialInvoice ? 1_000_000m : 0m,
            Status = paidInitialInvoice ? InvoiceStatusConstants.Paid : InvoiceStatusConstants.Open,
            CreatedAt = now.AddDays(-30),
            UpdatedAt = now
        });

        if (seedAutoRnw)
        {
            var rnw = new Invoice
            {
                InvoiceNo = $"INV-AUTO-{agrId}-{endDate:yyMMdd}",
                AgreementId = agrId,
                CustomerId = 10,
                BillingPeriod = $"AUTO-RNW-{endDate:yyyyMMdd}",
                IssueDate = endDate,
                DueDate = endDate,
                Currency = "VND",
                SubtotalAmount = 1_000_000m,
                TotalAmount = 1_000_000m,
                PaidAmount = 0m,
                Status = InvoiceStatusConstants.Open,
                CreatedAt = now.AddDays(-8),
                UpdatedAt = now
            };
            rnw.InvoiceLines.Add(new InvoiceLine
            {
                LineType = InvoiceLineTypeConstants.Rent,
                Description = "Auto renewal",
                Quantity = 1,
                UnitPrice = 1_000_000m,
                LineAmount = 1_000_000m,
                Metadata = "{}"
            });
            db.Invoices.Add(rnw);
        }

        await db.SaveChangesAsync();
        return (agrId, cred.Id, endDate);
    }

    private static async Task RunLifecycleAsync(Phase3Group1WebFactory factory)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IStorageLifecycleService>().RunCycleAsync();
    }

    private static async Task<long> FindInvoiceIdAsync(Phase3Group1WebFactory factory, long agrId, string billingPeriod)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var inv = await db.Invoices.AsNoTracking()
            .SingleAsync(i => i.AgreementId == agrId && i.BillingPeriod == billingPeriod);
        return inv.Id;
    }

    private static async Task PayInvoiceAsync(Phase3Group1WebFactory factory, long invoiceId)
    {
        var cust = await CreateClientForAsync(factory, "cust1@test.local", "Pass@123");
        var chkResp = await cust.PostAsJsonAsync("/api/v1/payments/checkout", new CreateCheckoutRequest { InvoiceId = invoiceId });
        Assert.True(chkResp.IsSuccessStatusCode, $"checkout failed: {(int)chkResp.StatusCode} {await chkResp.Content.ReadAsStringAsync()}");
        var chk = (await chkResp.Content.ReadFromJsonAsync<ApiResponse<CheckoutResponse>>(JsonOpts))!.Data!;

        var hook = factory.CreateClient();
        hook.DefaultRequestHeaders.Add("X-Api-Key", factory.SePayApiKey);
        var hookResp = await hook.PostAsJsonAsync("/api/v1/webhooks/sepay", new SePayWebhookPayload
        {
            Id = Random.Shared.NextInt64(100000, 99999999),
            Gateway = "MBBank",
            TransferType = "in",
            TransferAmount = chk.Amount,
            Content = chk.VietQr!.TransferContent,
            ReferenceCode = $"FT-PED-{Guid.NewGuid():N}"
        });
        Assert.True(hookResp.IsSuccessStatusCode, $"webhook failed: {(int)hookResp.StatusCode} {await hookResp.Content.ReadAsStringAsync()}");
    }

    private static async Task<(RentalAgreement Agr, AccessCredential Cred, List<UnitAllocation> Allocs, int InvoiceCount)> LoadAsync(
        Phase3Group1WebFactory factory, long agrId, long credId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var agr = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrId);
        var cred = await db.AccessCredentials.AsNoTracking().SingleAsync(c => c.Id == credId);
        var allocs = await db.UnitAllocations.AsNoTracking()
            .Where(a => a.AgreementId == agrId && a.Status == AllocationStatusConstants.Active).ToListAsync();
        var count = await db.Invoices.AsNoTracking().CountAsync(i => i.AgreementId == agrId);
        return (agr, cred, allocs, count);
    }

    [Fact]
    public async Task AutoOvdPaidAfterEndDate_MovesToExpired_KeepsEndDateAndPinSuspended()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, credId, endDate) = await SeedAsync(factory, endDateOffsetFromToday: -2, paidInitialInvoice: false);

        await RunLifecycleAsync(factory);
        var before = await LoadAsync(factory, agrId, credId);
        Assert.Equal(RentalAgreementStatusConstants.Overdue, before.Agr.Status);
        Assert.Equal(CredentialStatusConstants.Suspended, before.Cred.Status);

        var invId = await FindInvoiceIdAsync(factory, agrId, $"AUTO-OVD-{endDate:yyyyMMdd}");
        await PayInvoiceAsync(factory, invId);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var inv = await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invId);
            Assert.Equal(InvoiceStatusConstants.Paid, inv.Status);
        }

        var paid = await LoadAsync(factory, agrId, credId);
        Assert.Equal("expired", paid.Agr.Status);
        Assert.Equal(endDate, paid.Agr.EndDate);
        Assert.All(paid.Allocs, a => Assert.Equal(endDate, a.AllocationEndDate));
        Assert.Equal(CredentialStatusConstants.Suspended, paid.Cred.Status);

        await RunLifecycleAsync(factory);
        var after = await LoadAsync(factory, agrId, credId);
        Assert.Equal("expired", after.Agr.Status);
        Assert.Equal(paid.InvoiceCount, after.InvoiceCount);

        var cust = await CreateClientForAsync(factory, "cust1@test.local", "Pass@123");
        var renewResp = await cust.PostAsJsonAsync($"/api/v1/rentals/{agrId}/renew", new { durationMonths = 1 });
        Assert.Equal(HttpStatusCode.Conflict, renewResp.StatusCode);
    }

    [Fact]
    public async Task AutoRnwPaidBeforeEndDate_ExtendsOneMonth()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, credId, endDate) = await SeedAsync(factory, endDateOffsetFromToday: 2, paidInitialInvoice: true);

        await RunLifecycleAsync(factory);
        var invId = await FindInvoiceIdAsync(factory, agrId, $"AUTO-RNW-{endDate:yyyyMMdd}");
        await PayInvoiceAsync(factory, invId);

        var r = await LoadAsync(factory, agrId, credId);
        var newEnd = endDate.AddMonths(1);
        Assert.Equal(newEnd, r.Agr.EndDate);
        Assert.Contains(r.Agr.Status, new[] { RentalAgreementStatusConstants.Active, RentalAgreementStatusConstants.ExpiringSoon });
        Assert.Equal(CredentialStatusConstants.Active, r.Cred.Status);
        Assert.All(r.Allocs, a => Assert.Equal(newEnd, a.AllocationEndDate));
    }

    [Fact]
    public async Task AutoRnwPaidAfterEndDate_MovesToExpired_NoExtension()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, credId, endDate) = await SeedAsync(factory, endDateOffsetFromToday: -1, paidInitialInvoice: true, seedAutoRnw: true);

        await RunLifecycleAsync(factory);
        var before = await LoadAsync(factory, agrId, credId);
        Assert.Equal(RentalAgreementStatusConstants.Overdue, before.Agr.Status);
        Assert.Equal(CredentialStatusConstants.Suspended, before.Cred.Status);

        var invId = await FindInvoiceIdAsync(factory, agrId, $"AUTO-RNW-{endDate:yyyyMMdd}");
        await PayInvoiceAsync(factory, invId);

        var r = await LoadAsync(factory, agrId, credId);
        Assert.Equal("expired", r.Agr.Status);
        Assert.Equal(endDate, r.Agr.EndDate);
        Assert.Equal(CredentialStatusConstants.Suspended, r.Cred.Status);
    }

    [Fact]
    public async Task AutoRnwPaidOnEndDate_ExtendsOneMonth()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, credId, endDate) = await SeedAsync(factory, endDateOffsetFromToday: 0, paidInitialInvoice: true);

        await RunLifecycleAsync(factory);
        var invId = await FindInvoiceIdAsync(factory, agrId, $"AUTO-RNW-{endDate:yyyyMMdd}");
        await PayInvoiceAsync(factory, invId);

        var r = await LoadAsync(factory, agrId, credId);
        Assert.Equal(endDate.AddMonths(1), r.Agr.EndDate);
        Assert.Equal(CredentialStatusConstants.Active, r.Cred.Status);
        Assert.NotEqual("expired", r.Agr.Status);
        Assert.NotEqual(RentalAgreementStatusConstants.Overdue, r.Agr.Status);
    }
}
