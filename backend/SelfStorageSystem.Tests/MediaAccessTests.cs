using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;
using Xunit;

namespace SelfStorageSystem.Tests;

public class MediaAccessTests : IClassFixture<Phase3Group1WebFactory>
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };
    private readonly Phase3Group1WebFactory _factory;

    public MediaAccessTests(Phase3Group1WebFactory factory)
    {
        _factory = factory;
    }

    private static async Task<string> LoginAsync(HttpClient client, string email)
    {
        var resp = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = "Pass@123"
        });
        resp.EnsureSuccessStatusCode();
        var body = await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts);
        return body!.Data!.AccessToken;
    }

    [Fact]
    public async Task Uploads_RequireAuthentication_AndEnforceContractAndFacilityScope()
    {
        await _factory.SeedBaselineAsync();

        var env = _factory.Services.GetRequiredService<IWebHostEnvironment>();
        var uploadDir = Path.Combine(env.WebRootPath, "uploads", "media", "u10", "test");
        Directory.CreateDirectory(uploadDir);
        var fileName = $"proof-{Guid.NewGuid():N}.png";
        var fullPath = Path.Combine(uploadDir, fileName);
        var unattachedName = $"unattached-{Guid.NewGuid():N}.png";
        var unattachedFullPath = Path.Combine(uploadDir, unattachedName);
        await File.WriteAllBytesAsync(fullPath, [0x89, 0x50, 0x4E, 0x47]);
        await File.WriteAllBytesAsync(unattachedFullPath, [0x89, 0x50, 0x4E, 0x47]);

        var relativeUrl = $"/uploads/media/u10/test/{fileName}";
        var unattachedUrl = $"/uploads/media/u10/test/{unattachedName}";

        try
        {
            using (var scope = _factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
                var now = DateTimeOffset.UtcNow;
                var pwHash = BCrypt.Net.BCrypt.HashPassword("Pass@123");

                db.Users.AddRange(
                    new User { Id = 11, Email = "cust2@test.local", PhoneNumber = "0901000011", PasswordHash = pwHash, Status = UserStatusConstants.Active, CreatedAt = now, UpdatedAt = now },
                    new User { Id = 21, Email = "staff2@test.local", PhoneNumber = "0902000021", PasswordHash = pwHash, Status = UserStatusConstants.Active, CreatedAt = now, UpdatedAt = now });
                db.CustomerProfiles.Add(new CustomerProfile { UserId = 11, FullName = "Other Customer", CreatedAt = now, UpdatedAt = now });
                db.EmployeeProfiles.Add(new EmployeeProfile { UserId = 21, EmployeeCode = "STF-02", FullName = "Other Staff", EmploymentStatus = "active", CreatedAt = now, UpdatedAt = now });
                db.UserRoles.AddRange(
                    new UserRole { UserId = 11, RoleId = 1, GrantedAt = now },
                    new UserRole { UserId = 21, RoleId = 2, GrantedAt = now });
                db.StaffFacilityAssignments.Add(new StaffFacilityAssignment
                {
                    Id = 99,
                    EmployeeId = 21,
                    FacilityId = 2,
                    AssignmentRole = StaffAssignmentRoles.FacilityStaff,
                    StartsAt = now.AddDays(-1)
                });

                db.RentalAgreements.Add(new RentalAgreement
                {
                    Id = 500,
                    AgreementNo = "AGR-TEST-500",
                    ReservationId = 1,
                    CustomerId = 10,
                    FacilityId = 1,
                    PolicyVersionId = 1,
                    StartDate = DateOnly.FromDateTime(now.UtcDateTime),
                    EndDate = DateOnly.FromDateTime(now.UtcDateTime.AddMonths(1)),
                    MonthlyRateSnapshot = 1000m,
                    DepositSnapshot = 1000m,
                    DepositBalance = 1000m,
                    Status = "active",
                    CreatedAt = now,
                    UpdatedAt = now
                });
                db.StoredItems.Add(new StoredItem
                {
                    Id = 500,
                    AgreementId = 500,
                    ItemName = "Box 1",
                    PhotoUrl = $"http://localhost{relativeUrl}"
                });
                await db.SaveChangesAsync();
            }

            using var anonClient = _factory.CreateClient();
            using var anonRes = await anonClient.GetAsync(relativeUrl);
            Assert.Equal(HttpStatusCode.Unauthorized, anonRes.StatusCode);

            var cust1Token = await LoginAsync(anonClient, "cust1@test.local");
            var cust2Token = await LoginAsync(anonClient, "cust2@test.local");
            var staff1Token = await LoginAsync(anonClient, "staff1@test.local");
            var staff2Token = await LoginAsync(anonClient, "staff2@test.local");

            using var otherCustClient = _factory.CreateClient();
            otherCustClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", cust2Token);
            using var otherCustRes = await otherCustClient.GetAsync(relativeUrl);
            Assert.Equal(HttpStatusCode.Forbidden, otherCustRes.StatusCode);

            // Unattached file owned by u10 must be 403 for other customer (fail-closed) and 403 even if file does not exist
            using var otherUnattachedRes = await otherCustClient.GetAsync(unattachedUrl);
            Assert.Equal(HttpStatusCode.Forbidden, otherUnattachedRes.StatusCode);
            using var missingProbeRes = await otherCustClient.GetAsync("/uploads/media/u10/test/does-not-exist.png");
            Assert.Equal(HttpStatusCode.Forbidden, missingProbeRes.StatusCode);

            using var otherStaffClient = _factory.CreateClient();
            otherStaffClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", staff2Token);
            using var otherStaffRes = await otherStaffClient.GetAsync(relativeUrl);
            Assert.Equal(HttpStatusCode.Forbidden, otherStaffRes.StatusCode);

            using var ownerClient = _factory.CreateClient();
            ownerClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", cust1Token);
            using var ownerRes = await ownerClient.GetAsync(relativeUrl);
            Assert.Equal(HttpStatusCode.OK, ownerRes.StatusCode);
            using var ownerUnattachedRes = await ownerClient.GetAsync(unattachedUrl);
            Assert.Equal(HttpStatusCode.OK, ownerUnattachedRes.StatusCode);

            using var facStaffClient = _factory.CreateClient();
            facStaffClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", staff1Token);
            using var facStaffRes = await facStaffClient.GetAsync(relativeUrl);
            Assert.Equal(HttpStatusCode.OK, facStaffRes.StatusCode);

            using var traversalRes = await ownerClient.GetAsync("/uploads/..%2f..%2fappsettings.json");
            Assert.NotEqual(HttpStatusCode.OK, traversalRes.StatusCode);
        }
        finally
        {
            if (File.Exists(fullPath))
                File.Delete(fullPath);
            if (File.Exists(unattachedFullPath))
                File.Delete(unattachedFullPath);
        }
    }

    [Fact]
    public async Task Uploads_CatalogUnitImage_IsPublic_OtherFilesStillRequireLogin()
    {
        // Own factory: SeedBaselineAsync is not idempotent, so the shared class fixture cannot seed twice.
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var env = factory.Services.GetRequiredService<IWebHostEnvironment>();
        var uploadDir = Path.Combine(env.WebRootPath, "uploads", "media", "u20", "test");
        Directory.CreateDirectory(uploadDir);
        var unitImageName = $"unit-{Guid.NewGuid():N}.png";
        var privateName = $"private-{Guid.NewGuid():N}.png";
        var unitImagePath = Path.Combine(uploadDir, unitImageName);
        var privatePath = Path.Combine(uploadDir, privateName);
        await File.WriteAllBytesAsync(unitImagePath, [0x89, 0x50, 0x4E, 0x47]);
        await File.WriteAllBytesAsync(privatePath, [0x89, 0x50, 0x4E, 0x47]);

        var unitImageUrl = $"/uploads/media/u20/test/{unitImageName}";
        var privateUrl = $"/uploads/media/u20/test/{privateName}";

        try
        {
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
                var unit = await db.StorageUnits.FindAsync(101L);
                unit!.ImageUrl = $"http://localhost{unitImageUrl}";
                await db.SaveChangesAsync();
            }

            using var anonClient = factory.CreateClient();
            using var anonUnitRes = await anonClient.GetAsync(unitImageUrl);
            Assert.Equal(HttpStatusCode.OK, anonUnitRes.StatusCode);

            using var anonPrivateRes = await anonClient.GetAsync(privateUrl);
            Assert.Equal(HttpStatusCode.Unauthorized, anonPrivateRes.StatusCode);

            var custToken = await LoginAsync(anonClient, "cust1@test.local");
            using var custClient = factory.CreateClient();
            custClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", custToken);
            using var custUnitRes = await custClient.GetAsync(unitImageUrl);
            Assert.Equal(HttpStatusCode.OK, custUnitRes.StatusCode);

            // An unattached file of another user stays private for a logged-in customer.
            using var custPrivateRes = await custClient.GetAsync(privateUrl);
            Assert.Equal(HttpStatusCode.Forbidden, custPrivateRes.StatusCode);
        }
        finally
        {
            if (File.Exists(unitImagePath))
                File.Delete(unitImagePath);
            if (File.Exists(privatePath))
                File.Delete(privatePath);
        }
    }

    [Fact]
    public async Task RefundProof_AllowsFacilityManagerAndRefundCustomer_DeniesOtherCustomerAndOtherFacilityStaff()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var env = factory.Services.GetRequiredService<IWebHostEnvironment>();
        var uploadDir = Path.Combine(env.WebRootPath, "uploads", "media", "u30", "test");
        Directory.CreateDirectory(uploadDir);
        var fileName = $"refund-proof-{Guid.NewGuid():N}.png";
        var fullPath = Path.Combine(uploadDir, fileName);
        await File.WriteAllBytesAsync(fullPath, [0x89, 0x50, 0x4E, 0x47]);

        var relativeUrl = $"/uploads/media/u30/test/{fileName}";

        try
        {
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
                var now = DateTimeOffset.UtcNow;
                var pwHash = BCrypt.Net.BCrypt.HashPassword("Pass@123");

                db.Users.AddRange(
                    new User { Id = 11, Email = "cust2@test.local", PhoneNumber = "0901000011", PasswordHash = pwHash, Status = UserStatusConstants.Active, CreatedAt = now, UpdatedAt = now },
                    new User { Id = 21, Email = "staff2@test.local", PhoneNumber = "0902000021", PasswordHash = pwHash, Status = UserStatusConstants.Active, CreatedAt = now, UpdatedAt = now });
                db.CustomerProfiles.Add(new CustomerProfile { UserId = 11, FullName = "Other Customer", CreatedAt = now, UpdatedAt = now });
                db.EmployeeProfiles.Add(new EmployeeProfile { UserId = 21, EmployeeCode = "STF-02", FullName = "Other Staff", EmploymentStatus = "active", CreatedAt = now, UpdatedAt = now });
                db.UserRoles.AddRange(
                    new UserRole { UserId = 11, RoleId = 1, GrantedAt = now },
                    new UserRole { UserId = 21, RoleId = 2, GrantedAt = now });
                db.StaffFacilityAssignments.Add(new StaffFacilityAssignment
                {
                    Id = 99,
                    EmployeeId = 21,
                    FacilityId = 2,
                    AssignmentRole = StaffAssignmentRoles.FacilityStaff,
                    StartsAt = now.AddDays(-1)
                });

                db.RentalAgreements.Add(new RentalAgreement
                {
                    Id = 600,
                    AgreementNo = "AGR-TEST-600",
                    ReservationId = 1,
                    CustomerId = 10,
                    FacilityId = 1,
                    PolicyVersionId = 1,
                    StartDate = DateOnly.FromDateTime(now.UtcDateTime),
                    EndDate = DateOnly.FromDateTime(now.UtcDateTime.AddMonths(1)),
                    MonthlyRateSnapshot = 1000m,
                    DepositSnapshot = 1000m,
                    DepositBalance = 1000m,
                    Status = "active",
                    CreatedAt = now,
                    UpdatedAt = now
                });

                db.Invoices.Add(new Invoice
                {
                    Id = 600,
                    InvoiceNo = "INV-TEST-600",
                    CustomerId = 10,
                    AgreementId = 600,
                    Currency = "VND",
                    SubtotalAmount = 1000m,
                    TaxAmount = 0m,
                    DiscountAmount = 0m,
                    TotalAmount = 1000m,
                    PaidAmount = 1000m,
                    Status = "paid",
                    IssueDate = DateOnly.FromDateTime(now.UtcDateTime),
                    DueDate = DateOnly.FromDateTime(now.UtcDateTime.AddDays(1)),
                    CreatedAt = now,
                    UpdatedAt = now
                });

                db.Payments.Add(new Payment
                {
                    Id = 600,
                    CustomerId = 10,
                    TargetInvoiceId = 600,
                    Amount = 1000m,
                    Currency = "VND",
                    Method = "bank_transfer",
                    Provider = "sepay",
                    IdempotencyKey = "PAY-TEST-600",
                    Status = "succeeded",
                    PaidAt = now,
                    Metadata = "{}",
                    CreatedAt = now,
                    UpdatedAt = now
                });

                db.Refunds.Add(new Refund
                {
                    Id = 600,
                    PaymentId = 600,
                    AgreementId = 600,
                    Amount = 1000m,
                    Currency = "VND",
                    Reason = "Customer move-out refund",
                    Provider = "bank_transfer",
                    ProviderRefundId = "TX-600",
                    ProofImageUrl = $"http://localhost{relativeUrl}",
                    IdempotencyKey = "REF-TEST-600",
                    Status = RefundStatusConstants.Completed,
                    RequestedBy = 10,
                    RefundedAt = now,
                    CreatedAt = now,
                    UpdatedAt = now
                });

                db.RefundApprovals.Add(new RefundApproval
                {
                    RefundId = 600,
                    Decision = "completed",
                    DecidedBy = 30,
                    Reason = "{}",
                    DecidedAt = now
                });

                await db.SaveChangesAsync();
            }

            using var anonClient = factory.CreateClient();
            var mgr1Token = await LoginAsync(anonClient, "mgr1@test.local");
            var cust1Token = await LoginAsync(anonClient, "cust1@test.local");
            var cust2Token = await LoginAsync(anonClient, "cust2@test.local");
            var staff2Token = await LoginAsync(anonClient, "staff2@test.local");

            using var mgrClient = factory.CreateClient();
            mgrClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", mgr1Token);
            using var mgrRes = await mgrClient.GetAsync(relativeUrl);
            Assert.Equal(HttpStatusCode.OK, mgrRes.StatusCode);

            using var custClient = factory.CreateClient();
            custClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", cust1Token);
            using var custRes = await custClient.GetAsync(relativeUrl);
            Assert.Equal(HttpStatusCode.OK, custRes.StatusCode);

            using var otherCustClient = factory.CreateClient();
            otherCustClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", cust2Token);
            using var otherCustRes = await otherCustClient.GetAsync(relativeUrl);
            Assert.Equal(HttpStatusCode.Forbidden, otherCustRes.StatusCode);

            using var otherStaffClient = factory.CreateClient();
            otherStaffClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", staff2Token);
            using var otherStaffRes = await otherStaffClient.GetAsync(relativeUrl);
            Assert.Equal(HttpStatusCode.Forbidden, otherStaffRes.StatusCode);
        }
        finally
        {
            if (File.Exists(fullPath))
                File.Delete(fullPath);
        }
    }
}
