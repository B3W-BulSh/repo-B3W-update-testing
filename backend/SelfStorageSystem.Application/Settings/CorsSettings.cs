namespace SelfStorageSystem.Application.Settings;

public class CorsSettings
{
    public const string SectionName = "CorsSettings";
    public const string PolicyName = "FrontendCorsPolicy";

    public string[] AllowedOrigins { get; set; } = [];

    /// <summary>
    /// Optional origin patterns for preview deployments, e.g. "https://selfstorage-*.vercel.app".
    /// Exactly one "*" after a non-empty prefix in the first host label; it never matches a dot.
    /// </summary>
    public string[] AllowedOriginPatterns { get; set; } = [];
}
