using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Staff;
using SelfStorageSystem.Domain.Common;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Common;

namespace SelfStorageSystem.Infrastructure.Services;

public partial class FacilityStaffService
{
    private readonly TimeProvider _clock;
    private static readonly Error InvalidCode = Error.Validation("CheckIn.InvalidCode",
        "Mã không đúng, đã dùng hoặc hết hạn. Vui lòng kiểm tra đơn và lấy mã mới.");
    private static readonly Error CodeLocked = Error.TooManyRequests("CheckIn.Locked",
        "Đã nhập sai 5 lần. Vui lòng yêu cầu khách lấy mã mới.");

    private static byte[] Digest(CheckInCode row, string secret) =>
        Rfc2898DeriveBytes.Pbkdf2(secret, row.Revision.ToByteArray(), 100_000, HashAlgorithmName.SHA256, 32);

    public async Task<CheckInCodeResponse> IssueCheckInCodeAsync(long customerId, long reservationId, CancellationToken ct)
    {
        var r = await _dbContext.Reservations.AsNoTracking().Include(x => x.Customer).Include(x => x.RentalAgreement)
            .SingleOrDefaultAsync(x => x.Id == reservationId && x.CustomerId == customerId, ct)
            ?? throw AppException.FromError(StaffErrors.ReservationNotFound);
        await EnsurePaidHandoverAsync(r, ct);
        var row = await _dbContext.CheckInCodes.SingleOrDefaultAsync(c => c.ReservationId == reservationId, ct);
        if (row == null)
        {
            row = new CheckInCode { ReservationId = reservationId };
            _dbContext.CheckInCodes.Add(row);
        }
        var code = RandomNumberGenerator.GetString("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8);
        row.Revision = Guid.NewGuid();
        row.Digest = Digest(row, code);
        row.VerifiedBy = null;
        row.Failures = 0;
        row.ExpiresAt = _clock.GetUtcNow().AddMinutes(5);
        try { await _dbContext.SaveChangesAsync(ct); }
        catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException ||
            ex.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        {
            throw AppException.FromError(Error.Conflict("CheckIn.Reissued", "Mã đã thay đổi. Vui lòng lấy lại mã."));
        }
        return new(code, row.ExpiresAt);
    }

    private async Task EnsurePaidHandoverAsync(Reservation r, CancellationToken ct)
    {
        if (r.Status != ReservationStatusConstants.Confirmed ||
            r.RentalAgreement is not { Status: RentalAgreementStatusConstants.Draft, CheckedInAt: null } ||
            !await _dbContext.Invoices.AnyAsync(i => i.ReservationId == r.Id && i.CustomerId == r.CustomerId &&
                i.Status == InvoiceStatusConstants.Paid, ct))
            throw AppException.FromError(StaffErrors.ReservationNotConfirmed);
        if ((r.Customer.IdentityNumber?.Trim().Length ?? 0) <= 4)
            throw AppException.FromError(Error.Validation("CheckIn.MissingIdentity",
                "Hồ sơ thiếu số giấy tờ. Vui lòng xác minh trực tiếp tại quầy."));
    }

    private static DateOnly GetEffectiveCheckInDate(Reservation r, TimeZoneInfo tz)
    {
        var appt = r.Appointments
            .Where(a => a.AppointmentType == CheckInAppointmentHelper.AppointmentTypeCheckIn &&
                        a.Status == CheckInAppointmentHelper.StatusScheduled)
            .OrderByDescending(a => a.UpdatedAt)
            .ThenByDescending(a => a.Id)
            .FirstOrDefault();
        if (appt == null) return r.StartDate;
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(appt.StartsAt, tz).DateTime);
    }

    private static void EnsureHandoverTime(Reservation r, DateTimeOffset now)
    {
        var tz = TimeZoneHelper.ResolveTimeZone(r.Facility.Timezone);
        var local = TimeZoneInfo.ConvertTime(now, tz).DateTime;
        var time = TimeOnly.FromDateTime(local);
        var open = r.Facility.OpeningTime ?? CheckInAppointmentHelper.DefaultOpeningTime;
        var close = r.Facility.ClosingTime ?? CheckInAppointmentHelper.DefaultClosingTime;
        var effectiveDate = GetEffectiveCheckInDate(r, tz);
        if (DateOnly.FromDateTime(local) != effectiveDate || (open != close && !time.IsBetween(open, close)))
            throw AppException.FromError(Error.Validation("CheckIn.OutsideHours",
                $"Chỉ bàn giao ngày {effectiveDate:dd/MM/yyyy} trong giờ mở cửa của cơ sở ({open:HH:mm} – {close:HH:mm})."));
    }

