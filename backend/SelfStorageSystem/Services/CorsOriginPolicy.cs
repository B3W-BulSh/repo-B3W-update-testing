using System.Text.RegularExpressions;
using SelfStorageSystem.Application.Settings;

namespace SelfStorageSystem.Services;

/// <summary>
/// Decides which browser origins may call the API with credentials (#168).
/// Exact origins come from CorsSettings:AllowedOrigins. Preview deployments can be allowed with
/// CorsSettings:AllowedOriginPatterns such as "https://selfstorage-*.vercel.app": one "*" inside the
/// first host label, after a non-empty prefix, matching letters, digits and "-" only (never a dot).
/// localhost and 127.0.0.1 are trusted only in Development.
/// </summary>
public sealed class CorsOriginPolicy
{
    private static readonly Regex PatternShape = new(
        @"^https://(?<prefix>[a-z0-9][a-z0-9-]*)\*(?<suffix>[a-z0-9-]*)(?<domain>(\.[a-z0-9-]+){2,})$",
        RegexOptions.CultureInvariant);

    private readonly HashSet<string> _origins;
    private readonly Regex[] _patterns;
    private readonly bool _allowLocalhost;

    public CorsOriginPolicy(CorsSettings settings, bool isDevelopment)
    {
        _origins = new HashSet<string>(
            (settings.AllowedOrigins ?? [])
                .Where(o => !string.IsNullOrWhiteSpace(o))
                .Select(o => o.Trim().TrimEnd('/')),
            StringComparer.OrdinalIgnoreCase);
        _patterns = (settings.AllowedOriginPatterns ?? [])
            .Where(p => !string.IsNullOrWhiteSpace(p))
            .Select(BuildPattern)
            .ToArray();
        _allowLocalhost = isDevelopment;

        if (!isDevelopment && _origins.Count == 0)
        {
            throw new InvalidOperationException("CORS AllowedOrigins must be configured for non-development environments.");
        }
    }

    public bool IsAllowed(string origin)
    {
        if (string.IsNullOrWhiteSpace(origin))
        {
            return false;
        }

        var normalized = origin.Trim().TrimEnd('/');
        if (_origins.Contains(normalized))
        {
            return true;
        }

        var lower = normalized.ToLowerInvariant();
        if (_patterns.Any(p => p.IsMatch(lower)))
        {
            return true;
        }

        return _allowLocalhost
            && Uri.TryCreate(normalized, UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
            && (uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
                || uri.Host.Equals("127.0.0.1", StringComparison.Ordinal));
    }

    private static Regex BuildPattern(string pattern)
    {
        var trimmed = pattern.Trim().TrimEnd('/').ToLowerInvariant();
        var match = PatternShape.Match(trimmed);
        if (!match.Success)
        {
            throw new InvalidOperationException(
                $"CORS AllowedOriginPatterns entry '{pattern}' is invalid. Use https://<prefix>*<suffix>.<domain>, " +
                "with exactly one '*' after a non-empty prefix in the first host label, e.g. https://selfstorage-*.vercel.app.");
        }

        return new Regex(
            "^https://" + Regex.Escape(match.Groups["prefix"].Value) + "[a-z0-9-]+"
            + Regex.Escape(match.Groups["suffix"].Value) + Regex.Escape(match.Groups["domain"].Value) + "$",
            RegexOptions.CultureInvariant);
    }
}
