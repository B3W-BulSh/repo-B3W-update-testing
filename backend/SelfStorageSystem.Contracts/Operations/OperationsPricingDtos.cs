using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using SelfStorageSystem.Domain.Constants;

namespace SelfStorageSystem.Contracts.Operations;

public class OperationsRateDto
{
    public long Id { get; set; }
    public long FacilityId { get; set; }
    public string FacilityName { get; set; } = string.Empty;
    public long UnitTypeId { get; set; }
    public string UnitTypeName { get; set; } = string.Empty;
    public decimal MonthlyRate { get; set; }
    public decimal DepositAmount { get; set; }
    public decimal BookingFee { get; set; }
    public DateOnly ValidFrom { get; set; }
    public DateOnly? ValidTo { get; set; }
    public long? CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class OperationsUpsertRateRequest : IValidatableObject
{
    [Range(OperationsConstants.MinEntityId, long.MaxValue)]
    public long? Id { get; set; }

    [Range(OperationsConstants.MinEntityId, long.MaxValue)]
    public long FacilityId { get; set; }

    [Range(OperationsConstants.MinEntityId, long.MaxValue)]
    public long UnitTypeId { get; set; }

    [Range(typeof(decimal), OperationsConstants.MinMoneyText, OperationsConstants.MaxMoneyText, ParseLimitsInInvariantCulture = true, ConvertValueInInvariantCulture = true)]
    public decimal MonthlyRate { get; set; }

    /// <summary>Defaults to MonthlyRate when omitted, in accordance with BR-FIN-01.</summary>
    [Range(typeof(decimal), OperationsConstants.MinMoneyText, OperationsConstants.MaxMoneyText, ParseLimitsInInvariantCulture = true, ConvertValueInInvariantCulture = true)]
    public decimal? DepositAmount { get; set; }

    [Range(typeof(decimal), OperationsConstants.MinMoneyText, OperationsConstants.MaxMoneyText, ParseLimitsInInvariantCulture = true, ConvertValueInInvariantCulture = true)]
    public decimal BookingFee { get; set; }

    public DateOnly ValidFrom { get; set; }
    public DateOnly? ValidTo { get; set; }

    /// <summary>
    /// #157: when creating a new rate version, close the rate currently in effect for the same facility and unit
    /// type at <see cref="ValidFrom"/> instead of returning RateOverlap. ValidFrom must be today or later and
    /// ValidTo must be empty. Omitted (false) keeps the previous behaviour.
    /// </summary>
    public bool ReplaceCurrentRate { get; set; }
    public bool CreateOnly { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (ValidFrom == default)
            yield return new ValidationResult("ValidFrom is required.", new[] { nameof(ValidFrom) });
        if (ValidTo.HasValue && ValidTo.Value <= ValidFrom)
            yield return new ValidationResult("ValidTo must be later than ValidFrom.", new[] { nameof(ValidTo) });
        if (decimal.Round(MonthlyRate, OperationsConstants.MoneyDecimalPlaces) != MonthlyRate)
            yield return new ValidationResult("MonthlyRate supports at most two decimal places.", new[] { nameof(MonthlyRate) });
        if (DepositAmount.HasValue && decimal.Round(DepositAmount.Value, OperationsConstants.MoneyDecimalPlaces) != DepositAmount.Value)
            yield return new ValidationResult("DepositAmount supports at most two decimal places.", new[] { nameof(DepositAmount) });
        if (decimal.Round(BookingFee, OperationsConstants.MoneyDecimalPlaces) != BookingFee)
            yield return new ValidationResult("BookingFee supports at most two decimal places.", new[] { nameof(BookingFee) });
    }
}

public class OperationsFeeDto
{
    public long Id { get; set; }
    public long? FacilityId { get; set; }
    public string? FacilityName { get; set; }
    public string Code { get; set; } = string.Empty;
    public string FeeType { get; set; } = string.Empty;
    public string CalculationMethod { get; set; } = string.Empty;
    public decimal? Amount { get; set; }
    public decimal? RatePercent { get; set; }
    public int GraceDays { get; set; }
    public string Conditions { get; set; } = OperationsConstants.DefaultConditions;
    public DateOnly ValidFrom { get; set; }
    public DateOnly? ValidTo { get; set; }
    public bool IsActive { get; set; }
    public long? CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class OperationsUpsertFeeRequest : IValidatableObject
{
    // An explicit create must not overwrite a rule with the same scope, code and start date.
    public bool CreateOnly { get; set; }

    [Range(OperationsConstants.MinEntityId, long.MaxValue)]
    public long? Id { get; set; }

    /// <summary>Null applies the rule globally.</summary>
    [Range(OperationsConstants.MinEntityId, long.MaxValue)]
    public long? FacilityId { get; set; }

    [Required, MaxLength(OperationsConstants.MaxTextLength)]
    public string Code { get; set; } = string.Empty;

    [Required, RegularExpression(OperationsConstants.FeeTypeRegex)]
    public string FeeType { get; set; } = string.Empty;

    [Required, RegularExpression(OperationsConstants.CalculationMethodRegex)]
    public string CalculationMethod { get; set; } = string.Empty;

    [Range(typeof(decimal), OperationsConstants.MinMoneyText, OperationsConstants.MaxMoneyText, ParseLimitsInInvariantCulture = true, ConvertValueInInvariantCulture = true)]
    public decimal? Amount { get; set; }

    [Range(typeof(decimal), OperationsConstants.MinRatePercentText, OperationsConstants.MaxRatePercentText, ParseLimitsInInvariantCulture = true, ConvertValueInInvariantCulture = true)]
    public decimal? RatePercent { get; set; }

    [Range(OperationsConstants.MinGraceDays, int.MaxValue)]
    public int GraceDays { get; set; }

    [Required]
    public string Conditions { get; set; } = OperationsConstants.DefaultConditions;

    public DateOnly ValidFrom { get; set; }
    public DateOnly? ValidTo { get; set; }
    public bool IsActive { get; set; } = true;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (ValidFrom == default)
            yield return new ValidationResult("ValidFrom is required.", new[] { nameof(ValidFrom) });
        if (ValidTo.HasValue && ValidTo.Value <= ValidFrom)
            yield return new ValidationResult("ValidTo must be later than ValidFrom.", new[] { nameof(ValidTo) });
        if (CalculationMethod == OperationsConstants.PercentageCalculationMethod && !RatePercent.HasValue)
            yield return new ValidationResult("RatePercent is required for percentage rules.", new[] { nameof(RatePercent) });
        if ((CalculationMethod == OperationsConstants.FlatCalculationMethod || CalculationMethod == OperationsConstants.PerDayCalculationMethod) && !Amount.HasValue)
            yield return new ValidationResult("Amount is required for flat and per_day rules.", new[] { nameof(Amount) });
        if (Amount.HasValue && decimal.Round(Amount.Value, OperationsConstants.MoneyDecimalPlaces) != Amount.Value)
            yield return new ValidationResult("Amount supports at most two decimal places.", new[] { nameof(Amount) });
        if (RatePercent.HasValue && decimal.Round(RatePercent.Value, OperationsConstants.RatePercentDecimalPlaces) != RatePercent.Value)
            yield return new ValidationResult("RatePercent supports at most four decimal places.", new[] { nameof(RatePercent) });
        if (!IsJsonObject(Conditions))
            yield return new ValidationResult("Conditions must be a valid JSON object.", new[] { nameof(Conditions) });
    }

