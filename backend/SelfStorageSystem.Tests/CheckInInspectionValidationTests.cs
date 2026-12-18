using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using SelfStorageSystem.Application.Validators;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Staff;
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
    }
}
