using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Controllers;

[ApiController]
public sealed class PricingConfigController(SelfStorageDbContext dbContext) : ControllerBase
{
    public sealed record UpdatePricingConfigRequest(decimal PricePerSquareMeter);
    public sealed record UpsertStorageCategoryRequest(string Name, decimal SurchargeAmount, bool IsActive = true);

    [HttpGet("api/v1/pricing-config")]
    [AllowAnonymous]
    public Task<IActionResult> GetPricingConfig(CancellationToken ct)
        => BuildPricingConfigResponseAsync(ct);

    [HttpGet("api/v1/insurance-plans")]
    [AllowAnonymous]
    public async Task<IActionResult> GetInsurancePlans(CancellationToken ct)
    {
        var plans = await SelfStorageSystem.Infrastructure.Services.BookingPolicy.ResolvePlansAsync(
            dbContext,
            SelfStorageSystem.Infrastructure.Services.PolicyVersionHelper.GetBusinessToday(),
            ct);
        return Ok(ApiResponse<object>.Ok(
            plans.Select(p => new { code = p.Code, label = p.Label, monthlyFee = p.MonthlyFee, coverCap = p.Limit }),
            "Insurance plans retrieved successfully."));
    }

    [HttpGet("api/v1/admin/pricing-config")]
    [Authorize(Roles = RoleConstants.OperationsOrManager)]
    public Task<IActionResult> GetAdminPricingConfig(CancellationToken ct)
        => BuildPricingConfigResponseAsync(ct);

    private async Task<IActionResult> BuildPricingConfigResponseAsync(CancellationToken ct)
    {
        var config = await dbContext.PricingConfigs.AsNoTracking().OrderBy(x => x.Id).FirstOrDefaultAsync(ct);
        var pricePerSquareMeter = config?.PricePerSquareMeter ?? 100m;
        var updatedAt = config?.UpdatedAt;

        var categories = await dbContext.StorageCategories.AsNoTracking().OrderBy(x => x.Id).ToListAsync(ct);
        var categoryDtos = categories.Count > 0
            ? categories.Select(c => new
            {
                id = c.Id,
                name = c.Name,
                surchargeAmount = c.SurchargeAmount,
                isActive = c.IsActive
            }).ToList()
            : new[]
            {
                new { id = 0L, name = "Kho hàng khô", surchargeAmount = 0m, isActive = true },
                new { id = 0L, name = "Kho mát điều hòa", surchargeAmount = 500m, isActive = true },
                new { id = 0L, name = "Kho lạnh / Thủy hải sản", surchargeAmount = 1000m, isActive = true },
                new { id = 0L, name = "Kho hóa chất", surchargeAmount = 2000m, isActive = true },
                new { id = 0L, name = "Kho sưởi ấm", surchargeAmount = 800m, isActive = true },
                new { id = 0L, name = "Kho tài liệu / Hồ sơ", surchargeAmount = 300m, isActive = true }
            }.ToList();

        return Ok(ApiResponse<object>.Ok(new
        {
            pricePerSquareMeter,
            updatedAt,
            categories = categoryDtos
        }, "Pricing config retrieved successfully."));
    }

    [HttpPut("api/v1/pricing-config")]
    [HttpPut("api/v1/admin/pricing-config")]
    [Authorize(Roles = RoleConstants.OperationsOrManager)]
    public async Task<IActionResult> UpdatePricingConfig([FromBody] UpdatePricingConfigRequest request, CancellationToken ct)
    {
        if (request.PricePerSquareMeter < 0)
            return BadRequest(ApiResponse.Fail("PricePerSquareMeter must be >= 0."));

        await using var tx = dbContext.Database.IsRelational() && dbContext.Database.CurrentTransaction == null
            ? await dbContext.Database.BeginTransactionAsync(ct)
            : null;

        var config = await dbContext.PricingConfigs.OrderBy(x => x.Id).FirstOrDefaultAsync(ct);
        string? oldValues = null;
        if (config == null)
        {
            config = new PricingConfig
            {
                PricePerSquareMeter = request.PricePerSquareMeter,
                UpdatedAt = DateTimeOffset.UtcNow
            };
            dbContext.PricingConfigs.Add(config);
            await dbContext.SaveChangesAsync(ct);
        }
        else
        {
            oldValues = JsonSerializer.Serialize(new { config.PricePerSquareMeter, config.UpdatedAt });
            config.PricePerSquareMeter = request.PricePerSquareMeter;
            config.UpdatedAt = DateTimeOffset.UtcNow;
        }

        await RecordAuditAsync(
            nameof(PricingConfig),
            config.Id.ToString(),
            oldValues is null ? AuditActionConstants.Create : AuditActionConstants.Update,
            oldValues,
            JsonSerializer.Serialize(new { config.PricePerSquareMeter, config.UpdatedAt }),
            ct);

        if (tx != null)
            await tx.CommitAsync(ct);

        return Ok(ApiResponse<object>.Ok(new
        {
            pricePerSquareMeter = config.PricePerSquareMeter,
            updatedAt = config.UpdatedAt
        }, "Pricing config updated successfully."));
    }

