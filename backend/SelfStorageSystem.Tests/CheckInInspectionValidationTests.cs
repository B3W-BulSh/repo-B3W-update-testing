using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Application.Validators;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Media;
using SelfStorageSystem.Contracts.Staff;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #308 (BR-OPS-02, FR-2-07): Check-in handover inspection requires at least one item and at least one photo.
public class CheckInInspectionValidationTests
{
    private readonly ConfirmCheckInRequestValidator _validator = new();

    private static ConfirmCheckInRequest BuildValidRequest() => new()
    {
        ReservationId = 1,
        IdentityVerification = new IdentityVerificationInput
        {
            Method = "government_id",
            DocumentNumber = "079200012345",
            FullNameMatched = true
        },
        Inspection = new CheckInInspectionInput
        {
            OverallCondition = "good",
            Summary = "Unit inspected with customer",
            Items =
            [
                new CheckInInspectionItemInput
                {
                    ItemName = "Door and lock",
                    Condition = "good",
                    PhotoUrl = "/uploads/media/checkin-door.jpg"
                }
            ]
        }
    };

    [Fact]
    public void Validator_RejectsEmptyInspectionItems()
    {
        var req = BuildValidRequest();
        req.Inspection.Items = [];

        var result = _validator.Validate(req);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.ErrorMessage.Contains("At least one inspection item", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Validator_RejectsInspectionItemsWithoutAnyPhoto()
    {
        var req = BuildValidRequest();
        req.Inspection.Items =
        [
            new CheckInInspectionItemInput { ItemName = "Door and lock", Condition = "good", PhotoUrl = null },
            new CheckInInspectionItemInput { ItemName = "Lighting", Condition = "good", PhotoUrl = "   " }
        ];

        var result = _validator.Validate(req);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.ErrorMessage.Contains("At least one inspection photo", StringComparison.OrdinalIgnoreCase));
    }

    [Theory]
    [InlineData("x")]
    [InlineData("https://example.com/photo.jpg")]
    [InlineData("/uploads/")]
    [InlineData("/uploads/../secret.jpg")]
    [InlineData("http://localhost:51493/uploads/")]
    [InlineData("http://localhost:51493/uploads/../secret.jpg")]
    [InlineData("ftp://localhost/uploads/media/a.jpg")]
    public void Validator_RejectsNonUploadPhotoUrl(string invalidUrl)
    {
        var req = BuildValidRequest();
        req.Inspection.Items =
        [
            new CheckInInspectionItemInput { ItemName = "Door and lock", Condition = "good", PhotoUrl = invalidUrl }
        ];

        var result = _validator.Validate(req);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.ErrorMessage.Contains("/uploads/", StringComparison.OrdinalIgnoreCase));
    }

    [Theory]
    [InlineData("/uploads/media/u3/20261219/a.png")]
    [InlineData("http://localhost:51493/uploads/media/u3/20261219/a.png")]
    [InlineData("https://gobox.example/uploads/media/u3/20261219/a.png")]
    public void Validator_AcceptsRelativeAndAbsoluteUploadPhotoUrl(string validUrl)
    {
        var req = BuildValidRequest();
        req.Inspection.Items =
        [
            new CheckInInspectionItemInput { ItemName = "Door and lock", Condition = "good", PhotoUrl = null },
            new CheckInInspectionItemInput { ItemName = "Condition photo #1", Condition = "good", PhotoUrl = validUrl }
        ];

        var result = _validator.Validate(req);

        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validator_AcceptsInspectionWithItemAndAtLeastOnePhoto()
    {
        var req = BuildValidRequest();
        req.Inspection.Items.Add(new CheckInInspectionItemInput
        {
            ItemName = "Cleanliness",
            Condition = "good",
            PhotoUrl = null
        });

        var result = _validator.Validate(req);

        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task ConfirmCheckInEndpoint_Returns422_WhenInspectionHasNoItemsOrNoPhotos()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var jsonOpts = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
        using var client = factory.CreateClient();
        var loginResp = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = "staff1@test.local",
            Password = "Pass@123"
        });
        loginResp.EnsureSuccessStatusCode();
        var token = (await loginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(jsonOpts))!.Data!.AccessToken;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

