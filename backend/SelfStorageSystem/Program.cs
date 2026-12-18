using FluentValidation;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Filters;
using SelfStorageSystem.Infrastructure.Extensions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Middlewares;
using SelfStorageSystem.Services;
using System.Diagnostics;
using System.Security.Claims;
using System.Text;

// Global process exception traps to diagnose silent crashes (exit code -1 / 0xffffffff)
AppDomain.CurrentDomain.UnhandledException += (sender, eventArgs) =>
{
    Console.ForegroundColor = ConsoleColor.Red;
    Console.Error.WriteLine($"[FATAL CRASH] AppDomain.CurrentDomain.UnhandledException: {eventArgs.ExceptionObject}");
    Console.ResetColor();
};

TaskScheduler.UnobservedTaskException += (sender, eventArgs) =>
{
    Console.ForegroundColor = ConsoleColor.Red;
    Console.Error.WriteLine($"[FATAL CRASH] TaskScheduler.UnobservedTaskException: {eventArgs.Exception}");
    Console.ResetColor();
    eventArgs.SetObserved();
};

// Robust content root detection: if current working directory doesn't have appsettings.json,
// fallback to AppContext.BaseDirectory so executing SelfStorageSystem.exe from any folder finds appsettings.json
var contentRoot = File.Exists(Path.Combine(Directory.GetCurrentDirectory(), "appsettings.json"))
    ? Directory.GetCurrentDirectory()
    : AppContext.BaseDirectory;

var seedRequested = args.Contains("--seed", StringComparer.OrdinalIgnoreCase);
var configArgs = args.Where(a => !string.Equals(a, "--seed", StringComparison.OrdinalIgnoreCase)).ToArray();

var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = configArgs,
    ContentRootPath = contentRoot
});

builder.Configuration
    .SetBasePath(contentRoot)
    .AddJsonFile("appsettings.json", optional: false, reloadOnChange: true)
    .AddJsonFile($"appsettings.{builder.Environment.EnvironmentName}.json", optional: true, reloadOnChange: true)
    .AddEnvironmentVariables();

if (configArgs.Length > 0)
{
    builder.Configuration.AddCommandLine(configArgs);
}

// #66: local demo needs a receiving account, otherwise the QR payment page has no bank QR.
// Development only, and only when no account is configured: a real account in appsettings,
// user secrets or environment variables always wins. 0000000000 is a placeholder number, not an
// account anyone owns (not verified with the bank): use "Giả lập SePay (Dev)" and never pay by scanning it.
if (builder.Environment.IsDevelopment() &&
    string.IsNullOrWhiteSpace(builder.Configuration["PaymentSettings:VietQr:AccountNo"]))
{
    builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["PaymentSettings:VietQr:BankCode"] = "MBBank",
        ["PaymentSettings:VietQr:AccountNo"] = "0000000000",
        ["PaymentSettings:VietQr:AccountName"] = "SELF STORAGE DEMO",
    });
    Console.WriteLine("PaymentSettings:VietQr:AccountNo is empty: using the demo account 0000000000 (Development only).");
}

builder.Logging.ClearProviders();
builder.Logging.AddConsole();
builder.Logging.AddDebug();
// #259: prevent Microsoft.AspNetCore.Hosting.Diagnostics from logging full request URLs
// containing SignalR ?access_token=<JWT> at Information level.
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.Warning);

// In .NET 8, prevent an unhandled exception in background worker from crashing the entire host process with exit code -1
builder.Services.Configure<HostOptions>(options =>
{
    options.BackgroundServiceExceptionBehavior = BackgroundServiceExceptionBehavior.Ignore;
});

// Hide server technology banner from HTTP response headers
builder.WebHost.ConfigureKestrel(options =>
{
    options.AddServerHeader = false;
});

// Ensure wwwroot directory exists so StaticFiles and WebRootPath are properly initialized
var wwwRootPath = Path.Combine(builder.Environment.ContentRootPath, "wwwroot");
if (!Directory.Exists(wwwRootPath))
{
    Directory.CreateDirectory(wwwRootPath);
}
builder.Environment.WebRootPath = wwwRootPath;

