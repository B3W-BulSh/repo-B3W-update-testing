using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Controllers;

[ApiController]
[Route("api/v1/customer/vouchers")]
[Authorize(Roles = RoleConstants.Customer)]
public sealed class CustomerVouchersController(SelfStorageDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var customerId))
            return Unauthorized();

        var now = DateTimeOffset.UtcNow;
        var vouchers = await db.Promotions.AsNoTracking()
            .Where(p => p.IsActive && p.ValidFrom <= now &&
                (p.Code == CustomerVoucherCampaigns.Welcome || p.Code == CustomerVoucherCampaigns.Victory))
            .OrderByDescending(p => p.ValidTo)
            .Select(p => new {
                p.Code, p.DiscountValue, p.ValidTo,
                Status = p.ValidTo < now ? "expired" :
                    p.PerCustomerLimit.HasValue && p.PromotionRedemptions.Count(r =>
                        r.CustomerId == customerId && r.Status != PromotionRedemptionStatusConstants.Released) >= p.PerCustomerLimit
                        ? (p.PromotionRedemptions.Any(r => r.CustomerId == customerId &&
                            r.Status == PromotionRedemptionStatusConstants.Reserved) ? "reserved" : "used") :
                    p.UsageLimit.HasValue && p.PromotionRedemptions.Count(r =>
                        r.Status != PromotionRedemptionStatusConstants.Released) >= p.UsageLimit ? "exhausted" : "available"
            }).ToListAsync(ct);

        return Ok(ApiResponse<object>.Ok(vouchers));
    }
}
