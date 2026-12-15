using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Customer.Reservations;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Contracts.Staff;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

public class CheckInAppointmentTests
{
    private static SelfStorageDbContext CreateDb()
    {
        var opts = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new SelfStorageDbContext(opts);
    }

    private static async Task SeedBasicFacilityAsync(SelfStorageDbContext db, TimeOnly? open = null, TimeOnly? close = null)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var custUser = new User { Id = 10, Email = "c199@test.local", PhoneNumber = "0901000199", PasswordHash = "h", Status = "active" };
        db.CustomerProfiles.Add(new CustomerProfile { UserId = 10, FullName = "Customer 199", User = custUser });

        db.Facilities.Add(new Facility
        {
            Id = 1, Code = "HCM-TD", Name = "Thu Duc", AddressLine = "Thu Duc", City = "HCM",
            Timezone = "Asia/Ho_Chi_Minh", Status = "active",
            OpeningTime = open ?? new TimeOnly(8, 0),
            ClosingTime = close ?? new TimeOnly(20, 0)
        });
        db.UnitTypes.Add(new UnitType { Id = 9, Code = "STD-S", Name = "Small", IsActive = true, IsBookable = true });
        db.FacilityRates.Add(new FacilityRate
        {
            Id = 1, FacilityId = 1, UnitTypeId = 9,
            MonthlyRate = 2000m, DepositAmount = 2000m, BookingFee = 1000m,
            ValidFrom = today.AddDays(-10)
        });
        db.StorageUnits.Add(new StorageUnit
        {
            Id = 101, FacilityId = 1, UnitTypeId = 9, UnitCode = "TD-S-01",
            PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = true
        });
        await db.SaveChangesAsync();
    }

    [Theory]
    [InlineData(null, "09:00")]
    [InlineData("", "09:00")]
    [InlineData("14:30", "14:30")]
    public async Task CreateReservationAsync_CreatesCheckInAppointment_WithDefaultOrSpecifiedArrivalTime(string? requestedTime, string expectedTime)
    {
        await using var db = CreateDb();
        await SeedBasicFacilityAsync(db);

        var service = new CustomerReservationService(
            db, Options.Create(new ReservationSettings()), NullLogger<CustomerReservationService>.Instance);

        var startDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(2));
        var res = await service.CreateReservationAsync(10, new CreateReservationRequest
        {
            FacilityId = 1,
            UnitTypeId = 9,
            StartDate = startDate,
            DurationMonths = 1,
            ArrivalTime = requestedTime,
            GoodsCategories = new() { "household" }
        });

        Assert.Equal(expectedTime, res.ExpectedArrivalTime);
        Assert.NotNull(res.AppointmentStartsAt);

        var appt = await db.Appointments.SingleAsync(a => a.ReservationId == res.ReservationId);
        Assert.Equal(CheckInAppointmentHelper.AppointmentTypeCheckIn, appt.AppointmentType);
        Assert.Equal(CheckInAppointmentHelper.StatusScheduled, appt.Status);
        Assert.Equal(1L, appt.FacilityId);
        Assert.Null(appt.AgreementId);
        Assert.Equal(TimeSpan.FromHours(1), appt.EndsAt - appt.StartsAt);
        Assert.Equal(TimeSpan.FromHours(7), appt.StartsAt.Offset);

        var detail = await service.GetReservationDetailAsync(10, res.ReservationId);
        Assert.Equal(expectedTime, detail.ExpectedArrivalTime);
    }

    [Theory]
    [InlineData("07:30")] // before 08:00 open
    [InlineData("19:30")] // after 19:00 (1h before 20:00 close)
    [InlineData("invalid")]
    public async Task CreateReservationAsync_InvalidOrOutOfHoursArrivalTime_ThrowsValidationException(string badTime)
    {
        await using var db = CreateDb();
        await SeedBasicFacilityAsync(db, open: new TimeOnly(8, 0), close: new TimeOnly(20, 0));

        var service = new CustomerReservationService(
            db, Options.Create(new ReservationSettings()), NullLogger<CustomerReservationService>.Instance);

        await Assert.ThrowsAsync<AppValidationException>(() => service.CreateReservationAsync(10, new CreateReservationRequest
        {
            FacilityId = 1,
            UnitTypeId = 9,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(2)),
            DurationMonths = 1,
            ArrivalTime = badTime,
            GoodsCategories = new() { "household" }
        }));

        Assert.Empty(await db.Appointments.ToListAsync());
    }

    [Fact]
    public async Task AssignStaffAndCompleteCheckIn_UpdatesAppointmentAssignedStaffAndCompletedStatus()
    {
        await using var db = CreateDb();
        await SeedBasicFacilityAsync(db);

        var now = DateTimeOffset.UtcNow;
        var staffUser = new User { Id = 20, Email = "staff20@test.local", PasswordHash = "h", Status = "active" };
        db.EmployeeProfiles.Add(new EmployeeProfile { UserId = 20, EmployeeCode = "EMP-20", FullName = "Staff 20", EmploymentStatus = "active", User = staffUser });
        db.StaffFacilityAssignments.Add(new StaffFacilityAssignment
        {
            Id = 1, EmployeeId = 20, FacilityId = 1, AssignmentRole = RoleConstants.FacilityStaff,
            StartsAt = now.AddDays(-5)
        });
        await db.SaveChangesAsync();

        var rsvService = new CustomerReservationService(
            db, Options.Create(new ReservationSettings()), NullLogger<CustomerReservationService>.Instance);
        var created = await rsvService.CreateReservationAsync(10, new CreateReservationRequest
        {
            FacilityId = 1,
            UnitTypeId = 9,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(1)),
            DurationMonths = 1,
            ArrivalTime = "10:00",
            GoodsCategories = new() { "household" }
        });

        // Confirm reservation (as payment would)
        var rsv = await db.Reservations.FindAsync(created.ReservationId);
        rsv!.Status = ReservationStatusConstants.Confirmed;
        rsv.ConfirmedAt = now;
        await db.SaveChangesAsync();

        var fmService = new FacilityManagerService(db, NullLogger<FacilityManagerService>.Instance);
        var appointment = await db.Appointments.SingleAsync(a => a.ReservationId == created.ReservationId);
        var assignment = await db.StaffFacilityAssignments.SingleAsync(a => a.EmployeeId == 20);
        var lateArrival = now.AddHours(-5);
        var expected = lateArrival.ToOffset(TimeSpan.FromHours(7)).ToString("HH:mm");

        async Task AssertRejectedAsync()
        {
            var error = await Assert.ThrowsAsync<AppValidationException>(() =>
                fmService.AssignCheckInStaffAsync(created.ReservationId,
                    new ManagerAssignCheckInStaffRequest(20, null), currentUserId: 1, isSystemAdmin: true));
            Assert.Equal("Manager.StaffUnavailableAtCheckIn", error.Error.Code);
            Assert.Null(rsv.AssignedStaffId);
            Assert.Null(appointment.AssignedStaffId);
            Assert.Empty(db.Notifications.Local.Where(n => n.TemplateCode == "checkin_assigned_staff"));
        }

        assignment.StartsAt = now.AddHours(1);
        await db.SaveChangesAsync();
        await AssertRejectedAsync();

        assignment.StartsAt = now.AddHours(-3);
        assignment.EndsAt = now;
        await db.SaveChangesAsync();
        await AssertRejectedAsync();

        assignment.EndsAt = null;
        staffUser.Status = "inactive";
        await db.SaveChangesAsync();
        await AssertRejectedAsync();

        // #211: joining after the expected time must not invalidate an active assignment.
        staffUser.Status = "active";
        assignment.StartsAt = now.AddHours(-2);
        appointment.StartsAt = lateArrival;
        appointment.EndsAt = appointment.StartsAt.AddHours(1);
        await db.SaveChangesAsync();
        await fmService.AssignCheckInStaffAsync(
            created.ReservationId,
            new ManagerAssignCheckInStaffRequest(20, "Prepare keys"),
            currentUserId: 1,
            isSystemAdmin: true);

        var apptAfterAssign = await db.Appointments.SingleAsync(a => a.ReservationId == created.ReservationId);
        Assert.Equal(20L, apptAfterAssign.AssignedStaffId);
        Assert.Equal(now.AddHours(-5), apptAfterAssign.StartsAt);


        var fmList = await fmService.GetFacilityCheckInsAsync(1, "confirmed", null, 1, isSystemAdmin: true);
        Assert.Equal(expected, Assert.Single(fmList).ExpectedArrivalTime);

        // Staff looks up check-in & completes check-in via legacy ConfirmQrActionAsync
        var staffService = new FacilityStaffService(db);

        var staffLookup = await staffService.LookupReservationsV1Async(20, 1, null, "confirmed");
        Assert.Equal(expected, Assert.Single(staffLookup).ExpectedArrivalTime);

        var qrVerify = await staffService.VerifyQrAsync(20, new StaffQrVerifyRequest(created.ReservationCode));
        Assert.Equal(expected, qrVerify.Reservation?.ExpectedArrivalTime);
        Assert.NotNull(qrVerify.Reservation?.AppointmentStartsAt);

        await staffService.ConfirmQrActionAsync(20, new StaffConfirmQrActionRequest(
            ActionType: StaffActionConstants.ConfirmCheckIn,
            ReservationId: created.ReservationId,
            UnitId: created.UnitId));

        var apptAfterCheckIn = await db.Appointments.SingleAsync(a => a.ReservationId == created.ReservationId);
        Assert.Equal(CheckInAppointmentHelper.StatusCompleted, apptAfterCheckIn.Status);
    }

    [Fact]
    public async Task CancelReservationAsync_MarksCheckInAppointmentCancelled()
    {
        await using var db = CreateDb();
        await SeedBasicFacilityAsync(db);

        var rsvService = new CustomerReservationService(
            db, Options.Create(new ReservationSettings()), NullLogger<CustomerReservationService>.Instance);
        var created = await rsvService.CreateReservationAsync(10, new CreateReservationRequest
        {
            FacilityId = 1,
            UnitTypeId = 9,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(3)),
            DurationMonths = 1,
            ArrivalTime = "11:00",
            GoodsCategories = new() { "household" }
        });

        await rsvService.CancelReservationAsync(10, created.ReservationId, "Changed plans");

        var appt = await db.Appointments.SingleAsync(a => a.ReservationId == created.ReservationId);
        Assert.Equal(CheckInAppointmentHelper.StatusCancelled, appt.Status);
    }
}
