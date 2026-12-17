namespace SelfStorageSystem.Contracts.Customer.Facilities;

public sealed record InsurancePlanDto(string Code, string Label, decimal MonthlyFee, decimal CoverCap);