    // Bind proof to the exact customer profile reviewed by the employee.
    private static string Proof(Reservation r, long staffId, string token) =>
        $"{r.Id}|{r.FacilityId}|{staffId}|{r.CustomerId}|{r.Customer.IdentityNumber}|{r.Customer.FullName}|{token}";

    public async Task<VerifiedCheckInIdentity> VerifyCheckInCodeAsync(long employeeId, VerifyCheckInCodeRequest request, CancellationToken ct)
    {
        var r = await _dbContext.Reservations.AsNoTracking().Include(x => x.Customer)
            .Include(x => x.Facility).Include(x => x.RentalAgreement).Include(x => x.Appointments)
            .SingleOrDefaultAsync(x => x.Id == request.ReservationId, ct)
            ?? throw AppException.FromError(StaffErrors.ReservationNotFound);
        await EnsureStrictFacilityAccessAsync(employeeId, r.FacilityId, ct);
        await EnsureAssignedCheckInStaffAsync(employeeId, r, ct);
        await EnsurePaidHandoverAsync(r, ct);
        var now = _clock.GetUtcNow();
        EnsureHandoverTime(r, now);
        var row = await _dbContext.CheckInCodes.SingleOrDefaultAsync(x => x.ReservationId == r.Id, ct);
        if (row == null)
            throw AppException.FromError(Error.Validation("CheckIn.NotIssued",
                $"Khách chưa lấy mã cho đơn {r.ReservationCode}. Vui lòng yêu cầu khách mở đúng đơn trong Kho của tôi."));
        if (row.VerifiedBy != null)
            throw AppException.FromError(Error.Validation("CheckIn.AlreadyUsed", "Mã đã được dùng. Vui lòng yêu cầu khách lấy mã mới."));
        if (row.ExpiresAt <= now)
            throw AppException.FromError(Error.Validation("CheckIn.Expired", "Mã đã hết hạn. Vui lòng yêu cầu khách lấy mã mới."));
        if (row.Failures >= 5) throw AppException.FromError(CodeLocked);

        var code = request.Code?.Trim().ToUpperInvariant();
        var valid = code?.Length == 8 && CryptographicOperations.FixedTimeEquals(row.Digest, Digest(row, code));
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        if (valid)
        {
            row.VerifiedBy = employeeId;
            row.Revision = Guid.NewGuid();
            row.Digest = Digest(row, Proof(r, employeeId, token));
            row.ExpiresAt = now.AddMinutes(15);
        }
        else row.Failures++;
        try { await _dbContext.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw AppException.FromError(InvalidCode); }
        if (!valid) throw AppException.FromError(row.Failures >= 5 ? CodeLocked : InvalidCode);
        return new(r.Customer.FullName, MaskIdentityNumber(r.Customer.IdentityNumber)!, token);
    }

    private async Task<string> ResolveDocumentAsync(Reservation r, long employeeId, IdentityVerificationInput input, CancellationToken ct)
    {
        var row = await _dbContext.CheckInCodes.SingleOrDefaultAsync(x => x.ReservationId == r.Id, ct);
        string number;
        if (input.VerificationToken is { } token)
        {
            await EnsurePaidHandoverAsync(r, ct);
            if (row == null || row.VerifiedBy != employeeId || row.ExpiresAt <= _clock.GetUtcNow() ||
                token.Length != 64 || !CryptographicOperations.FixedTimeEquals(row.Digest, Digest(row, Proof(r, employeeId, token))))
                throw AppException.FromError(InvalidCode);
            number = r.Customer.IdentityNumber!.Trim();
        }
        else
        {
            if (string.IsNullOrWhiteSpace(input.DocumentNumber) ||
                input.Method is not ("government_id" or "passport" or "digital_identity" or "manual"))
                throw AppException.FromError(StaffErrors.IdentityVerificationFailed);
            number = input.DocumentNumber.Trim();
        }
        // Consume in the handover transaction, even on manual fallback.
        if (row != null) _dbContext.CheckInCodes.Remove(row);
        return number;
    }
}
