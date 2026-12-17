using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Operations;

namespace SelfStorageSystem.Application.Interfaces;

public interface IBusinessOperationsService
{
    Task<PagedResult<OperationsRateDto>> GetRatesAsync(OperationsRateQueryParameters query, CancellationToken cancellationToken = default);
    Task<OperationsRateDto> UpsertRateAsync(OperationsUpsertRateRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<OperationsRateDto>> BulkUpsertRatesAsync(BulkUpsertRatesRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<OperationsPriceRangeDto>> GetPriceRangesAsync(long? unitTypeId = null, DateOnly? effectiveOn = null, CancellationToken cancellationToken = default);
    Task<OperationsPriceRangeDto> CreatePriceRangeAsync(OperationsCreatePriceRangeRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<OperationsPriceRangeDto> ClosePriceRangeAsync(long id, OperationsClosePriceRangeRequest? request, long actorUserId, CancellationToken cancellationToken = default);
    Task<PagedResult<OperationsFeeDto>> GetFeesAsync(OperationsFeeQueryParameters query, CancellationToken cancellationToken = default);
    Task<OperationsFeeDto> UpsertFeeAsync(OperationsUpsertFeeRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<PagedResult<OperationsPromotionDto>> GetPromotionsAsync(OperationsPromotionQueryParameters query, CancellationToken cancellationToken = default);
    Task<OperationsPromotionDto> CreatePromotionAsync(OperationsCreatePromotionRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<OperationsPromotionDto> UpdatePromotionStatusAsync(long id, OperationsUpdatePromotionStatusRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<OperationsFacilityDto> CreateFacilityAsync(OperationsCreateFacilityRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<OperationsFacilityDto> UpdateFacilityAsync(OperationsUpdateFacilityRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<PagedResult<OperationsFacilityDto>> GetFacilitiesAsync(OperationsFacilityQueryParameters query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<OperationsPolicyVersionDto>> GetPolicyVersionsAsync(string? policyType, CancellationToken cancellationToken = default);
    Task<OperationsPolicyVersionDto> CreatePolicyVersionAsync(OperationsCreatePolicyVersionRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<OperationsPolicyVersionDto> ActivatePolicyVersionAsync(long id, long actorUserId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<OperationsUnitTypeDto>> GetUnitTypesAsync(CancellationToken cancellationToken = default);
    Task<OperationsUnitTypeDto> CreateUnitTypeAsync(OperationsUpsertUnitTypeRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<OperationsUnitTypeDto> UpdateUnitTypeAsync(long id, OperationsUpsertUnitTypeRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<OperationsDelinquentCaseDto>> GetDelinquentCasesAsync(long? facilityId = null, string? status = null, CancellationToken cancellationToken = default);
    Task<OperationsDelinquentCaseDto> WaiveLateFeeAsync(long agreementId, OperationsWaiveLateFeeRequest request, long actorUserId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<OperationsCompensationClaimDto>> GetCompensationClaimsAsync(long? facilityId = null, CancellationToken cancellationToken = default);
}
