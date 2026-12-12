using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;

namespace SelfStorageSystem.Infrastructure.Services;

public partial class FacilityManagerService
{
    private static readonly HashSet<string> ReservationStatusFilters = new(StringComparer.Ordinal)
    {
        ReservationStatusConstants.Pending,
        ReservationStatusConstants.AwaitingDeposit,
        ReservationStatusConstants.Confirmed,
        ReservationStatusConstants.CheckedIn,
        ReservationStatusConstants.Converted,
        ReservationStatusConstants.Completed,
        ReservationStatusConstants.NoShow,
        ReservationStatusConstants.Cancelled,
        ReservationStatusConstants.Expired,
    };

    /// <summary>
    /// #62: the FM sees every reservation of the facility, from the moment the customer creates it,
    /// not only after payment (agreements) or on the start date (dashboard).
    /// </summary>
    public async Task<PagedResult<ManagerReservationSummaryDto>> GetFacilityReservationsAsync(
        long facilityId,
        string? status,
        string? search,
        DateOnly? startFrom,
        DateOnly? startTo,
        int pageNumber,
        int pageSize,
        long currentUserId,
        bool isSystemAdmin,
        CancellationToken cancellationToken = default)
    {
        await EnsureFacilityAccessAsync(facilityId, currentUserId, isSystemAdmin, cancellationToken);

        var normalizedStatus = string.IsNullOrWhiteSpace(status) ? "all" : status.Trim().ToLowerInvariant();
        if (normalizedStatus != "all" && !ReservationStatusFilters.Contains(normalizedStatus))
            throw AppException.FromError(ManagerErrors.InvalidReservationStatusFilter);

        if (startFrom.HasValue && startTo.HasValue && startFrom.Value > startTo.Value)
            throw AppException.FromError(ManagerErrors.InvalidReservationDateRange);

        pageNumber = pageNumber < 1 ? AdminConstants.DefaultPageNumber : pageNumber;
        pageSize = pageSize < 1 ? AdminConstants.DefaultPageSize : Math.Min(pageSize, AdminConstants.MaxPageSize);

        var query = _dbContext.Reservations
            .AsNoTracking()
            .Where(r => r.FacilityId == facilityId);

        if (normalizedStatus != "all")
            query = query.Where(r => r.Status == normalizedStatus);

        if (startFrom.HasValue)
            query = query.Where(r => r.StartDate >= startFrom.Value);

        if (startTo.HasValue)
            query = query.Where(r => r.StartDate <= startTo.Value);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(r =>
                r.ReservationCode.ToLower().Contains(term) ||
                r.Customer.FullName.ToLower().Contains(term) ||
                r.Customer.User.Email.ToLower().Contains(term) ||
                (r.Customer.User.PhoneNumber != null && r.Customer.User.PhoneNumber.Contains(term)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var reservations = await query
            .Include(r => r.Customer).ThenInclude(c => c.User)
            .Include(r => r.UnitType)
            .Include(r => r.UnitAllocation).ThenInclude(a => a!.StorageUnit)
            .Include(r => r.AssignedStaff)
            .Include(r => r.RentalAgreement)
            .OrderByDescending(r => r.CreatedAt)
            .ThenByDescending(r => r.Id)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        // The latest invoice of each reservation, loaded separately so the page query stays one row per reservation.
        var reservationIds = reservations.Select(r => r.Id).ToList();
        var invoices = await _dbContext.Invoices
            .AsNoTracking()
            .Where(i => i.ReservationId != null && reservationIds.Contains(i.ReservationId.Value))
            .Select(i => new { ReservationId = i.ReservationId!.Value, i.Id, i.InvoiceNo, i.Status, i.TotalAmount, i.PaidAmount })
            .ToListAsync(cancellationToken);
        var latestInvoice = invoices
            .GroupBy(i => i.ReservationId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(i => i.Id).First());

        var items = reservations.Select(r =>
        {
            latestInvoice.TryGetValue(r.Id, out var invoice);
            var invoiceClosed = invoice == null || invoice.Status == InvoiceStatusConstants.Voided;
            return new ManagerReservationSummaryDto
            {
                ReservationId = r.Id,
                ReservationCode = r.ReservationCode,
                Status = r.Status,
                CustomerId = r.CustomerId,
                CustomerName = r.Customer.FullName,
                CustomerPhone = r.Customer.User?.PhoneNumber,
                CustomerEmail = r.Customer.User?.Email,
                UnitTypeId = r.UnitTypeId,
                UnitTypeName = r.UnitType.Name,
                StorageUnitId = r.UnitAllocation?.StorageUnitId,
                UnitCode = r.UnitAllocation?.StorageUnit?.UnitCode,
                StartDate = r.StartDate,
                EndDate = r.EndDate,
                HoldUntil = r.HoldUntil,
                CreatedAt = r.CreatedAt,
                ConfirmedAt = r.ConfirmedAt,
                CancelledAt = r.CancelledAt,
                CancellationReason = r.CancellationReason,
                QuotedTotal = r.QuotedTotal,
                DepositAmount = r.DepositSnapshot,
                InvoiceId = invoice?.Id,
                InvoiceNo = invoice?.InvoiceNo,
                InvoiceStatus = invoice?.Status,
                InvoiceTotal = invoice?.TotalAmount ?? 0,
                PaidAmount = invoice?.PaidAmount ?? 0,
                // A voided invoice asks for nothing more; money already paid on it is refunded (#24), not due.
                AmountDue = invoiceClosed ? 0 : Math.Max(invoice!.TotalAmount - invoice.PaidAmount, 0),
                AgreementId = r.RentalAgreement?.Id,
                AgreementNo = r.RentalAgreement?.AgreementNo,
                AgreementStatus = r.RentalAgreement?.Status,
                AssignedStaffId = r.AssignedStaffId,
                AssignedStaffName = r.AssignedStaff?.FullName,
            };
        }).ToList();

        return new PagedResult<ManagerReservationSummaryDto>(items, totalCount, pageNumber, pageSize);
    }
}
