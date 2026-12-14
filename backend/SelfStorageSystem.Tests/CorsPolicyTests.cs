using System.Net.Http;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Moq;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Tests;

/// <summary>
/// #168: outside Development the API trusts only the origins in CorsSettings:AllowedOrigins
/// and the patterns in CorsSettings:AllowedOriginPatterns. No blanket *.vercel.app, no localhost.
/// </summary>
public class CorsPolicyTests
{
    private const string ConfiguredOrigin = "https://gobox.example.test";

    private sealed class CorsWebFactory : WebApplicationFactory<Program>
    {
        private readonly string _environment;
        private readonly string[] _patterns;
        private readonly string _dbName = $"Cors_{Guid.NewGuid():N}";

        public CorsWebFactory(string environment, params string[] patterns)
        {
            _environment = environment;
            _patterns = patterns;
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment(_environment);

            var settings = new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = "Server=(localdb)\\mssqllocaldb;Database=Dummy;",
                ["JwtSettings:Issuer"] = "SelfStorageSystem",
                ["JwtSettings:Audience"] = "SelfStorageSystem.Api",
                ["JwtSettings:Secret"] = "SuperSecretIntegrationKey_AtLeast32Chars!",
                ["JwtSettings:AccessTokenMinutes"] = "60",
                ["SecuritySettings:PinProtectionKey"] = "TestPinProtectionKey_AtLeast32Chars!!",
                ["SecuritySettings:QrSigningKey"] = "TestQrSigningSecret_AtLeast32CharsLong!",
                ["PaymentSettings:SePay:ApiKey"] = "Test_SePay_Key_1234567890!",
                ["PaymentSettings:SePay:InvoicePrefix"] = "DH",
            };
            // Fill several indexes so a developer's local appsettings.json array cannot add extra origins.
            for (var i = 0; i < 8; i++)
            {
                settings[$"CorsSettings:AllowedOrigins:{i}"] = ConfiguredOrigin;
            }
            for (var i = 0; i < _patterns.Length; i++)
            {
                settings[$"CorsSettings:AllowedOriginPatterns:{i}"] = _patterns[i];
            }
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }

            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<DbContextOptions<SelfStorageDbContext>>();
                services.RemoveAll<SelfStorageDbContext>();
                services.RemoveAll<IHostedService>();
                services.RemoveAll<IEmailService>();
                services.AddDbContext<SelfStorageDbContext>(options =>
                    options.UseInMemoryDatabase(_dbName)
                           .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
                services.AddScoped(_ => Mock.Of<IEmailService>());
            });
        }
    }

    private static async Task<string?> PreflightAllowOriginAsync(CorsWebFactory factory, string origin)
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Options, "/api/auth/login");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "content-type,authorization");
        using var response = await client.SendAsync(request);
        return response.Headers.TryGetValues("Access-Control-Allow-Origin", out var values)
            ? values.Single()
            : null;
    }

    [Fact]
    public async Task Preflight_FromConfiguredOrigin_IsAllowed()
    {
        using var factory = new CorsWebFactory(Environments.Production);
        Assert.Equal(ConfiguredOrigin, await PreflightAllowOriginAsync(factory, ConfiguredOrigin));
    }

    [Theory]
    [InlineData("https://attacker.vercel.app")]
    [InlineData("https://gobox.example.test.attacker.vercel.app")]
    [InlineData("http://localhost:5173")]
    [InlineData("http://127.0.0.1:5181")]
    [InlineData("http://gobox.example.test")]
    public async Task Preflight_FromUnlistedOrigin_InProduction_IsRejected(string origin)
    {
        using var factory = new CorsWebFactory(Environments.Production);
        Assert.Null(await PreflightAllowOriginAsync(factory, origin));
    }

    [Theory]
    [InlineData("https://selfstorage-git-dev-team.vercel.app", true)]
    [InlineData("https://selfstorage-abc123.vercel.app", true)]
    [InlineData("https://other-app.vercel.app", false)]
    [InlineData("https://selfstorage-x.vercel.app.attacker.test", false)]
    [InlineData("http://selfstorage-x.vercel.app", false)]
    [InlineData("https://a.selfstorage-x.vercel.app", false)]
    public async Task Preflight_FromConfiguredPattern_MatchesOnlyThatProject(string origin, bool allowed)
    {
        using var factory = new CorsWebFactory(Environments.Production, "https://selfstorage-*.vercel.app");
        var header = await PreflightAllowOriginAsync(factory, origin);
        if (allowed)
        {
            Assert.Equal(origin, header);
        }
        else
        {
            Assert.Null(header);
        }
    }

    [Theory]
    [InlineData("http://localhost:5181")]
    [InlineData("http://127.0.0.1:5173")]
    public async Task Preflight_FromLocalhost_InDevelopment_IsAllowed(string origin)
    {
        using var factory = new CorsWebFactory(Environments.Development);
        Assert.Equal(origin, await PreflightAllowOriginAsync(factory, origin));
    }

    [Fact]
    public async Task Preflight_FromAnyVercelApp_InDevelopment_IsRejected()
    {
        using var factory = new CorsWebFactory(Environments.Development);
        Assert.Null(await PreflightAllowOriginAsync(factory, "https://attacker.vercel.app"));
    }

    [Theory]
    [InlineData("https://*.vercel.app")]
    [InlineData("http://selfstorage-*.vercel.app")]
    [InlineData("https://selfstorage-*-*.vercel.app")]
    [InlineData("https://selfstorage.vercel.app/*")]
    [InlineData("https://selfstorage.vercel.app")]
    public void Startup_WithTooBroadOrMalformedPattern_Fails(string pattern)
    {
        using var factory = new CorsWebFactory(Environments.Production, pattern);
        Assert.ThrowsAny<Exception>(() => factory.CreateClient());
    }
}
