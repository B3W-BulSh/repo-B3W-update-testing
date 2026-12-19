using System.Net;
using System.Reflection;
using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.ApplicationParts;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Moq;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Admin;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Controllers;
using SelfStorageSystem.Domain.Constants;

namespace SelfStorageSystem.Tests;

public class OperationsAuthorizationTests : IClassFixture<OperationsAuthorizationFixture>
{
    private readonly OperationsAuthorizationFixture _fixture;

    public OperationsAuthorizationTests(OperationsAuthorizationFixture fixture) => _fixture = fixture;

    public static IEnumerable<object[]> Routes()
    {
        yield return new object[] { "PUT", "/api/admin/pricing/fees",
            """{"code":"LOST_KEY","feeType":"lost_key_fee","calculationMethod":"flat","amount":100000,"conditions":"{}","validFrom":"2026-01-01"}""",
            nameof(IBusinessOperationsService.UpsertFeeAsync) };
        yield return new object[] { "GET", "/api/admin/pricing/rates?facilityId=1", "", nameof(IBusinessOperationsService.GetRatesAsync) };
        yield return new object[] { "GET", "/api/admin/pricing/price-ranges", "", nameof(IBusinessOperationsService.GetPriceRangesAsync) };
        foreach (var route in ManagerRoutes())
        {
            yield return route;
            yield return new object[] { route[0], ((string)route[1]).Replace("/api/", "/api/v1/"), route[2], route[3] };
        }
    }

    private static IEnumerable<object[]> ManagerRoutes()
    {
        yield return new object[] { "PUT", "/api/manager/pricing/fees",
            """{"code":"LOST_KEY","feeType":"lost_key_fee","calculationMethod":"flat","amount":100000,"conditions":"{}","validFrom":"2026-01-01"}""",
            nameof(IBusinessOperationsService.UpsertFeeAsync) };
        yield return new object[] { "GET", "/api/manager/pricing/price-ranges", "", nameof(IBusinessOperationsService.GetPriceRangesAsync) };
        yield return new object[] { "POST", "/api/manager/pricing/price-ranges",
            """{"unitTypeId":1,"minMonthlyRate":100,"maxMonthlyRate":1000000,"validFrom":"2026-01-01"}""",
            nameof(IBusinessOperationsService.CreatePriceRangeAsync) };
        yield return new object[] { "POST", "/api/manager/pricing/price-ranges/7/close", "{}", nameof(IBusinessOperationsService.ClosePriceRangeAsync) };
        foreach (var prefix in new[] { "/api/manager", "/api/manager/facilities/1" })
        {
            yield return new object[] { "POST", prefix + "/pricing/rates/bulk-sync",
                """{"facilityId":1,"validFrom":"2026-01-01","rates":[{"unitTypeId":1,"monthlyRate":1000000}]}""",
                nameof(IBusinessOperationsService.BulkUpsertRatesAsync) };
        }
        yield return new object[] { "PUT", "/api/manager/pricing/rates",
            """{"facilityId":1,"unitTypeId":1,"monthlyRate":1000000,"validFrom":"2026-01-01"}""",
            nameof(IBusinessOperationsService.UpsertRateAsync) };
        yield return new object[] { "GET", "/api/manager/facilities/1/pricing/rates", "", nameof(IBusinessOperationsService.GetRatesAsync) };
        yield return new object[] { "PUT", "/api/manager/facilities/1/pricing/rates",
            """{"facilityId":1,"unitTypeId":1,"monthlyRate":1000000,"validFrom":"2026-01-01"}""",
            nameof(IBusinessOperationsService.UpsertRateAsync) };
        yield return new object[] { "GET", "/api/manager/pricing/fees", "", nameof(IBusinessOperationsService.GetFeesAsync) };
        yield return new object[] { "GET", "/api/manager/promotions", "", nameof(IBusinessOperationsService.GetPromotionsAsync) };
        yield return new object[] { "POST", "/api/manager/promotions",
            """{"code":"SALE","name":"Sale","discountType":"fixed","discountValue":100000,"validFrom":"2026-01-01T00:00:00Z","validTo":"2026-12-31T00:00:00Z"}""",
            nameof(IBusinessOperationsService.CreatePromotionAsync) };
        yield return new object[] { "PUT", "/api/manager/promotions/7/status", """{"isActive":false}""",
            nameof(IBusinessOperationsService.UpdatePromotionStatusAsync) };
    }