// Add services to the container.
builder.Services.AddControllers(options =>
{
    options.Filters.Add<FluentValidationFilter>();
    options.Filters.Add<TraceIdResultFilter>();
});
builder.Services.Configure<ApiBehaviorOptions>(options =>
{
    options.InvalidModelStateResponseFactory = context =>
    {
        var errors = context.ModelState
            .Where(kvp => kvp.Value?.Errors.Count > 0)
            .ToDictionary(
                kvp => string.IsNullOrWhiteSpace(kvp.Key)
                    ? "_"
                    : char.ToLowerInvariant(kvp.Key[0]) + kvp.Key[1..],
                kvp => kvp.Value!.Errors
                    .Select(e => string.IsNullOrWhiteSpace(e.ErrorMessage) ? "Invalid input." : e.ErrorMessage)
                    .Distinct()
                    .ToArray(),
                StringComparer.OrdinalIgnoreCase);

        var traceId = Activity.Current?.Id ?? context.HttpContext.TraceIdentifier;
        var payload = ApiResponse.Fail("One or more validation errors occurred.", "Validation.Failed", errors, traceId);
        return new ObjectResult(payload) { StatusCode = StatusCodes.Status422UnprocessableEntity };
    };
});
builder.Services.AddValidatorsFromAssemblyContaining<SelfStorageSystem.Application.DTOs.GoogleUserInfo>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddHealthChecks()
    .AddCheck<SelfStorageSystem.Services.DatabaseHealthCheck>("database");
builder.Services.AddSignalR();
builder.Services.AddScoped<SelfStorageSystem.Application.Interfaces.IRealtimeNotifier, SelfStorageSystem.Services.RealtimeNotifier>();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Self-Storage Facility Rental and Management System API",
        Version = "v1",
        Description = "Self-Storage Management Backend API (Clean Architecture)"
    });

    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Enter JWT Bearer token."
    });

    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

// Configure CORS
var corsSettings = builder.Configuration
    .GetSection(CorsSettings.SectionName)
    .Get<CorsSettings>() ?? new CorsSettings();

// #168: only configured origins (and patterns) outside Development; localhost only in Development.
var corsOriginPolicy = new CorsOriginPolicy(corsSettings, builder.Environment.IsDevelopment());

builder.Services.AddCors(options =>
{
    options.AddPolicy(CorsSettings.PolicyName, policy =>
    {
        policy.SetIsOriginAllowed(corsOriginPolicy.IsAllowed)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

// Register Infrastructure Services
builder.Services.AddInfrastructureServices(builder.Configuration);
builder.Services.PostConfigure<MediaSettings>(opts =>
{
    if (string.IsNullOrWhiteSpace(opts.WebRootPath))
    {
        opts.WebRootPath = wwwRootPath;
    }
});

// Register JWT Authentication & Authorization
builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer();

builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<Microsoft.Extensions.Options.IOptions<JwtSettings>>((options, jwtOptions) =>
    {
        var jwtSettings = jwtOptions.Value
            ?? throw new InvalidOperationException("Configuration 'JwtSettings' is not defined in appsettings.json.");

        if (string.IsNullOrWhiteSpace(jwtSettings.Secret) || jwtSettings.Secret.Length < 32)
        {
            throw new InvalidOperationException("JwtSettings:Secret must be configured and at least 32 characters long.");
        }

        options.RequireHttpsMetadata = false;
        options.SaveToken = true;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSettings.Secret)),
            ValidateIssuer = !string.IsNullOrWhiteSpace(jwtSettings.Issuer),
            ValidIssuer = jwtSettings.Issuer,
            ValidateAudience = !string.IsNullOrWhiteSpace(jwtSettings.Audience),
            ValidAudience = jwtSettings.Audience,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.Zero
        };
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;
                if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
                {
                    context.Token = accessToken;
                }
                return Task.CompletedTask;
            },
            OnTokenValidated = async context =>
            {
                var userIdClaim = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? context.Principal?.FindFirstValue("sub");
                if (!long.TryParse(userIdClaim, out var userId) || userId <= 0)
                {
                    context.Fail("Invalid user identifier.");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<SelfStorageDbContext>();
                var status = await db.Users
                    .AsNoTracking()
                    .Where(u => u.Id == userId)
                    .Select(u => u.Status)
                    .FirstOrDefaultAsync(context.HttpContext.RequestAborted);

                if (!string.Equals(status, UserStatusConstants.Active, StringComparison.OrdinalIgnoreCase))
                {
                    context.Fail("Account is not active.");
                }
            },
            OnChallenge = async context =>
            {
                if (context.HttpContext.Request.Path.StartsWithSegments("/hubs")) return;
                context.HandleResponse();
                if (context.Response.HasStarted) return;
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                context.Response.ContentType = "application/json";
                var traceId = Activity.Current?.Id ?? context.HttpContext.TraceIdentifier;
                await context.Response.WriteAsJsonAsync(
                    ApiResponse.Fail("Authentication is required.", "Auth.Unauthorized", null, traceId));
            },
            OnForbidden = async context =>
            {
                if (context.HttpContext.Request.Path.StartsWithSegments("/hubs")) return;
                if (context.Response.HasStarted) return;
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                context.Response.ContentType = "application/json";
                var traceId = Activity.Current?.Id ?? context.HttpContext.TraceIdentifier;
                await context.Response.WriteAsJsonAsync(
                    ApiResponse.Fail("You do not have permission to access this resource.", "Auth.Forbidden", null, traceId));
            }
        };
    });

