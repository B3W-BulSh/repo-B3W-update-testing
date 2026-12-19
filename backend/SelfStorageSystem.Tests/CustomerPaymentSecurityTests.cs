using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Payments;
using SelfStorageSystem.Controllers;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

public class CustomerPaymentSecurityTests
{
    private static SelfStorageDbContext CreateInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(databaseName: $"PaymentSecDb_{Guid.NewGuid()}")
            .Options;
        return new SelfStorageDbContext(options);
    }

    [Fact]
    public async Task SePayWebhook_UnconfiguredApiKey_ReturnsServiceUnavailable503()
    {
        // Arrange
        var paymentServiceMock = new Mock<ICustomerPaymentService>();
        var settings = Options.Create(new PaymentSettings
        {
            SePay = new SePayConfig { ApiKey = "" } // Empty / Unconfigured
        });

        var controller = new WebhooksV1Controller(
            paymentServiceMock.Object,
            settings,
            NullLogger<WebhooksV1Controller>.Instance)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext()
            }
        };

        var payload = new SePayWebhookPayload
        {
            Id = 1234,
            Content = "DH100 Payment",
            TransferAmount = 100000m
        };

        // Act
        var result = await controller.SePayWebhook(payload, CancellationToken.None);

        // Assert: Fail-Closed 503 Service Unavailable with standard ApiResponse
        var objectResult = Assert.IsType<ObjectResult>(result);
        Assert.Equal(StatusCodes.Status503ServiceUnavailable, objectResult.StatusCode);
        var body = Assert.IsType<ApiResponse>(objectResult.Value);
        Assert.False(body.Success);
        Assert.Equal("Payment.WebhookNotConfigured", body.ErrorCode);
    }

    [Fact]
    public async Task SePayWebhook_InvalidApiKey_ReturnsUnauthorized401()
    {
        // Arrange
        var paymentServiceMock = new Mock<ICustomerPaymentService>();
        var settings = Options.Create(new PaymentSettings
        {
            SePay = new SePayConfig { ApiKey = "SecretKey123" }
        });

        var httpContext = new DefaultHttpContext();
        httpContext.Request.Headers["X-Api-Key"] = "WrongKey";

        var controller = new WebhooksV1Controller(
            paymentServiceMock.Object,
            settings,
            NullLogger<WebhooksV1Controller>.Instance)
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };

        var payload = new SePayWebhookPayload
        {
            Id = 1235,
            Content = "DH100 Payment",
            TransferAmount = 100000m
        };

        // Act
        var result = await controller.SePayWebhook(payload, CancellationToken.None);

        // Assert: 401 Unauthorized with standard ApiResponse
        var unauthorizedResult = Assert.IsType<UnauthorizedObjectResult>(result);
        var body = Assert.IsType<ApiResponse>(unauthorizedResult.Value);
        Assert.False(body.Success);
        Assert.Equal("Payment.InvalidWebhookApiKey", body.ErrorCode);
    }

    [Fact]
    public async Task SePayWebhook_ValidApiKey_ProcessesSuccessfully()
    {
        // Arrange
        var paymentServiceMock = new Mock<ICustomerPaymentService>();
        paymentServiceMock.Setup(s => s.ProcessSePayWebhookWithResultAsync(It.IsAny<SePayWebhookPayload>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new SePayWebhookResultDto { Processed = true, Action = "paid" });

        var settings = Options.Create(new PaymentSettings
        {
            SePay = new SePayConfig { ApiKey = "SecretKey123" }
        });

        var httpContext = new DefaultHttpContext();
        httpContext.Request.Headers["Authorization"] = "Bearer SecretKey123";

        var controller = new WebhooksV1Controller(
            paymentServiceMock.Object,
            settings,
            NullLogger<WebhooksV1Controller>.Instance)
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };

        var payload = new SePayWebhookPayload
        {
            Id = 1236,
            Content = "DH100 Payment",
            TransferAmount = 100000m
        };

        // Act
        var result = await controller.SePayWebhook(payload, CancellationToken.None);

        // Assert: 200 OK with standard ApiResponse<SePayWebhookResultDto>
        var okResult = Assert.IsType<OkObjectResult>(result);
        var body = Assert.IsType<ApiResponse<SePayWebhookResultDto>>(okResult.Value);
        Assert.True(body.Success);
        Assert.NotNull(body.Data);
        Assert.True(body.Data!.Processed);
        Assert.Equal("paid", body.Data.Action);
    }

    [Fact]
    public async Task LegacySePayWebhookRoute_Returns404NotFound()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        using var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/customer/payments/sepay-webhook", new SePayWebhookPayload
        {
            Id = 1237,
            Content = "DH100 Payment",
            TransferAmount = 100000m
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task SePayWebhook_AmbiguousInvoiceWithoutIdentifier_ReturnsFalseAndDoesNotMatch()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        var user = new User { Id = 1, Email = "victim@test.com", PasswordHash = "hash", Status = "active" };
        var customer = new CustomerProfile { UserId = 1, FullName = "Victim Customer", IdentityNumber = "001" };
        var invoice = new Invoice
        {
            Id = 555,
            InvoiceNo = "INV-202610-000555",
            CustomerId = 1,
            TotalAmount = 500000m,
            PaidAmount = 0m,
            Currency = PaymentConstants.CurrencyVnd,
            Status = InvoiceStatusConstants.Open,
            DueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5))
        };
        dbContext.Users.Add(user);
        dbContext.CustomerProfiles.Add(customer);
        dbContext.Invoices.Add(invoice);
        await dbContext.SaveChangesAsync();

        var paymentService = new CustomerPaymentService(
            dbContext,
            Mock.Of<IEmailService>(),
            Options.Create(new PaymentSettings
            {
                SePay = new SePayConfig { ApiKey = "Secret123", InvoicePrefix = "DH" }
            }),
            NullLogger<CustomerPaymentService>.Instance);

        // Act: Webhook received transfer of exactly 500,000 VND but memo has NO invoice/reservation/renewal ID
        var payload = new SePayWebhookPayload
        {
            Id = 8888,
            Content = "Tien an trua Nguyen Van B", // Random memo without identifiers
            TransferAmount = 500000m
        };

        var result = await paymentService.ProcessSePayWebhookAsync(payload);

        // Assert: Must return false and NOT touch victim's open invoice
        Assert.False(result);
        var unchangedInvoice = await dbContext.Invoices.FindAsync(555L);
        Assert.NotNull(unchangedInvoice);
        Assert.Equal(0m, unchangedInvoice.PaidAmount);
        Assert.Equal(InvoiceStatusConstants.Open, unchangedInvoice.Status);
    }

    [Fact]
    public void PinProtectionHelper_EncryptAndDecrypt_RoundTripSuccess()
    {
        // Arrange
        var originalPin = "839201";

        // Act
        var encrypted = PinProtectionHelper.Encrypt(originalPin);
        var decrypted = PinProtectionHelper.Decrypt(encrypted);

        // Assert
        Assert.StartsWith("ENC:", encrypted);
        Assert.NotEqual(originalPin, encrypted);
        Assert.Equal(originalPin, decrypted);
    }

    [Fact]
    public void PinProtectionHelper_DecryptLegacyPlaintext_ReturnsUnchanged()
    {
        // Arrange
        var legacyPin = "654321";

        // Act
        var decrypted = PinProtectionHelper.Decrypt(legacyPin);

        // Assert
        Assert.Equal(legacyPin, decrypted);
    }

    [Fact]
    public void PinProtectionHelper_DecryptCrossKeyCiphertext_SuccessfullyDecryptsToSixDigits()
    {
        // Arrange: Ciphertext encrypted with primary fallback key
        var cipherFromImage = "ENC:sWyFCOdGrcmSkmh48d4ddvYU/Yt1ZMPWOXnKNK6OvRE=";

        // Act
        var decrypted = PinProtectionHelper.Decrypt(cipherFromImage);

        // Assert
        Assert.Equal("123123", decrypted);
    }

    [Theory]
    [InlineData("Thanh toan INV-1")]
    [InlineData("Thanh toan INV-1000")]
    [InlineData("Dat cho RSV-1")]
    [InlineData("Dat cho RSV-1000")]
    public async Task SePayWebhook_SubstringInvoiceOrReservationCode_DoesNotMatchDifferentRecord(string memo)
    {
        using var dbContext = CreateInMemoryDbContext();
        var user = new User { Id = 1, Email = "customer@test.com", PasswordHash = "hash", Status = "active" };
        var customer = new CustomerProfile { UserId = 1, FullName = "Customer", IdentityNumber = "001" };
        var rsv10 = new Reservation
        {
            Id = 10, FacilityId = 1, UnitTypeId = 1, FacilityRateId = 1, CustomerId = 1,
            ReservationCode = "RSV-10", Status = ReservationStatusConstants.AwaitingDeposit,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow), EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(1)),
            HoldUntil = DateTimeOffset.UtcNow.AddMinutes(30)
        };
        var rsv100 = new Reservation
        {
            Id = 100, FacilityId = 1, UnitTypeId = 1, FacilityRateId = 1, CustomerId = 1,
            ReservationCode = "RSV-100", Status = ReservationStatusConstants.AwaitingDeposit,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow), EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(1)),
            HoldUntil = DateTimeOffset.UtcNow.AddMinutes(30)
        };
        dbContext.Users.Add(user);
        dbContext.CustomerProfiles.Add(customer);
        dbContext.Reservations.AddRange(rsv10, rsv100);
        dbContext.Invoices.AddRange(
            new Invoice
            {
                Id = 10, InvoiceNo = "INV-10", CustomerId = 1, ReservationId = 10, Reservation = rsv10,
                TotalAmount = 500000m, PaidAmount = 0m, Currency = PaymentConstants.CurrencyVnd,
                Status = InvoiceStatusConstants.Open, DueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5))
            },
            new Invoice
            {
                Id = 100, InvoiceNo = "INV-100", CustomerId = 1, ReservationId = 100, Reservation = rsv100,
                TotalAmount = 500000m, PaidAmount = 0m, Currency = PaymentConstants.CurrencyVnd,
                Status = InvoiceStatusConstants.Open, DueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5))
            });
        await dbContext.SaveChangesAsync();

        var paymentService = new CustomerPaymentService(
            dbContext,
            Mock.Of<IEmailService>(),
            Options.Create(new PaymentSettings { SePay = new SePayConfig { ApiKey = "Secret123", InvoicePrefix = "DH" } }),
            NullLogger<CustomerPaymentService>.Instance);

        var result = await paymentService.ProcessSePayWebhookWithResultAsync(new SePayWebhookPayload
        {
            Id = 9001,
            Content = memo,
            TransferAmount = 500000m,
            TransferType = "in"
        });

        Assert.False(result.Processed);
        Assert.Equal("unmatched_ignored", result.Action);
        Assert.All(await dbContext.Invoices.ToListAsync(), i =>
        {
            Assert.Equal(0m, i.PaidAmount);
            Assert.Equal(InvoiceStatusConstants.Open, i.Status);
        });
    }

    [Fact]
    public async Task SePayWebhook_ExactInvoiceAndReservationCodes_MatchCaseInsensitively()
    {
        using var dbContext = CreateInMemoryDbContext();
        var user = new User { Id = 1, Email = "customer@test.com", PasswordHash = "hash", Status = "active" };
        var customer = new CustomerProfile { UserId = 1, FullName = "Customer", IdentityNumber = "001" };
        var rsv10 = new Reservation
        {
            Id = 10, FacilityId = 1, UnitTypeId = 1, FacilityRateId = 1, CustomerId = 1,
            ReservationCode = "RSV-10", Status = ReservationStatusConstants.AwaitingDeposit,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow), EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(1)),
            HoldUntil = DateTimeOffset.UtcNow.AddMinutes(30)
        };
        var rsv100 = new Reservation
        {
            Id = 100, FacilityId = 1, UnitTypeId = 1, FacilityRateId = 1, CustomerId = 1,
            ReservationCode = "RSV-100", Status = ReservationStatusConstants.AwaitingDeposit,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow), EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(1)),
            HoldUntil = DateTimeOffset.UtcNow.AddMinutes(30)
        };
        dbContext.Users.Add(user);
        dbContext.CustomerProfiles.Add(customer);
        dbContext.Reservations.AddRange(rsv10, rsv100);
        dbContext.Invoices.AddRange(
            new Invoice
            {
                Id = 10, InvoiceNo = "INV-10", CustomerId = 1, ReservationId = 10, Reservation = rsv10,
                TotalAmount = 500000m, PaidAmount = 0m, Currency = PaymentConstants.CurrencyVnd,
                Status = InvoiceStatusConstants.Open, DueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5))
            },
            new Invoice
            {
                Id = 100, InvoiceNo = "INV-100", CustomerId = 1, ReservationId = 100, Reservation = rsv100,
                TotalAmount = 500000m, PaidAmount = 0m, Currency = PaymentConstants.CurrencyVnd,
                Status = InvoiceStatusConstants.Open, DueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5))
            });
        await dbContext.SaveChangesAsync();

        var paymentService = new CustomerPaymentService(
            dbContext,
            Mock.Of<IEmailService>(),
            Options.Create(new PaymentSettings { SePay = new SePayConfig { ApiKey = "Secret123", InvoicePrefix = "DH" } }),
            NullLogger<CustomerPaymentService>.Instance);

        var invResult = await paymentService.ProcessSePayWebhookWithResultAsync(new SePayWebhookPayload
        {
            Id = 9002,
            ReferenceCode = "FT-EXACT-INV",
            Content = "thanh toan inv-10",
            TransferAmount = 500000m,
            TransferType = "in"
        });
        var rsvResult = await paymentService.ProcessSePayWebhookWithResultAsync(new SePayWebhookPayload
        {
            Id = 9003,
            ReferenceCode = "FT-EXACT-RSV",
            Content = "dat cho rsv-100",
            TransferAmount = 500000m,
            TransferType = "in"
        });

        Assert.True(invResult.Processed);
        Assert.Equal(10L, invResult.InvoiceId);
        Assert.True(rsvResult.Processed);
        Assert.Equal(100L, rsvResult.InvoiceId);
    }

    [Fact]
    public async Task SePayWebhook_WithoutIdOrReferenceCode_UsesDeterministicSha256EventId()
    {
        using var dbContext = CreateInMemoryDbContext();
        var user = new User { Id = 1, Email = "customer@test.com", PasswordHash = "hash", Status = "active" };
        var customer = new CustomerProfile { UserId = 1, FullName = "Customer", IdentityNumber = "001" };
        dbContext.Users.Add(user);
        dbContext.CustomerProfiles.Add(customer);
        dbContext.Invoices.Add(new Invoice
        {
            Id = 77, InvoiceNo = "INV-SHA256-77", CustomerId = 1,
            TotalAmount = 500000m, PaidAmount = 0m, Currency = PaymentConstants.CurrencyVnd,
            Status = InvoiceStatusConstants.Open, DueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5))
        });
        await dbContext.SaveChangesAsync();

        var options = Options.Create(new PaymentSettings { SePay = new SePayConfig { ApiKey = "Secret123", InvoicePrefix = "DH" } });
        var payload = new SePayWebhookPayload
        {
            Id = 0,
            ReferenceCode = "",
            Gateway = "MBBank",
            AccountNumber = "0123456789",
            TransactionDate = "2026-12-03 10:00:00",
            TransferAmount = 500000m,
            TransferType = "in",
            Content = "Thanh toan INV-SHA256-77"
        };

        var firstService = new CustomerPaymentService(dbContext, Mock.Of<IEmailService>(), options, NullLogger<CustomerPaymentService>.Instance);
        var first = await firstService.ProcessSePayWebhookWithResultAsync(payload);

        var secondService = new CustomerPaymentService(dbContext, Mock.Of<IEmailService>(), options, NullLogger<CustomerPaymentService>.Instance);
        var second = await secondService.ProcessSePayWebhookWithResultAsync(payload);

        Assert.True(first.Processed);
        Assert.True(second.Processed);
        Assert.Equal("duplicate_ignored", second.Action);

        var evt = Assert.Single(await dbContext.IntegrationEvents.ToListAsync());
        Assert.StartsWith("SHA256:", evt.ExternalEventId, StringComparison.Ordinal);
        Assert.Equal(71, evt.ExternalEventId.Length);
        Assert.Single(await dbContext.Payments.ToListAsync());
    }
}
