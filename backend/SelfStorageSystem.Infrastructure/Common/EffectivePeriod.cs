using System.Linq.Expressions;
using SelfStorageSystem.Domain.Entities;

namespace SelfStorageSystem.Infrastructure.Common;

/// <summary>
/// The schema's period rule for date-versioned price data (price_ranges, facility_rates, fee_rules):
/// a row is in effect on day D when valid_from &lt;= D &lt; valid_to. valid_to is exclusive
/// (CHECK valid_to &gt; valid_from and the trg_*_no_overlap triggers use [valid_from, valid_to));
/// NULL means open-ended. Use these instead of writing the comparison inline (#145).
/// </summary>
public static class EffectivePeriod
{
    public static bool Contains(DateOnly validFrom, DateOnly? validTo, DateOnly day) =>
        validFrom <= day && (validTo == null || validTo > day);

    public static Expression<Func<FacilityRate, bool>> FacilityRateOn(DateOnly day) =>
        r => r.ValidFrom <= day && (r.ValidTo == null || r.ValidTo > day);

    public static Expression<Func<PriceRange, bool>> PriceRangeOn(DateOnly day) =>
        p => p.ValidFrom <= day && (p.ValidTo == null || p.ValidTo > day);
}
