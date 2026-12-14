using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

public class EmailServiceTests
{
    private sealed class StubHostEnvironment(string envName) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = envName;
        public string ApplicationName { get; set; } = "SelfStorageSystem";
        public string ContentRootPath { get; set; } = string.Empty;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    [Theory]
    [InlineData("smtp.gmail.com", "<email-gui>", "<app-password>")]
    [InlineData("smtp.gmail.com", "team@example.com", "CHANGE_ME")]
    [InlineData("", "team@example.com", "secret")]
    public async Task SendOtpEmailAsync_PlaceholderOrMissingSmtp_SkipsInDevelopmentAndThrowsInProduction(
        string host, string username, string password)
    {
        var opts = Options.Create(new MailSettings
        {
            Host = host,
            Port = 587,
            SenderEmail = username,
            SenderName = "GoBox Self Storage",
            Username = username,
            Password = password,
            EnableSsl = true
        });

        var devService = new EmailService(opts, NullLogger<EmailService>.Instance, new StubHostEnvironment(Environments.Development));
        await devService.SendOtpEmailAsync("user@example.com", "User", "123456", 5);

        var prodService = new EmailService(opts, NullLogger<EmailService>.Instance, new StubHostEnvironment(Environments.Production));
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            prodService.SendOtpEmailAsync("user@example.com", "User", "123456", 5));
    }
}