    public static IEnumerable<object[]> AnonymousRoutes() => Routes().Select(route => route.Take(3).ToArray());

    private static bool IsBomOnlyRoute(string method, string path) =>
        (method is "POST" or "PUT" && path.Contains("/pricing/")) ||
        (method is "POST" or "PUT" && path.Contains("/promotions"));

    public static IEnumerable<object[]> ForbiddenRoutes() => Routes().SelectMany(route =>
    {
        var method = (string)route[0];
        var path = (string)route[1];
        var roles = new List<string> { RoleConstants.Customer, RoleConstants.FacilityStaff };
        if (IsBomOnlyRoute(method, path) || path.StartsWith("/api/admin/"))
        {
            roles.Add(RoleConstants.FacilityManager);
        }
        if (IsBomOnlyRoute(method, path) || !path.StartsWith("/api/admin/")) roles.Add(RoleConstants.SystemAdministrator);
        return roles.Select(role => route.Take(3).Concat(new object[] { role }).ToArray());
    });

    public static IEnumerable<object[]> AllowedRoutes() => Routes().SelectMany(route =>
    {
        var method = (string)route[0];
        var path = (string)route[1];
        var roles = IsBomOnlyRoute(method, path)
            ? new[] { RoleConstants.BusinessOperationsManager }
            : new[] { path.StartsWith("/api/admin/") ? RoleConstants.SystemAdministrator : RoleConstants.FacilityManager, RoleConstants.BusinessOperationsManager };
        return roles.Select(role => route.Concat(new object[] { role }).ToArray());
    });

