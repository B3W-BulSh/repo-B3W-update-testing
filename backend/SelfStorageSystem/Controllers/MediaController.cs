using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SelfStorageSystem.Application.DTOs;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Media;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Controllers;

[ApiController]
[Route("api/v1/media")]
[Authorize]
public class MediaController : ControllerBase
{
    private static readonly FileExtensionContentTypeProvider ContentTypeProvider = new();
    private readonly IMediaService _mediaService;
    private readonly SelfStorageDbContext _dbContext;
    private readonly IWebHostEnvironment _environment;
    private readonly MediaSettings _mediaSettings;

    public MediaController(
        IMediaService mediaService,
        SelfStorageDbContext dbContext,
        IWebHostEnvironment environment,
        IOptions<MediaSettings> mediaOptions)
    {
        _mediaService = mediaService;
        _dbContext = dbContext;
        _environment = environment;
        _mediaSettings = mediaOptions.Value;
    }

    /// <summary>
    /// Upload a single image file (JPG, PNG, WEBP, GIF, BMP - max 10MB).
    /// Returns the hosted public image URL.
    /// </summary>
    [HttpPost("upload")]
    [Consumes("multipart/form-data")]
    [ProducesResponseType(typeof(ApiResponse<UploadMediaResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Upload(IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null)
        {
            throw AppException.FromError(MediaErrors.NoFileProvided);
        }

        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var uploaderId = GetCurrentUserId();
        await using var stream = file.OpenReadStream();
        var input = new MediaUploadInput(file.FileName, file.ContentType, file.Length, stream, baseUrl, uploaderId);
        var response = await _mediaService.UploadImageAsync(input, cancellationToken);
        return Ok(ApiResponse<UploadMediaResponse>.Ok(response, "Image uploaded successfully."));
    }

    /// <summary>
    /// Upload multiple image files simultaneously.
    /// </summary>
    [HttpPost("upload-multiple")]
    [Consumes("multipart/form-data")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<UploadMediaResponse>>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> UploadMultiple(List<IFormFile>? files, CancellationToken cancellationToken)
    {
        if (files is null || files.Count == 0)
        {
            throw AppException.FromError(MediaErrors.NoFileProvided);
        }

            var baseUrl = $"{Request.Scheme}://{Request.Host}";
            var uploaderId = GetCurrentUserId();
            var inputs = new List<MediaUploadInput>(files.Count);
            var openedStreams = new List<Stream>(files.Count);
            try
            {
                foreach (var file in files)
                {
                    var stream = file.OpenReadStream();
                    openedStreams.Add(stream);
                    inputs.Add(new MediaUploadInput(file.FileName, file.ContentType, file.Length, stream, baseUrl, uploaderId));
                }

            var response = await _mediaService.UploadImagesAsync(inputs, cancellationToken);
            return Ok(ApiResponse<IReadOnlyList<UploadMediaResponse>>.Ok(response, $"{response.Count} images uploaded successfully."));
        }
        finally
        {
            foreach (var stream in openedStreams)
            {
                await stream.DisposeAsync();
            }
        }
    }

    // Anonymous is allowed only so that catalog unit images (storage_units.image_url) stay public;
    // every other file still needs a signed-in user with access (401 when anonymous, 403 otherwise).
    [AllowAnonymous]
    [HttpGet("/uploads/{*filePath}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetUploadedFile(string filePath, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(filePath))
            return NotFound();

        var normalizedRelative = filePath.Replace('\\', '/').TrimStart('/');
        if (normalizedRelative.Contains("..", StringComparison.Ordinal))
            return BadRequest();

        var webRoot = !string.IsNullOrWhiteSpace(_mediaSettings.WebRootPath)
            ? _mediaSettings.WebRootPath
            : (!string.IsNullOrWhiteSpace(_environment.WebRootPath)
                ? _environment.WebRootPath
                : Path.Combine(AppContext.BaseDirectory, "wwwroot"));

        var uploadsRoot = Path.GetFullPath(Path.Combine(webRoot, "uploads"));
        var uploadsPrefix = uploadsRoot.EndsWith(Path.DirectorySeparatorChar)
            ? uploadsRoot
            : uploadsRoot + Path.DirectorySeparatorChar;
        var physicalPath = Path.GetFullPath(Path.Combine(uploadsRoot, normalizedRelative));

        if (!physicalPath.StartsWith(uploadsPrefix, StringComparison.OrdinalIgnoreCase))
            return BadRequest();

        var relativeUrlPath = $"/uploads/{normalizedRelative}";
        if (!await IsCatalogUnitImageAsync(relativeUrlPath, cancellationToken))
        {
            if (User.Identity?.IsAuthenticated != true)
                return Challenge();

            if (!await CanAccessUploadAsync(relativeUrlPath, cancellationToken))
                return Forbid();
        }

        if (!System.IO.File.Exists(physicalPath))
            return NotFound();

        if (!ContentTypeProvider.TryGetContentType(physicalPath, out var contentType))
            contentType = "application/octet-stream";

        return PhysicalFile(physicalPath, contentType);
    }

    private long? GetCurrentUserId()
    {
        var claim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return long.TryParse(claim, out var userId) ? userId : null;
    }

    private Task<bool> IsCatalogUnitImageAsync(string relativeUrlPath, CancellationToken cancellationToken)
        => _dbContext.StorageUnits
            .AsNoTracking()
            .AnyAsync(u => u.ImageUrl != null && u.ImageUrl.EndsWith(relativeUrlPath), cancellationToken);

    private async Task<bool> CanAccessUploadAsync(string relativeUrlPath, CancellationToken cancellationToken)
    {
        if (User.IsInRole(RoleConstants.SystemAdministrator) ||
            User.IsInRole("system_administrator") ||
            User.IsInRole("admin") ||
            User.IsInRole(RoleConstants.BusinessOperationsManager) ||
            User.IsInRole("BusinessOperationsManager") ||
            User.IsInRole("business_operations_manager"))
        {
            return true;
        }

        var userId = GetCurrentUserId();
        if (!userId.HasValue)
            return false;

        var inspectionScopes = await _dbContext.InspectionItems
            .AsNoTracking()
            .Where(i => i.PhotoUrl != null && i.PhotoUrl.EndsWith(relativeUrlPath))
            .Select(i => new
            {
                CustomerId = i.Inspection.Agreement != null ? (long?)i.Inspection.Agreement.CustomerId : null,
                FacilityId = (long?)i.Inspection.FacilityId,
                UploadedBy = (long?)null
            })
            .ToListAsync(cancellationToken);

        var storedItemScopes = await _dbContext.StoredItems
            .AsNoTracking()
            .Where(s => s.PhotoUrl != null && s.PhotoUrl.EndsWith(relativeUrlPath))
            .Select(s => new
            {
                CustomerId = (long?)s.RentalAgreement.CustomerId,
                FacilityId = (long?)s.RentalAgreement.FacilityId,
                UploadedBy = (long?)null
            })
            .ToListAsync(cancellationToken);

        var ticketScopes = await _dbContext.TicketAttachments
            .AsNoTracking()
            .Where(t => t.ObjectUrl.EndsWith(relativeUrlPath))
            .Select(t => new
            {
                CustomerId = (long?)t.Ticket.CustomerId,
                FacilityId = (long?)t.Ticket.FacilityId,
                UploadedBy = (long?)t.UploadedBy
            })
            .ToListAsync(cancellationToken);

        var refundScopes = await _dbContext.Refunds
            .AsNoTracking()
            .Where(r => r.ProofImageUrl != null && r.ProofImageUrl.EndsWith(relativeUrlPath))
            .Select(r => new
            {
                CustomerId = r.Agreement != null
                    ? (long?)r.Agreement.CustomerId
                    : (long?)r.Payment.CustomerId,
                FacilityId = r.Agreement != null
                    ? (long?)r.Agreement.FacilityId
                    : (long?)null,
                UploadedBy = r.RefundApproval != null
                    ? (long?)r.RefundApproval.DecidedBy
                    : r.RequestedBy
            })
            .ToListAsync(cancellationToken);

        var scopes = inspectionScopes
            .Concat(storedItemScopes)
            .Concat(ticketScopes)
            .Concat(refundScopes)
            .ToList();
        if (scopes.Count == 0)
        {
            // Unattached freshly-uploaded file: only the original uploader (path segment /u{userId}/) may access it.
            return relativeUrlPath.Contains($"/u{userId.Value}/", StringComparison.OrdinalIgnoreCase);
        }

        if (scopes.Any(s => s.CustomerId == userId.Value || s.UploadedBy == userId.Value))
            return true;

        var facilityIds = scopes
            .Where(s => s.FacilityId.HasValue)
            .Select(s => s.FacilityId!.Value)
            .Distinct()
            .ToList();
        if (facilityIds.Count == 0)
            return false;

        var now = DateTimeOffset.UtcNow;
        return await _dbContext.StaffFacilityAssignments
            .AsNoTracking()
            .AnyAsync(
                sfa => sfa.EmployeeId == userId.Value
                    && facilityIds.Contains(sfa.FacilityId)
                    && sfa.StartsAt <= now
                    && (sfa.EndsAt == null || sfa.EndsAt > now),
                cancellationToken);
    }
}
