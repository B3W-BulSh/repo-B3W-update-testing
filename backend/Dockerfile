# syntax=docker/dockerfile:1
# Archived Render configuration. GoBox runs locally only since 2026-12-18.
# Build context: the backend/ folder (Render: Root Directory = backend, Dockerfile Path = ./Dockerfile)

# ---- Build stage ----
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

# Copy only project files first so the restore layer is cached until dependencies change
COPY SelfStorageSystem/SelfStorageSystem.csproj SelfStorageSystem/
COPY SelfStorageSystem.Application/SelfStorageSystem.Application.csproj SelfStorageSystem.Application/
COPY SelfStorageSystem.Contracts/SelfStorageSystem.Contracts.csproj SelfStorageSystem.Contracts/
COPY SelfStorageSystem.Domain/SelfStorageSystem.Domain.csproj SelfStorageSystem.Domain/
COPY SelfStorageSystem.Infrastructure/SelfStorageSystem.Infrastructure.csproj SelfStorageSystem.Infrastructure/
RUN dotnet restore SelfStorageSystem/SelfStorageSystem.csproj

# Copy the sources (see .dockerignore) and publish
COPY . .
RUN dotnet publish SelfStorageSystem/SelfStorageSystem.csproj -c Release -o /app/publish --no-restore /p:UseAppHost=false

# ---- Runtime stage ----
FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final
WORKDIR /app

# Render terminates TLS and forwards plain HTTP, so no HTTPS is configured here.
# Honor X-Forwarded-For/Proto from Render's proxy so Request.Scheme is "https"
# (MediaController builds absolute image URLs from it).
ENV ASPNETCORE_FORWARDEDHEADERS_ENABLED=true
ENV ASPNETCORE_ENVIRONMENT=Production

# Upload folder used by MediaService (wwwroot/uploads/media); must be writable by the non-root user
RUN mkdir -p /app/wwwroot/uploads/media && chown -R $APP_UID:$APP_UID /app/wwwroot

COPY --from=build --chown=$APP_UID:$APP_UID /app/publish .

USER $APP_UID

EXPOSE 8080

# Render injects PORT at runtime; listen on it and fall back to 8080 when it is not set
ENTRYPOINT ["sh", "-c", "ASPNETCORE_URLS=http://+:${PORT:-8080} exec dotnet SelfStorageSystem.dll"]