    [Theory]
    [MemberData(nameof(AnonymousRoutes))]
    public async Task NoIdentity_IsUnauthorizedWithoutCallingService(
        string method, string path, string body)
    {
        var callsBefore = _fixture.Service.Invocations.Count;
        using var response = await SendAsync(method, path, body, null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(callsBefore, _fixture.Service.Invocations.Count);
    }

    [Theory]
    [InlineData("POST", "/api/admin/policies", "{}", RoleConstants.SystemAdministrator)]
    [InlineData("PUT", "/api/admin/policies/999999/activate", "{}", RoleConstants.SystemAdministrator)]
    [MemberData(nameof(ForbiddenRoutes))]
    public async Task OtherRoles_AreForbiddenWithoutCallingService(
        string method, string path, string body, string role)
    {
        var callsBefore = _fixture.Service.Invocations.Count;
        using var response = await SendAsync(method, path, body, role);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(callsBefore, _fixture.Service.Invocations.Count);
    }

    [Theory]
    [MemberData(nameof(AllowedRoutes))]
    public async Task AuthorizedRoles_CanReachAllowedRoutes(
        string method, string path, string body, string serviceMethod, string role)
    {
        var callsBefore = _fixture.Service.Invocations.Count;
        using var response = await SendAsync(method, path, body, role);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var invocation = Assert.Single(_fixture.Service.Invocations.Skip(callsBefore));
        Assert.Equal(serviceMethod, invocation.Method.Name);
        if (method != "GET")
            Assert.Contains(OperationsAuthorizationFixture.UserId, invocation.Arguments);
    }

    [Theory]
    [InlineData("GET", "facilities/1/reservations")]
    [InlineData("GET", "facilities/1/staff")]
    [InlineData("GET", "facilities/1/refund-approvals")]
    [InlineData("GET", "facilities/1/charge-proposals")]
    [InlineData("GET", "facilities/1/map-layout")]
    [InlineData("GET", "tickets/1/messages")]
    [InlineData("POST", "facilities/1/staff-tasks/2/cancel")]
    [InlineData("PUT", "refund-approvals/1/decide")]
    public async Task BusinessAndAdminRolesCannotRunFacilityOperations(string method, string route)
    {
        foreach (var prefix in new[] { "/api/manager/", "/api/v1/manager/" })
        foreach (var role in new[] { RoleConstants.BusinessOperationsManager, RoleConstants.SystemAdministrator })
        {
            using var response = await SendAsync(method, prefix + route, "{}", role);
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }
    }

    [Theory]
    [InlineData(RoleConstants.BusinessOperationsManager)]
    [InlineData(RoleConstants.SystemAdministrator)]
    public async Task ExtraRoleDoesNotBypassManagerFacilityScope(string extraRole)
    {
        _fixture.ManagerService.Setup(m => m.GetFacilityStaffAsync(1, OperationsAuthorizationFixture.UserId,
            false, It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<ManagerFacilityStaffDto>());
        using var response = await SendAsync("GET", "/api/manager/facilities/1/staff", "",
            $"{RoleConstants.FacilityManager},{extraRole}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task ManagerCannotListRatesWithoutFacility()
    {
        using var response = await SendAsync("GET", "/api/manager/pricing/rates", "", RoleConstants.FacilityManager);
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Theory]
    [InlineData(false, 1, false)]
    [InlineData(true, 2, false)]
    [InlineData(true, 1, true)]
    public async Task BomDashboardOnlyIncludesTasksForAssignedManagers(bool manager, long assignedId, bool showTasks)
    {
        var roles = RoleConstants.BusinessOperationsManager;
        if (manager)
        {
            roles += "," + RoleConstants.FacilityManager;
            _fixture.ManagerService.Setup(m => m.GetMyFacilitiesAsync(OperationsAuthorizationFixture.UserId,
                false, It.IsAny<CancellationToken>())).ReturnsAsync(new List<ManagerFacilityScopeDto> { new() { Id = assignedId } });
        }
        _fixture.ManagerService.Setup(m => m.GetFacilityDashboardAsync(1, OperationsAuthorizationFixture.UserId,
            true, It.IsAny<CancellationToken>())).ReturnsAsync(new ManagerFacilityDashboardDto
            {
                TotalUnits = 123,
                DailySchedule = new ManagerDailyScheduleDto
                {
                    WorkItems = [new ManagerWorkItemDto("task", 1, "maintenance", "private-task",
                        DateTimeOffset.UtcNow, "pending", null)]
                }
            });
        using var response = await SendAsync("GET", "/api/v1/manager/facilities/1/dashboard", "", roles);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var body = System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var data = body.RootElement.GetProperty("data");
        Assert.Equal(123, data.GetProperty("totalUnits").GetInt32());
        Assert.Equal(showTasks ? 1 : 0, data.GetProperty("dailySchedule").GetProperty("workItems").GetArrayLength());
    }

    [Theory]
    [InlineData("POST", "facilities/1/units")]
    [InlineData("DELETE", "units/1")]
    [InlineData("PUT", "facilities/1/map-layout")]
    public async Task ManagerInventoryWriteRoutesAreRemoved(string method, string route)
    {
        foreach (var prefix in new[] { "/api/manager/", "/api/v1/manager/" })
        {
            using var response = await SendAsync(method, prefix + route, "{}", RoleConstants.FacilityManager);
            Assert.Equal(HttpStatusCode.MethodNotAllowed, response.StatusCode);
        }
    }

    [Theory]
    [InlineData("POST", "units/7/archive", false)]
    [InlineData("PUT", "draft", false)]
    [InlineData("POST", "publish", true)]
    public async Task OnlyBomCanWriteWarehousePlans(string method, string action, bool publish)
    {
        var path = $"/api/v1/warehouse-plans/1/{action}";
        const string body = """{"revision":"r","zones":[[1,null,null,null,null,null,null,null,null,null,null,null]]}""";
        using var anonymous = await SendAsync(method, path, body, null);
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        foreach (var role in new[] { RoleConstants.FacilityManager, RoleConstants.SystemAdministrator,
                     RoleConstants.FacilityStaff, RoleConstants.Customer })
        {
            using var denied = await SendAsync(method, path, body, role);
            Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        }

        _fixture.Plans.Setup(p => p.ArchiveAsync(1, 7, "r", OperationsAuthorizationFixture.UserId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new WarehousePlan("next", [], null, [], new DateOnly(2026, 1, 1), null));
        _fixture.Plans.Setup(p => p.SaveAsync(1, It.IsAny<WarehouseEdit>(), OperationsAuthorizationFixture.UserId,
                publish, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new WarehousePlan("next", [], null, [], new DateOnly(2026, 1, 1), null));
        using var allowed = await SendAsync(method, path, body, RoleConstants.BusinessOperationsManager);
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
    }

    private async Task<HttpResponseMessage> SendAsync(
        string method, string path, string body, string? role)
    {
        using var request = new HttpRequestMessage(new HttpMethod(method), path)
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json")
        };
        if (role != null)
            request.Headers.Add(OperationsAuthorizationFixture.RoleHeader, role);
        return await _fixture.Client.SendAsync(request);
    }

    [Fact]
    public async Task BusinessOperationsManager_CanAccessOverviewAndFacilities_ButForbiddenFromAdminUsersAndAudit()
    {
        _fixture.AdminService
            .Setup(s => s.GetDashboardOverviewAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AdminDashboardOverviewDto());
        _fixture.AdminService
            .Setup(s => s.GetFacilitiesAsync(It.IsAny<AdminFacilityQueryParameters>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<AdminFacilitySummaryDto>());

        using var overviewResp = await SendAsync("GET", "/api/admin/dashboard/overview", "", RoleConstants.BusinessOperationsManager);
        Assert.Equal(HttpStatusCode.OK, overviewResp.StatusCode);

        using var facilitiesResp = await SendAsync("GET", "/api/admin/facilities", "", RoleConstants.BusinessOperationsManager);
        Assert.Equal(HttpStatusCode.OK, facilitiesResp.StatusCode);

        using var usersResp = await SendAsync("GET", "/api/admin/users", "", RoleConstants.BusinessOperationsManager);
        Assert.Equal(HttpStatusCode.Forbidden, usersResp.StatusCode);

        using var auditResp = await SendAsync("GET", "/api/admin/audit-logs", "", RoleConstants.BusinessOperationsManager);
        Assert.Equal(HttpStatusCode.Forbidden, auditResp.StatusCode);

        using var loginsResp = await SendAsync("GET", "/api/admin/login-histories", "", RoleConstants.BusinessOperationsManager);
        Assert.Equal(HttpStatusCode.Forbidden, loginsResp.StatusCode);
    }
}

public sealed class OperationsAuthorizationFixture : IDisposable
{
    public const long UserId = 1001;
    public const string RoleHeader = "X-Test-Role";
    private readonly TestServer _server;
    public Mock<IBusinessOperationsService> Service { get; } = new(MockBehavior.Strict);
    public Mock<IFacilityManagerService> ManagerService { get; } = new(MockBehavior.Strict);
    public Mock<IAdminManagementService> AdminService { get; } = new(MockBehavior.Strict);
    public Mock<IWarehousePlanService> Plans { get; } = new(MockBehavior.Strict);
    public HttpClient Client { get; }

    public OperationsAuthorizationFixture()
    {
        Service.Setup(s => s.GetPriceRangesAsync(null, null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<OperationsPriceRangeDto>());
        Service.Setup(s => s.CreatePriceRangeAsync(It.IsAny<OperationsCreatePriceRangeRequest>(), UserId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new OperationsPriceRangeDto());
        Service.Setup(s => s.ClosePriceRangeAsync(7, It.IsAny<OperationsClosePriceRangeRequest>(), UserId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new OperationsPriceRangeDto());
        Service.Setup(s => s.BulkUpsertRatesAsync(It.IsAny<BulkUpsertRatesRequest>(), UserId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<OperationsRateDto>());
        Service.Setup(s => s.GetRatesAsync(It.IsAny<OperationsRateQueryParameters>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<OperationsRateDto>());
        Service.Setup(s => s.UpsertRateAsync(It.IsAny<OperationsUpsertRateRequest>(), UserId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new OperationsRateDto());
        Service.Setup(s => s.GetFeesAsync(It.IsAny<OperationsFeeQueryParameters>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<OperationsFeeDto>());
        Service.Setup(s => s.UpsertFeeAsync(It.IsAny<OperationsUpsertFeeRequest>(), UserId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new OperationsFeeDto());
        Service.Setup(s => s.GetPromotionsAsync(It.IsAny<OperationsPromotionQueryParameters>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<OperationsPromotionDto>());
        Service.Setup(s => s.CreatePromotionAsync(It.IsAny<OperationsCreatePromotionRequest>(), UserId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new OperationsPromotionDto());
        Service.Setup(s => s.UpdatePromotionStatusAsync(7, It.IsAny<OperationsUpdatePromotionStatusRequest>(), UserId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new OperationsPromotionDto());

        ManagerService.Setup(m => m.ValidateFacilityAccessAsync(It.IsAny<long>(), UserId, It.IsAny<bool>(), It.IsAny<CancellationToken>()))
            .Returns(Task.CompletedTask);

        // Exercise MVC routing and authorization middleware without connecting to a database.
        _server = new TestServer(new WebHostBuilder()
            .ConfigureServices(services =>
            {
                services.AddLogging();
                services.AddSingleton(Plans.Object);
                services.AddSingleton(Service.Object);
                services.AddSingleton(ManagerService.Object);
                services.AddSingleton(AdminService.Object);
                services.AddAuthentication("Test")
                    .AddScheme<AuthenticationSchemeOptions, RoleAuthenticationHandler>("Test", _ => { });
                services.AddAuthorization();
                services.AddControllers().ConfigureApplicationPartManager(parts =>
                {
                    parts.ApplicationParts.Clear();
                    parts.ApplicationParts.Add(new ControllerPart(typeof(WarehousePlansController)));
                    parts.ApplicationParts.Add(new ControllerPart(typeof(ManagerController)));
                    parts.ApplicationParts.Add(new ControllerPart(typeof(AdminController)));
                });
            })
            .Configure(app =>
            {
                app.UseRouting();
                app.UseAuthentication();
                app.UseAuthorization();
                app.UseEndpoints(endpoints => endpoints.MapControllers());
            }));
        Client = _server.CreateClient();
    }

    public void Dispose()
    {
        Client.Dispose();
        _server.Dispose();
    }

    private sealed class ControllerPart : ApplicationPart, IApplicationPartTypeProvider
    {
        private readonly Type _controllerType;
        public ControllerPart(Type controllerType) => _controllerType = controllerType;
        public override string Name => _controllerType.Name;
        public IEnumerable<TypeInfo> Types => new[] { _controllerType.GetTypeInfo() };
    }

    public sealed class RoleAuthenticationHandler : AuthenticationHandler<AuthenticationSchemeOptions>
    {
        public RoleAuthenticationHandler(
            IOptionsMonitor<AuthenticationSchemeOptions> options,
            ILoggerFactory logger,
            UrlEncoder encoder) : base(options, logger, encoder) { }

        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue(RoleHeader, out var role))
                return Task.FromResult(AuthenticateResult.NoResult());

            var identity = new ClaimsIdentity(new[]
            {
                new Claim(ClaimTypes.NameIdentifier, UserId.ToString())
            }.Concat(role.ToString().Split(',').Select(value => new Claim(ClaimTypes.Role, value))), Scheme.Name);
            return Task.FromResult(AuthenticateResult.Success(
                new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
        }
    }
}
