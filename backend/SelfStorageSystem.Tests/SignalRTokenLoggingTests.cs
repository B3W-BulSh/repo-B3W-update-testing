using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Xunit;

namespace SelfStorageSystem.Tests;

public class SignalRTokenLoggingTests : IClassFixture<Phase3Group1WebFactory>
{
    private readonly Phase3Group1WebFactory _factory;

    public SignalRTokenLoggingTests(Phase3Group1WebFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task SignalRRequestWithAccessTokenQuery_DoesNotLogJwtAtInformationLevel()
    {
        const string fakeJwt = "eyJhbGciOiJIUzI1NiJ9.SENSITIVE_JWT_PAYLOAD_259.SIGNATURE";
        var sink = new CapturingLoggerProvider();

        await using var factory = _factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureLogging(logging =>
            {
                logging.AddProvider(sink);
            });
        });

        var loggerFactory = factory.Services.GetRequiredService<ILoggerFactory>();
        var diagnosticsLogger = loggerFactory.CreateLogger("Microsoft.AspNetCore.Hosting.Diagnostics");

        Assert.False(diagnosticsLogger.IsEnabled(LogLevel.Information));
        Assert.True(diagnosticsLogger.IsEnabled(LogLevel.Warning));

        using var client = factory.CreateClient();
        using var response = await client.GetAsync($"/hubs/notifications?id=conn-259&access_token={fakeJwt}");

        Assert.DoesNotContain(
            sink.Messages,
            msg => msg.Contains(fakeJwt, StringComparison.Ordinal) ||
                   msg.Contains("SENSITIVE_JWT_PAYLOAD_259", StringComparison.Ordinal) ||
                   msg.Contains("access_token=", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void AppsettingsExample_ConfiguresMicrosoftAspNetCoreLogLevelWarning()
    {
        var examplePath = Path.GetFullPath(
            Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "SelfStorageSystem", "appsettings.example.json"));
        Assert.True(File.Exists(examplePath), $"Expected appsettings.example.json at {examplePath}");

        using var doc = JsonDocument.Parse(File.ReadAllText(examplePath));
        var aspNetCoreLevel = doc.RootElement
            .GetProperty("Logging")
            .GetProperty("LogLevel")
            .GetProperty("Microsoft.AspNetCore")
            .GetString();

        Assert.Equal("Warning", aspNetCoreLevel);
    }

    private sealed class CapturingLoggerProvider : ILoggerProvider
    {
        public ConcurrentBag<string> Messages { get; } = new();

        public ILogger CreateLogger(string categoryName) => new CapturingLogger(categoryName, Messages);

        public void Dispose()
        {
        }

        private sealed class CapturingLogger(string category, ConcurrentBag<string> messages) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(
                LogLevel logLevel,
                EventId eventId,
                TState state,
                Exception? exception,
                Func<TState, Exception?, string> formatter)
            {
                messages.Add($"[{logLevel}] {category}: {formatter(state, exception)}");
            }
        }
    }
}
