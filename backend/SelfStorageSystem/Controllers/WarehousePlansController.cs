using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Constants;

namespace SelfStorageSystem.Controllers;

[ApiController]
[Route("api/v1/warehouse-plans")]
[Authorize(Roles = RoleConstants.BusinessOperationsOrAdmin + "," + RoleConstants.FacilityStaff)]
public class WarehousePlansController(IWarehousePlanService plans) : ControllerBase
{
    private bool Editor => User.IsInRole(RoleConstants.BusinessOperationsManager);
    private bool Central => Editor || User.IsInRole(RoleConstants.SystemAdministrator);
    private long Actor => long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

    [HttpGet]
    public async Task<IActionResult> Facilities(CancellationToken ct)
    {
        if (Actor <= 0) return Unauthorized();
        return Ok(ApiResponse<List<WarehouseFacility>>.Ok(await plans.FacilitiesAsync(Central ? null : Actor, ct)));
    }

    [HttpGet("{id:long}")]
    public async Task<IActionResult> Read(long id, CancellationToken ct)
    {
        if (Actor <= 0) return Unauthorized();
        if (!Central && !(await plans.FacilitiesAsync(Actor, ct)).Any(f => f.Id == id)) return Forbid();
        return Ok(ApiResponse<WarehousePlan>.Ok(await plans.ReadAsync(id, Editor, ct)));
    }

    [Authorize(Roles = RoleConstants.BusinessOperationsManager)]
    [HttpPut("{id:long}/draft")]
    public Task<IActionResult> Draft(long id, WarehouseEdit edit, CancellationToken ct) => Save(id, edit, false, ct);

    [Authorize(Roles = RoleConstants.BusinessOperationsManager)]
    [HttpPost("{id:long}/publish")]
    public Task<IActionResult> Publish(long id, WarehouseEdit edit, CancellationToken ct) => Save(id, edit, true, ct);

    [Authorize(Roles = RoleConstants.BusinessOperationsManager)]
    [HttpPost("{id:long}/units/{unitId:long}/archive")]
    public async Task<IActionResult> Archive(long id, long unitId, WarehouseArchive request, CancellationToken ct)
    {
        if (Actor <= 0) return Unauthorized();
        return Ok(ApiResponse<WarehousePlan>.Ok(await plans.ArchiveAsync(id, unitId, request.Revision, Actor, ct)));
    }

    private async Task<IActionResult> Save(long id, WarehouseEdit edit, bool publish, CancellationToken ct)
    {
        if (Actor <= 0) return Unauthorized();
        return Ok(ApiResponse<WarehousePlan>.Ok(await plans.SaveAsync(id, edit, Actor, publish, ct)));
    }
}