builder.Services.AddAuthorization();

var app = builder.Build();

// Global exception handler to avoid leaking stack traces, exception messages, or internal errors
app.UseExceptionHandler(exceptionHandlerApp =>
{
    exceptionHandlerApp.Run(async context =>
    {
        var exFeature = context.Features.Get<Microsoft.AspNetCore.Diagnostics.IExceptionHandlerFeature>();
        var logger = context.RequestServices.GetService<ILogger<Program>>();
        var traceId = Activity.Current?.Id ?? context.TraceIdentifier;
        logger?.LogError(exFeature?.Error, "Unhandled exception in request pipeline [TraceId: {TraceId}]: {Message}", traceId, exFeature?.Error?.Message);

        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        context.Response.ContentType = "application/json";
        var response = ApiResponse.Fail(
            "An internal system error occurred. Please contact support or try again later.",
            "System.InternalError",
            null,
            traceId);
        await context.Response.WriteAsJsonAsync(response);
    });
});

// Map typed domain errors (IHasAppError) to structured JSON with correct HTTP status
app.UseMiddleware<AppExceptionMiddleware>();

// Defensive security response headers
app.UseMiddleware<SecurityHeadersMiddleware>();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(c =>
    {
        c.SwaggerEndpoint("/swagger/v1/swagger.json", "Self-Storage System API v1");
    });
    app.MapGet("/", () => Results.Redirect("/swagger"));

    // Only disposable databases created by qa-pr.ps1 may receive Playwright test data.
    // A per-process marker lets the runner verify that Vite proxies to the same API.
    var qaInstance = Guid.NewGuid().ToString("N");
    app.MapGet("/api/qa/e2e-target", (SelfStorageDbContext db) =>
    {
        if (!db.Database.IsSqlServer()) return Results.NotFound();
        var database = db.Database.GetDbConnection().Database;
        const string prefix = "GoBox_QA_";
        if (!database.StartsWith(prefix, StringComparison.Ordinal) ||
            database.Length != prefix.Length + 32 ||
            !Guid.TryParseExact(database[prefix.Length..], "N", out _))
            return Results.NotFound();

        return Results.Ok(new { instance = qaInstance });
    }).AllowAnonymous().ExcludeFromDescription();
}

app.UseCors(CorsSettings.PolicyName);
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHealthChecks("/health").AllowAnonymous();
app.MapHub<SelfStorageSystem.Hubs.NotificationHub>("/hubs/notifications");

if (seedRequested)
{
    await app.Services.SeedDatabaseAsync();
    Console.WriteLine("Database seeding completed (--seed).");
    return;
}

try
{
    Console.WriteLine($"Starting SelfStorageSystem API on environment: {app.Environment.EnvironmentName} (Root: {app.Environment.ContentRootPath})...");
    app.Run();
}
catch (Exception ex)
{
    Console.ForegroundColor = ConsoleColor.Red;
    Console.Error.WriteLine($"[FATAL CRASH] Application host terminated unexpectedly: {ex}");
    Console.ResetColor();
    throw;
}
finally
{
    Console.WriteLine("SelfStorageSystem API stopped.");
}

public partial class Program
{
}