    [HttpPost("api/v1/admin/storage-categories")]
    [HttpPost("api/v1/storage-categories")]
    [Authorize(Roles = RoleConstants.OperationsOrManager)]
    public async Task<IActionResult> CreateCategory([FromBody] UpsertStorageCategoryRequest request, CancellationToken ct)
    {
        var name = request.Name?.Trim();
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(ApiResponse.Fail("Category name is required."));

        var exists = await dbContext.StorageCategories.AnyAsync(c => c.Name.ToLower() == name.ToLower(), ct);
        if (exists)
            return Conflict(ApiResponse.Fail("Category name already exists."));

        await using var tx = dbContext.Database.IsRelational() && dbContext.Database.CurrentTransaction == null
            ? await dbContext.Database.BeginTransactionAsync(ct)
            : null;

        var cat = new StorageCategory
        {
            Name = name,
            SurchargeAmount = request.SurchargeAmount,
            IsActive = request.IsActive,
            CreatedAt = DateTimeOffset.UtcNow
        };
        dbContext.StorageCategories.Add(cat);
        await dbContext.SaveChangesAsync(ct);

        await RecordAuditAsync(
            nameof(StorageCategory),
            cat.Id.ToString(),
            AuditActionConstants.Create,
            null,
            JsonSerializer.Serialize(MapCategory(cat)),
            ct);

        if (tx != null)
            await tx.CommitAsync(ct);

        return Ok(ApiResponse<object>.Ok(cat, "Storage category created successfully."));
    }

    [HttpPut("api/v1/admin/storage-categories/{id:long}")]
    [HttpPut("api/v1/storage-categories/{id:long}")]
    [Authorize(Roles = RoleConstants.OperationsOrManager)]
    public async Task<IActionResult> UpdateCategory(long id, [FromBody] UpsertStorageCategoryRequest request, CancellationToken ct)
    {
        var cat = await dbContext.StorageCategories.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (cat == null)
            return NotFound(ApiResponse.Fail("Storage category not found."));

        var oldValues = JsonSerializer.Serialize(MapCategory(cat));
        if (!string.IsNullOrWhiteSpace(request.Name))
            cat.Name = request.Name.Trim();
        cat.SurchargeAmount = request.SurchargeAmount;
        cat.IsActive = request.IsActive;

        await RecordAuditAsync(
            nameof(StorageCategory),
            cat.Id.ToString(),
            AuditActionConstants.Update,
            oldValues,
            JsonSerializer.Serialize(MapCategory(cat)),
            ct);

        return Ok(ApiResponse<object>.Ok(cat, "Storage category updated successfully."));
    }

    [HttpDelete("api/v1/admin/storage-categories/{id:long}")]
    [HttpDelete("api/v1/storage-categories/{id:long}")]
    [Authorize(Roles = RoleConstants.OperationsOrManager)]
    public async Task<IActionResult> DeleteCategory(long id, CancellationToken ct)
    {
        var cat = await dbContext.StorageCategories.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (cat == null)
            return NotFound(ApiResponse.Fail("Storage category not found."));

        var oldValues = JsonSerializer.Serialize(MapCategory(cat));
        dbContext.StorageCategories.Remove(cat);
        await RecordAuditAsync(
            nameof(StorageCategory),
            id.ToString(),
            AuditActionConstants.Delete,
            oldValues,
            null,
            ct);

        return Ok(ApiResponse<object>.Ok(new { id }, "Storage category deleted successfully."));
    }

    private long? GetActorUserId()
    {
        var claim = User?.FindFirstValue(ClaimTypes.NameIdentifier);
        return long.TryParse(claim, out var userId) ? userId : null;
    }

    private async Task RecordAuditAsync(
        string entityType,
        string entityId,
        string action,
        string? oldValues,
        string? newValues,
        CancellationToken ct)
    {
        dbContext.AuditLogs.Add(new AuditLog
        {
            ActorUserId = GetActorUserId(),
            EntitySchema = AdminConstants.DefaultAuditSchema,
            EntityType = entityType,
            EntityId = entityId,
            Action = action,
            OldValues = oldValues,
            NewValues = newValues,
            OccurredAt = DateTimeOffset.UtcNow
        });
        await dbContext.SaveChangesAsync(ct);
    }

    private static object MapCategory(StorageCategory cat) => new
    {
        cat.Id,
        cat.Name,
        cat.SurchargeAmount,
        cat.IsActive
    };
}