    private static bool IsJsonObject(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return false;
        try
        {
            using var document = JsonDocument.Parse(value);
            return document.RootElement.ValueKind == JsonValueKind.Object;
        }
        catch (JsonException) { return false; }
    }
}


public class BulkUpsertRatesRequest
{
    [Range(OperationsConstants.MinEntityId, long.MaxValue)]
    public long FacilityId { get; set; }

    public DateOnly ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    [Required]
    public List<BulkRateItemRequest> Rates { get; set; } = new();
}

public class BulkRateItemRequest
{
    [Range(OperationsConstants.MinEntityId, long.MaxValue)]
    public long UnitTypeId { get; set; }

    [Range(typeof(decimal), OperationsConstants.MinMoneyText, OperationsConstants.MaxMoneyText, ParseLimitsInInvariantCulture = true, ConvertValueInInvariantCulture = true)]
    public decimal MonthlyRate { get; set; }

    public decimal? DepositAmount { get; set; }

    public decimal BookingFee { get; set; }
}

public class OperationsPriceRangeDto
{
    public long Id { get; set; }
    public long UnitTypeId { get; set; }
    public string UnitTypeCode { get; set; } = string.Empty;
    public string UnitTypeName { get; set; } = string.Empty;
    public decimal MinMonthlyRate { get; set; }
    public decimal MaxMonthlyRate { get; set; }
    public DateOnly ValidFrom { get; set; }
    public DateOnly? ValidTo { get; set; }
    public long? CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class OperationsCreatePriceRangeRequest : IValidatableObject
{
    [Range(OperationsConstants.MinEntityId, long.MaxValue)]
    public long UnitTypeId { get; set; }

    [Range(typeof(decimal), OperationsConstants.MinMoneyText, OperationsConstants.MaxMoneyText, ParseLimitsInInvariantCulture = true, ConvertValueInInvariantCulture = true)]
    public decimal MinMonthlyRate { get; set; }

    [Range(typeof(decimal), OperationsConstants.MinMoneyText, OperationsConstants.MaxMoneyText, ParseLimitsInInvariantCulture = true, ConvertValueInInvariantCulture = true)]
    public decimal MaxMonthlyRate { get; set; }

    public DateOnly ValidFrom { get; set; }

    /// <summary>When true, closes any currently effective/open range for this unit type at ValidFrom.</summary>
    public bool ReplaceCurrentRange { get; set; } = true;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (ValidFrom == default)
            yield return new ValidationResult("ValidFrom is required.", new[] { nameof(ValidFrom) });
        if (MaxMonthlyRate < MinMonthlyRate)
            yield return new ValidationResult("MaxMonthlyRate must be greater than or equal to MinMonthlyRate.", new[] { nameof(MaxMonthlyRate) });
        if (decimal.Round(MinMonthlyRate, OperationsConstants.MoneyDecimalPlaces) != MinMonthlyRate)
            yield return new ValidationResult("MinMonthlyRate must use at most two decimal places.", new[] { nameof(MinMonthlyRate) });
        if (decimal.Round(MaxMonthlyRate, OperationsConstants.MoneyDecimalPlaces) != MaxMonthlyRate)
            yield return new ValidationResult("MaxMonthlyRate must use at most two decimal places.", new[] { nameof(MaxMonthlyRate) });
    }
}

public class OperationsClosePriceRangeRequest
{
    public DateOnly? ValidTo { get; set; }
}

public class OperationsUnitTypeDto
{
    public long Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? StorageMode { get; set; }
    public string? SizeCode { get; set; }
    public bool IsBookable { get; set; }
    public decimal WidthM { get; set; }
    public decimal LengthM { get; set; }
    public decimal HeightM { get; set; }
    public decimal AreaM2 { get; set; }
    public decimal VolumeM3 { get; set; }
    public bool ClimateControlled { get; set; }
    public decimal? MaxWeightKg { get; set; }
    public string? Description { get; set; }
    public bool IsActive { get; set; }
}

public class OperationsUpsertUnitTypeRequest : IValidatableObject
{
    [Required]
    [MaxLength(50)]
    public string Code { get; set; } = string.Empty;

