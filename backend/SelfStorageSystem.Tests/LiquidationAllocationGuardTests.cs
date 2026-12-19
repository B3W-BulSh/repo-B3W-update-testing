using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Infrastructure.Persistence;
using Xunit;

namespace SelfStorageSystem.Tests;

public class LiquidationAllocationGuardTests
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    private static async Task<(Phase3Group1WebFactory Factory, HttpClient MgrClient, long AgreementAId, long UnitId)> SeedAsync(
        string? allocAStatus,
        string unitPhysicalStatus,
        bool seedActiveAgreementB)
    {
        var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.ToOffset(TimeSpan.FromHours(7)).DateTime);
        const long unitId = 101L;
        const long agreementAId = 901L;

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var unit = await db.StorageUnits.FindAsync(unitId);
            unit!.PhysicalStatus = unitPhysicalStatus;

            db.RentalAgreements.Add(new RentalAgreement
            {
                Id = agreementAId,
                AgreementNo = "AGR-A-901",
                CustomerId = 10,
                FacilityId = 1,
                ReservationId = 0,
                PolicyVersionId = 1,
                Status = "defaulted",
                StartDate = today.AddDays(-61),
                EndDate = today.AddDays(-31),
                MonthlyRateSnapshot = 1_000_000m,
                DepositSnapshot = 1_000_000m,
                DepositBalance = 1_000_000m,
                CheckedInAt = now.AddDays(-61),
                CreatedAt = now.AddDays(-61),
                UpdatedAt = now.AddDays(-61)
            });

            db.Invoices.Add(new Invoice
            {
                Id = 9010,
                InvoiceNo = "INV-A-9010",
                AgreementId = agreementAId,
                CustomerId = 10,
                BillingPeriod = "2026-11",
                IssueDate = today.AddDays(-40),
                DueDate = today.AddDays(-31),
                Currency = "VND",
                SubtotalAmount = 1_000_000m,
                TotalAmount = 1_000_000m,
                PaidAmount = 0m,
                Status = InvoiceStatusConstants.Overdue,
                CreatedAt = now.AddDays(-40),
                UpdatedAt = now.AddDays(-31)
            });

            db.DelinquencyCases.Add(new DelinquencyCase
            {
                Id = 901,
                AgreementId = agreementAId,
                InvoiceId = 9010,
                Status = DelinquencyCaseStatusConstants.Delinquent,
                OpenedAt = now.AddDays(-30),
                OutstandingSnapshot = 1_000_000m
            });

            if (allocAStatus != null)
            {
                db.UnitAllocations.Add(new UnitAllocation
                {
                    Id = 901,
                    AgreementId = agreementAId,
                    StorageUnitId = unitId,
                    AllocationKind = "rental",
                    AllocationStartDate = today.AddDays(-61),
                    AllocationEndDate = today.AddDays(-7),
                    EndedAt = allocAStatus == AllocationStatusConstants.Released ? now.AddDays(-7) : null,
                    Status = allocAStatus,
                    CreatedAt = now.AddDays(-61)
                });
            }

            if (seedActiveAgreementB)
            {
                const long agreementBId = 902L;
                db.RentalAgreements.Add(new RentalAgreement
                {
                    Id = agreementBId,
                    AgreementNo = "AGR-B-902",
                    CustomerId = 11,
                    FacilityId = 1,
                    ReservationId = 0,
                    PolicyVersionId = 1,
                    Status = RentalAgreementStatusConstants.Active,
                    StartDate = today.AddDays(-1),
                    EndDate = today.AddDays(29),
                    MonthlyRateSnapshot = 1_000_000m,
                    DepositSnapshot = 1_000_000m,
                    DepositBalance = 1_000_000m,
                    CheckedInAt = now.AddDays(-1),
                    CreatedAt = now.AddDays(-1),
                    UpdatedAt = now.AddDays(-1)
                });

                db.UnitAllocations.Add(new UnitAllocation
                {
                    Id = 902,
                    AgreementId = agreementBId,
                    StorageUnitId = unitId,
                    AllocationKind = "rental",
                    AllocationStartDate = today.AddDays(-1),
                    AllocationEndDate = today.AddDays(29),
                    Status = AllocationStatusConstants.Active,
                    CreatedAt = now.AddDays(-1)
                });
            }

            await db.SaveChangesAsync();
        }

        var mgrClient = factory.CreateClient();
        var loginResp = await mgrClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = "mgr1@test.local", Password = "Pass@123" });
        loginResp.EnsureSuccessStatusCode();
        var loginBody = await loginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts);
        mgrClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", loginBody!.Data!.AccessToken);

        return (factory, mgrClient, agreementAId, unitId);
    }

    [Fact]
    public async Task Liquidate_WhenAllocationReleasedAndUnitOccupiedByAgreementB_Returns409AndLeavesUnitAndAgreementUntouched()
    {
        var (factory, mgrClient, agrAId, unitId) = await SeedAsync(
            allocAStatus: AllocationStatusConstants.Released,
            unitPhysicalStatus: StorageUnitStatusConstants.Occupied,
            seedActiveAgreementB: true);
        await using var _ = factory;

        var resp = await mgrClient.PostAsJsonAsync(
            $"/api/v1/manager/agreements/{agrAId}/liquidate",
            new ManagerLiquidateAgreementRequest { Reason = "Liquidate old defaulted agreement", DeductDeposit = true });

        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
        var body = await resp.Content.ReadFromJsonAsync<ApiResponse<object>>(JsonOpts);
        Assert.Equal(ManagerErrors.LiquidationMissingActiveAllocation.Code, body!.ErrorCode);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var unit = await db.StorageUnits.AsNoTracking().SingleAsync(u => u.Id == unitId);
        var agrA = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrAId);
        Assert.Equal(StorageUnitStatusConstants.Occupied, unit.PhysicalStatus);
        Assert.Equal("defaulted", agrA.Status);
        Assert.Equal(1_000_000m, agrA.DepositBalance);
        Assert.False(await db.MoveOutRequests.AnyAsync(m => m.AgreementId == agrAId));
    }

    [Fact]
    public async Task Liquidate_WhenOnlyHistoricalReleasedAllocationExists_Returns409WithoutSideEffects()
    {
        var (factory, mgrClient, agrAId, unitId) = await SeedAsync(
            allocAStatus: AllocationStatusConstants.Released,
            unitPhysicalStatus: StorageUnitStatusConstants.Available,
            seedActiveAgreementB: false);
        await using var _ = factory;

        var resp = await mgrClient.PostAsJsonAsync(
            $"/api/v1/manager/agreements/{agrAId}/liquidate",
            new ManagerLiquidateAgreementRequest { Reason = "Liquidate with released history only", DeductDeposit = true });

        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
        var body = await resp.Content.ReadFromJsonAsync<ApiResponse<object>>(JsonOpts);
        Assert.Equal(ManagerErrors.LiquidationMissingActiveAllocation.Code, body!.ErrorCode);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var unit = await db.StorageUnits.AsNoTracking().SingleAsync(u => u.Id == unitId);
        var agrA = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrAId);
        Assert.Equal(StorageUnitStatusConstants.Available, unit.PhysicalStatus);
        Assert.Equal("defaulted", agrA.Status);
        Assert.Equal(1_000_000m, agrA.DepositBalance);
    }

    [Fact]
    public async Task Liquidate_WhenNoAllocationExists_Returns409WithoutSideEffects()
    {
        var (factory, mgrClient, agrAId, unitId) = await SeedAsync(
            allocAStatus: null,
            unitPhysicalStatus: StorageUnitStatusConstants.Occupied,
            seedActiveAgreementB: false);
        await using var _ = factory;

        var resp = await mgrClient.PostAsJsonAsync(
            $"/api/v1/manager/agreements/{agrAId}/liquidate",
            new ManagerLiquidateAgreementRequest { Reason = "Liquidate without allocation", DeductDeposit = true });

        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
        var body = await resp.Content.ReadFromJsonAsync<ApiResponse<object>>(JsonOpts);
        Assert.Equal(ManagerErrors.LiquidationMissingActiveAllocation.Code, body!.ErrorCode);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var unit = await db.StorageUnits.AsNoTracking().SingleAsync(u => u.Id == unitId);
        var agrA = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrAId);
        Assert.Equal(StorageUnitStatusConstants.Occupied, unit.PhysicalStatus);
        Assert.Equal("defaulted", agrA.Status);
        Assert.Equal(1_000_000m, agrA.DepositBalance);
        Assert.False(await db.MoveOutRequests.AnyAsync(m => m.AgreementId == agrAId));
    }

    [Fact]
    public async Task Liquidate_WhenUnitAlsoHasAnotherActiveAllocation_Returns409WithoutSideEffects()
    {
        var (factory, mgrClient, agrAId, unitId) = await SeedAsync(
            allocAStatus: AllocationStatusConstants.Active,
            unitPhysicalStatus: StorageUnitStatusConstants.Occupied,
            seedActiveAgreementB: true);
        await using var _ = factory;

        var resp = await mgrClient.PostAsJsonAsync(
            $"/api/v1/manager/agreements/{agrAId}/liquidate",
            new ManagerLiquidateAgreementRequest { Reason = "Liquidate while another active owner exists", DeductDeposit = true });

        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
        var body = await resp.Content.ReadFromJsonAsync<ApiResponse<object>>(JsonOpts);
        Assert.Equal(ManagerErrors.LiquidationUnitOccupiedByOther.Code, body!.ErrorCode);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var unit = await db.StorageUnits.AsNoTracking().SingleAsync(u => u.Id == unitId);
        var agrA = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrAId);
        Assert.Equal(StorageUnitStatusConstants.Occupied, unit.PhysicalStatus);
        Assert.Equal("defaulted", agrA.Status);
        Assert.Equal(1_000_000m, agrA.DepositBalance);
    }
}
