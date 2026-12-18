using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Controllers;
using Xunit;

namespace SelfStorageSystem.Tests;

public class AuthControllerDevOtpTests
{
    private const string Email = "user@example.test";
    private const string Otp = "123456";

    private sealed class StubHostEnvironment(string envName) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = envName;
        public string ApplicationName { get; set; } = "SelfStorageSystem";
        public string ContentRootPath { get; set; } = string.Empty;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private static AuthController CreateController(string environment, string username, string password)
    {
        var authService = new Mock<IAuthService>();
        authService.Setup(s => s.RegisterAsync(It.IsAny<RegisterRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("Registered.");
        authService.Setup(s => s.ResendOtpAsync(It.IsAny<ResendOtpRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("Resent.");

        var otpService = new Mock<IOtpService>();
        otpService.Setup(s => s.PeekOtp(Email)).Returns(Otp);

        var mail = new MailSettings { Host = "smtp.gmail.com", Username = username, Password = password };

        return new AuthController(
            authService.Object,
            NullLogger<AuthController>.Instance,
            Options.Create(new OtpSettings()),
            otpService.Object,
            Options.Create(mail),
            new StubHostEnvironment(environment));
    }

    private static string? RegisterDevOtp(AuthController controller, out ApiResponse<object> body)
    {
        var result = controller.Register(new RegisterRequest { Email = Email }, CancellationToken.None).GetAwaiter().GetResult();
        body = Assert.IsAssignableFrom<ApiResponse<object>>(Assert.IsType<OkObjectResult>(result).Value);
        if (body.Data is null) return null;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(body.Data));
        return doc.RootElement.TryGetProperty("devOtpCode", out var v) ? v.GetString() : null;
    }

    private static string? ResendDevOtp(AuthController controller)
    {
        var result = controller.ResendOtp(new ResendOtpRequest { Email = Email }, CancellationToken.None).GetAwaiter().GetResult();
        var body = Assert.IsAssignableFrom<ApiResponse<ResendOtpResponse>>(Assert.IsType<OkObjectResult>(result).Value);
        return body.Data!.DevOtpCode;
    }

    [Theory]
    [InlineData("<email-gui>", "<app-password>")]
    [InlineData("", "")]
    [InlineData("   ", "   ")]
    public void Register_DevelopmentWithMissingOrSampleSmtp_ReturnsDevOtpCode(string username, string password)
    {
        var controller = CreateController(Environments.Development, username, password);

        Assert.Equal(Otp, RegisterDevOtp(controller, out _));
    }

    [Theory]
    [InlineData("<email-gui>", "<app-password>")]
    [InlineData("", "")]
    [InlineData("   ", "   ")]
    public void ResendOtp_DevelopmentWithMissingOrSampleSmtp_ReturnsDevOtpCode(string username, string password)
    {
        var controller = CreateController(Environments.Development, username, password);

        Assert.Equal(Otp, ResendDevOtp(controller));
    }

    [Fact]
    public void Register_DevelopmentWithRealSmtp_OmitsDevOtpCode()
    {
        var controller = CreateController(Environments.Development, "team@example.test", "abcd efgh ijkl mnop");

        Assert.Null(RegisterDevOtp(controller, out var body));
        Assert.Null(body.Data);
    }

    [Fact]
    public void ResendOtp_DevelopmentWithRealSmtp_OmitsDevOtpCode()
    {
        var controller = CreateController(Environments.Development, "team@example.test", "abcd efgh ijkl mnop");

        Assert.Null(ResendDevOtp(controller));
    }

    [Fact]
    public void Register_ProductionWithSampleSmtp_OmitsDevOtpCode()
    {
        var controller = CreateController(Environments.Production, "<email-gui>", "<app-password>");

        Assert.Null(RegisterDevOtp(controller, out var body));
        Assert.Null(body.Data);
    }

    [Fact]
    public void ResendOtp_ProductionWithSampleSmtp_OmitsDevOtpCode()
    {
        var controller = CreateController(Environments.Production, "<email-gui>", "<app-password>");

        Assert.Null(ResendDevOtp(controller));
    }
}