    [Required]
    [MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(50)]
    public string? StorageMode { get; set; }

    [MaxLength(20)]
    public string? SizeCode { get; set; }

    public bool IsBookable { get; set; } = true;
    public decimal WidthM { get; set; }
    public decimal LengthM { get; set; }
    public decimal HeightM { get; set; }
    public decimal? AreaM2 { get; set; }
    public decimal? VolumeM3 { get; set; }
    public bool ClimateControlled { get; set; }
    public decimal? MaxWeightKg { get; set; }

    [MaxLength(500)]
    public string? Description { get; set; }

    public bool IsActive { get; set; } = true;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (string.IsNullOrWhiteSpace(Code))
            yield return new ValidationResult("Code is required.", new[] { nameof(Code) });
        if (string.IsNullOrWhiteSpace(Name))
            yield return new ValidationResult("Name is required.", new[] { nameof(Name) });
        if (WidthM <= 0 || LengthM <= 0 || HeightM <= 0)
            yield return new ValidationResult("WidthM, LengthM, and HeightM must be greater than 0.", new[] { nameof(WidthM), nameof(LengthM), nameof(HeightM) });
        if (AreaM2.HasValue && AreaM2.Value <= 0)
            yield return new ValidationResult("AreaM2 must be greater than 0.", new[] { nameof(AreaM2) });
        if (VolumeM3.HasValue && VolumeM3.Value <= 0)
            yield return new ValidationResult("VolumeM3 must be greater than 0.", new[] { nameof(VolumeM3) });
        if (MaxWeightKg.HasValue && MaxWeightKg.Value <= 0)
            yield return new ValidationResult("MaxWeightKg must be greater than 0.", new[] { nameof(MaxWeightKg) });
    }
}

public class OperationsDelinquentCaseDto
{
    public long DelinquencyCaseId { get; set; }
    public long AgreementId { get; set; }
    public string AgreementNumber { get; set; } = string.Empty;
    public long FacilityId { get; set; }
    public string FacilityCode { get; set; } = string.Empty;
    public string FacilityName { get; set; } = string.Empty;
    public long CustomerId { get; set; }
    public string CustomerName { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public int OverdueDays { get; set; }
    public decimal OverdueAmount { get; set; }
    public decimal LateFeeAmount { get; set; }
    public bool IsWaived { get; set; }
    public DateTimeOffset OpenedAt { get; set; }
}

public class OperationsWaiveLateFeeRequest : IValidatableObject
{
    [Required]
    public string Reason { get; set; } = string.Empty;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        var trimmed = (Reason ?? string.Empty).Trim();
        if (trimmed.Length < 5 || trimmed.Length > 400)
            yield return new ValidationResult("Reason must be between 5 and 400 characters.", new[] { nameof(Reason) });
    }
}

public class OperationsCompensationClaimDto
{
    public long TicketId { get; set; }
    public string TicketCode { get; set; } = string.Empty;
    public long FacilityId { get; set; }
    public string FacilityName { get; set; } = string.Empty;
    public long? AgreementId { get; set; }
    public string? AgreementNumber { get; set; }
    public string CustomerName { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public decimal? ClaimedAmount { get; set; }
    public decimal? ApprovedAmount { get; set; }
    public decimal? PaidAmount { get; set; }
    public DateTimeOffset? PaidAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
