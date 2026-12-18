using SelfStorageSystem.Application.Settings;
using Xunit;

namespace SelfStorageSystem.Tests;

public class MailSettingsTests
{
    [Theory]
    [InlineData("", "team@example.test", "abcd efgh ijkl mnop")]
    [InlineData("   ", "team@example.test", "abcd efgh ijkl mnop")]
    [InlineData("smtp.gmail.com", "", "abcd efgh ijkl mnop")]
    [InlineData("smtp.gmail.com", "   ", "abcd efgh ijkl mnop")]
    [InlineData("smtp.gmail.com", "team@example.test", "")]
    [InlineData("smtp.gmail.com", "team@example.test", "   ")]
    [InlineData("smtp.gmail.com", "<email-gui>", "<app-password>")]
    [InlineData("smtp.gmail.com", "<email-gui>", "abcd efgh ijkl mnop")]
    [InlineData("smtp.gmail.com", "team@example.test", "<app-password>")]
    [InlineData("<smtp-host>", "team@example.test", "abcd efgh ijkl mnop")]
    [InlineData("smtp.gmail.com", "team@example.test", "__SET_ME__")]
    [InlineData("smtp.gmail.com", "x__SET_y@example.test", "abcd efgh ijkl mnop")]
    [InlineData("smtp.gmail.com", "team@example.test", "CHANGE_ME")]
    [InlineData("smtp.gmail.com", "team@example.test", "change_me_later")]
    [InlineData("smtp.gmail.com", "team@example.test", "GENERATED_BY_SETUP_SCRIPT")]
    public void HasSmtpCredentials_PlaceholderOrEmptyValue_ReturnsFalse(string host, string username, string password)
    {
        var settings = new MailSettings { Host = host, Username = username, Password = password };

        Assert.False(settings.HasSmtpCredentials());
    }

    [Fact]
    public void HasSmtpCredentials_RealValues_ReturnsTrue()
    {
        var settings = new MailSettings
        {
            Host = "smtp.gmail.com",
            Username = "team@example.test",
            Password = "abcd efgh ijkl mnop"
        };

        Assert.True(settings.HasSmtpCredentials());
    }
}
