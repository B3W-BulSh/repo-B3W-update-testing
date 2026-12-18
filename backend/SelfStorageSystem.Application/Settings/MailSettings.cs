namespace SelfStorageSystem.Application.Settings;

public class MailSettings
{
    public const string SectionName = "MailSettings";

    public string Host { get; set; } = "smtp.gmail.com";
    public int Port { get; set; } = 587;
    public string SenderEmail { get; set; } = string.Empty;
    public string SenderName { get; set; } = "Self Storage System";
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public bool EnableSsl { get; set; } = true;

    /// <summary>
    /// False for empty values, <c>&lt;...&gt;</c> placeholders and setup-script markers
    /// (<c>__SET_</c>, <c>CHANGE_ME</c>, <c>GENERATED_BY_SETUP_SCRIPT</c>).
    /// </summary>
    public static bool IsConfiguredValue(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return false;
        var trimmed = value.Trim();
        if (trimmed.StartsWith('<') && trimmed.EndsWith('>')) return false;
        if (trimmed.Contains("__SET_", StringComparison.OrdinalIgnoreCase)
            || trimmed.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase)
            || trimmed.Contains("GENERATED_BY_SETUP_SCRIPT", StringComparison.OrdinalIgnoreCase))
            return false;
        return true;
    }

    /// <summary>True only when Host, Username and Password all hold real (non-placeholder) values.</summary>
    public bool HasSmtpCredentials() =>
        IsConfiguredValue(Host) &&
        IsConfiguredValue(Username) &&
        IsConfiguredValue(Password);
}