        // 1. Empty items -> 422
        var emptyItemsReq = BuildValidRequest();
        emptyItemsReq.Inspection.Items = [];
        var emptyResp = await client.PostAsJsonAsync("/api/v1/staff/check-ins/confirm", emptyItemsReq);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, emptyResp.StatusCode);

        // 2. Items present but no photo -> 422
        var noPhotoReq = BuildValidRequest();
        noPhotoReq.Inspection.Items = [new CheckInInspectionItemInput { ItemName = "Door Lock", Condition = "good", PhotoUrl = null }];
        var noPhotoResp = await client.PostAsJsonAsync("/api/v1/staff/check-ins/confirm", noPhotoReq);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, noPhotoResp.StatusCode);

        // 3. Arbitrary non-/uploads/ photoUrl -> 422
        var badPhotoReq = BuildValidRequest();
        badPhotoReq.Inspection.Items = [new CheckInInspectionItemInput { ItemName = "Door Lock", Condition = "good", PhotoUrl = "x" }];
        var badPhotoResp = await client.PostAsJsonAsync("/api/v1/staff/check-ins/confirm", badPhotoReq);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, badPhotoResp.StatusCode);
    }

    [Fact]
    public async Task UploadMultipleThenConfirmCheckIn_WithReturnedAbsoluteUrl_Returns200()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
        factory.Desk.Set(today, 10); // within operating hours

        long reservationId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var customerProfile = await db.CustomerProfiles.SingleAsync(c => c.UserId == 10);
            customerProfile.IdentityNumber = "079200012345";

            var now = factory.Desk.GetUtcNow();
            var unit = await db.StorageUnits.SingleAsync(u => u.Id == 101);
            unit.PhysicalStatus = StorageUnitStatusConstants.Reserved;

            var rsv = new Reservation
            {
                ReservationCode = "RSV-UPLOAD-308",
                CustomerId = 10,
                FacilityId = 1,
                UnitTypeId = 1,
                StartDate = today,
                EndDate = today.AddMonths(1),
                QuotedTotal = 2_000_000m,
                Status = ReservationStatusConstants.Confirmed,
                AssignedStaffId = 20,
                CreatedAt = now.AddHours(-1),
                UpdatedAt = now.AddHours(-1)
            };
            db.Reservations.Add(rsv);
            await db.SaveChangesAsync();
            reservationId = rsv.Id;

            db.UnitAllocations.Add(new UnitAllocation
            {
                ReservationId = rsv.Id,
                StorageUnitId = unit.Id,
                AllocationKind = AllocationKindConstants.ReservationHold,
                AllocationStartDate = today,
                AllocationEndDate = today.AddMonths(1),
                Status = AllocationStatusConstants.Active,
                CreatedAt = now.AddHours(-1)
            });
            await db.SaveChangesAsync();
        }

        var jsonOpts = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
        using var client = factory.CreateClient();
        var loginResp = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = "staff1@test.local",
            Password = "Pass@123"
        });
        loginResp.EnsureSuccessStatusCode();
        var token = (await loginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(jsonOpts))!.Data!.AccessToken;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

        // Minimal valid 1x1 PNG bytes
        byte[] pngBytes = Convert.FromBase64String(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=");

        string? uploadedRelativePath = null;
        try
        {
            using var form = new MultipartFormDataContent();
            var fileContent = new ByteArrayContent(pngBytes);
            fileContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            form.Add(fileContent, "files", "handover.png");

            var uploadResp = await client.PostAsync("/api/v1/media/upload-multiple", form);
            uploadResp.EnsureSuccessStatusCode();
            var uploaded = (await uploadResp.Content.ReadFromJsonAsync<ApiResponse<List<UploadMediaResponse>>>(jsonOpts))!.Data!;
            var media = Assert.Single(uploaded);

            Assert.StartsWith("http://", media.Url, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("/uploads/", media.Url, StringComparison.OrdinalIgnoreCase);
            uploadedRelativePath = new Uri(media.Url).AbsolutePath.TrimStart('/');

            // Submit check-in confirm using the EXACT absolute URL returned by /api/v1/media/upload-multiple
            var confirmReq = new ConfirmCheckInRequest
            {
                ReservationId = reservationId,
                IdentityVerification = new IdentityVerificationInput
                {
                    Method = "government_id",
                    DocumentNumber = "079200012345",
                    FullNameMatched = true
                },
                Inspection = new CheckInInspectionInput
                {
                    OverallCondition = "good",
                    Summary = "Handover verified with uploaded photo",
                    Items =
                    [
                        new CheckInInspectionItemInput { ItemName = "Cửa và khóa điện tử", Condition = "good", PhotoUrl = null },
                        new CheckInInspectionItemInput { ItemName = "Ảnh hiện trạng #1", Condition = "good", PhotoUrl = media.Url }
                    ]
                }
            };

            var confirmResp = await client.PostAsJsonAsync("/api/v1/staff/check-ins/confirm", confirmReq);
            Assert.Equal(HttpStatusCode.OK, confirmResp.StatusCode);
            var confirmData = (await confirmResp.Content.ReadFromJsonAsync<ApiResponse<ConfirmCheckInResponse>>(jsonOpts))!.Data!;
            Assert.Equal(RentalAgreementStatusConstants.Active, confirmData.AgreementStatus);
        }
        finally
        {
            if (!string.IsNullOrEmpty(uploadedRelativePath))
            {
                var env = factory.Services.GetRequiredService<IWebHostEnvironment>();
                var diskPath = Path.Combine(env.WebRootPath, uploadedRelativePath.Replace('/', Path.DirectorySeparatorChar));
                if (File.Exists(diskPath)) File.Delete(diskPath);
            }
        }
    }

    [Fact]
    public async Task GetAssignedInspectionsAsync_ReturnsDeduplicatedCheckInAndStoredItemPhotosScopedByAgreement()
    {
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase($"MoveOutRefPhotos_{Guid.NewGuid():N}")
            .Options;
        await using var db = new SelfStorageDbContext(options);

        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.Date);

        db.Facilities.Add(new Facility
        {
            Id = 1, Code = "HCM-TD", Name = "Gobox 1", AddressLine = "123 Main", City = "HCMC",
            Timezone = "Asia/Ho_Chi_Minh", Status = FacilityStatusConstants.Active
        });
        db.UnitTypes.Add(new UnitType
        {
            Id = 1, Code = "STD-S", Name = "Standard S", WidthM = 2, LengthM = 2, HeightM = 2, IsActive = true
        });
        db.StorageUnits.AddRange(
            new StorageUnit { Id = 10, FacilityId = 1, UnitTypeId = 1, UnitCode = "A-01", PhysicalStatus = StorageUnitStatusConstants.Occupied, IsListed = true },
            new StorageUnit { Id = 11, FacilityId = 1, UnitTypeId = 1, UnitCode = "A-02", PhysicalStatus = StorageUnitStatusConstants.Occupied, IsListed = true });

        db.Users.AddRange(
            new User { Id = 1, Email = "cust@example.test", PasswordHash = "h", Status = UserStatusConstants.Active },
            new User { Id = 2, Email = "staff@example.test", PasswordHash = "h", Status = UserStatusConstants.Active });
        db.CustomerProfiles.Add(new CustomerProfile { UserId = 1, FullName = "Customer One" });
        db.EmployeeProfiles.Add(new EmployeeProfile { UserId = 2, EmployeeCode = "EMP-01", FullName = "Staff One", HireDate = today, EmploymentStatus = "active" });
        db.StaffFacilityAssignments.Add(new StaffFacilityAssignment
        {
            Id = 1, EmployeeId = 2, FacilityId = 1, AssignmentRole = "facility_staff", StartsAt = now.AddDays(-1)
        });

        db.Reservations.AddRange(
            new Reservation { Id = 100, ReservationCode = "RSV-100", CustomerId = 1, FacilityId = 1, UnitTypeId = 1, StartDate = today.AddDays(-10), EndDate = today.AddDays(20), QuotedTotal = 200_000m, Status = ReservationStatusConstants.CheckedIn, CreatedAt = now.AddDays(-10), UpdatedAt = now.AddDays(-10) },
            new Reservation { Id = 200, ReservationCode = "RSV-200", CustomerId = 1, FacilityId = 1, UnitTypeId = 1, StartDate = today.AddDays(-10), EndDate = today.AddDays(20), QuotedTotal = 200_000m, Status = ReservationStatusConstants.CheckedIn, CreatedAt = now.AddDays(-10), UpdatedAt = now.AddDays(-10) });

        db.RentalAgreements.AddRange(
            new RentalAgreement { Id = 100, AgreementNo = "AGR-100", ReservationId = 100, CustomerId = 1, FacilityId = 1, PolicyVersionId = 1, StartDate = today.AddDays(-10), EndDate = today.AddDays(20), DepositBalance = 100_000m, DepositSnapshot = 100_000m, Status = RentalAgreementStatusConstants.Active },
            new RentalAgreement { Id = 200, AgreementNo = "AGR-200", ReservationId = 200, CustomerId = 1, FacilityId = 1, PolicyVersionId = 1, StartDate = today.AddDays(-10), EndDate = today.AddDays(20), DepositBalance = 100_000m, DepositSnapshot = 100_000m, Status = RentalAgreementStatusConstants.Active });

        db.MoveOutRequests.Add(new MoveOutRequest
        {
            Id = 50, AgreementId = 100, RequestedBy = 1, RequestedMoveOutDate = today, Status = "inspection_scheduled", CreatedAt = now.AddMinutes(-5)
        });

        // Check-in inspections with duplicate + cross-agreement photos
        db.Inspections.AddRange(
            new Inspection
            {
                Id = 1000, FacilityId = 1, StorageUnitId = 10, AgreementId = 100, InspectedBy = 2,
                InspectionType = "check_in", Status = InspectionStatusConstants.Completed, OverallCondition = "good", CreatedAt = now.AddDays(-10),
                InspectionItems =
                [
                    new InspectionItem { Id = 1, ItemName = "Door", Condition = "good", PhotoUrl = "/uploads/media/ci-100-a.jpg" },
                    new InspectionItem { Id = 2, ItemName = "Floor", Condition = "good", PhotoUrl = "/uploads/media/ci-100-a.jpg" }, // duplicate
                    new InspectionItem { Id = 3, ItemName = "Extra", Condition = "good", PhotoUrl = "/uploads/media/ci-100-b.jpg" }
                ]
            },
            new Inspection
            {
                Id = 2000, FacilityId = 1, StorageUnitId = 11, AgreementId = 200, InspectedBy = 2,
                InspectionType = "check_in", Status = InspectionStatusConstants.Completed, OverallCondition = "good", CreatedAt = now.AddDays(-10),
                InspectionItems =
                [
                    new InspectionItem { Id = 4, ItemName = "Door", Condition = "good", PhotoUrl = "/uploads/media/ci-200-other.jpg" }
                ]
            },
            new Inspection
            {
                Id = 3000, FacilityId = 1, StorageUnitId = 10, AgreementId = 100, InspectedBy = 2,
                InspectionType = InspectionTypeConstants.CheckOut, Status = InspectionStatusConstants.Draft, OverallCondition = "acceptable", CreatedAt = now
            });

        // Stored items with duplicate + cross-agreement photos
        db.StoredItems.AddRange(
            new StoredItem { Id = 1, AgreementId = 100, ItemName = "Sofa", Quantity = 1, RiskClassification = "standard", PhotoUrl = "/uploads/media/item-100-a.jpg" },
            new StoredItem { Id = 2, AgreementId = 100, ItemName = "Lamp", Quantity = 1, RiskClassification = "standard", PhotoUrl = "/uploads/media/item-100-a.jpg" }, // duplicate
            new StoredItem { Id = 3, AgreementId = 200, ItemName = "Other", Quantity = 1, RiskClassification = "standard", PhotoUrl = "/uploads/media/item-200-other.jpg" });

        await db.SaveChangesAsync();

        var service = new FacilityStaffService(db);
        var assigned = await service.GetAssignedInspectionsAsync(employeeUserId: 2, facilityId: 1);

        var dto = Assert.Single(assigned);
        Assert.Equal(100L, dto.AgreementId);
        Assert.Equal(2, dto.CheckInPhotoUrls.Count);
        Assert.Contains("/uploads/media/ci-100-a.jpg", dto.CheckInPhotoUrls);
        Assert.Contains("/uploads/media/ci-100-b.jpg", dto.CheckInPhotoUrls);
        Assert.DoesNotContain("/uploads/media/ci-200-other.jpg", dto.CheckInPhotoUrls);

        Assert.Single(dto.StoredItemPhotoUrls);
        Assert.Contains("/uploads/media/item-100-a.jpg", dto.StoredItemPhotoUrls);
        Assert.DoesNotContain("/uploads/media/item-200-other.jpg", dto.StoredItemPhotoUrls);

        // GET /v1/staff/move-outs (dashboard tab) must expose the exact same deduplicated, agreement-scoped photos.
        var moveOuts = await service.GetMoveOutsAsync(employeeUserId: 2, facilityId: 1);
        var moveOutDto = Assert.Single(moveOuts);
        Assert.Equal(100L, moveOutDto.AgreementId);
        Assert.NotNull(moveOutDto.CheckInPhotoUrls);
        Assert.Equal(2, moveOutDto.CheckInPhotoUrls!.Count);
        Assert.Contains("/uploads/media/ci-100-a.jpg", moveOutDto.CheckInPhotoUrls);
        Assert.Contains("/uploads/media/ci-100-b.jpg", moveOutDto.CheckInPhotoUrls);
        Assert.DoesNotContain("/uploads/media/ci-200-other.jpg", moveOutDto.CheckInPhotoUrls);

        Assert.NotNull(moveOutDto.StoredItemPhotoUrls);
        Assert.Single(moveOutDto.StoredItemPhotoUrls!);
        Assert.Contains("/uploads/media/item-100-a.jpg", moveOutDto.StoredItemPhotoUrls);
        Assert.DoesNotContain("/uploads/media/item-200-other.jpg", moveOutDto.StoredItemPhotoUrls);
    }
}
