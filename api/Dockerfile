# syntax=docker/dockerfile:1
#
# Image of the Uzu API (ADR 0038). Build context: the api/ folder.
#
#   docker build -t dogo-api:local api
#
# The image contains the API (entry point) and the EF Core migrations bundle (/app/efbundle),
# built together: a tag always designates a code version and the schema that goes with it.

# Ubuntu 24.04 ("noble") is the default distribution of the .NET 10 images; the tag
# names it so that a change of base does not go unnoticed. The "chiseled" images are
# ruled out: no tzdata (the Europe/Paris time zone is required) and no shell.
ARG DOTNET_TAG=10.0-noble

# ---------------------------------------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/sdk:${DOTNET_TAG} AS build
WORKDIR /src

# Building the project regenerates api/openapi.json, two folders above the project (outside the
# context, hence outside the image): this generation is disabled (Microsoft.Extensions.ApiDescription.Server,
# property OpenApiGenerateDocuments). Locally and in CI nothing changes: the property is set only here.
ENV OpenApiGenerateDocuments=false \
    DOTNET_NOLOGO=1 \
    DOTNET_CLI_TELEMETRY_OPTOUT=1

# Restore only first: this layer stays cached as long as the packages do not change.
COPY global.json Directory.Build.props Directory.Packages.props ./
COPY .config/ .config/
COPY src/Uzu.Api/Uzu.Api.csproj src/Uzu.Api/
RUN dotnet restore src/Uzu.Api/Uzu.Api.csproj && dotnet tool restore

COPY src/ src/
# Two adjustments to the published folder:
# - the development settings (including the committed signing key) have no place in the image;
# - the SkiaSharp.NativeAssets.Linux.NoDependencies package brings the libraries of every
#   system (nearly 480 MB with Windows, macOS and Android): only Linux x64 and arm64 are kept,
#   glibc, i.e. the two architectures the image can have. The runtime only looks for its own machine's.
RUN dotnet publish src/Uzu.Api/Uzu.Api.csproj \
        --configuration Release --no-restore --output /app/publish -p:UseAppHost=false \
    && rm -f /app/publish/appsettings.Development.json \
    && find /app/publish/runtimes -mindepth 1 -maxdepth 1 ! -name linux-x64 ! -name linux-arm64 -exec rm -rf {} + \
    && ls /app/publish/runtimes

# Migrations bundle: an executable that applies the migrations without the SDK or the EF tool.
# It is built in the Production environment so as not to load the development settings.
# The tool creates a DbContext, which Npgsql refuses without a host: a dummy connection string, set for this
# one command only. It is not embedded; the bundle reads the real one at launch (--connection or
# ConnectionStrings__Dogo).
RUN ASPNETCORE_ENVIRONMENT=Production ConnectionStrings__Dogo="Host=build-only" dotnet ef migrations bundle \
        --project src/Uzu.Api --configuration Release --no-build --force --output /app/efbundle

# ---------------------------------------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/aspnet:${DOTNET_TAG} AS final
WORKDIR /app

# The .NET image provides the unprivileged user "app" (uid 1654) and tzdata (Europe/Paris).
# Port 8080: the default in .NET 8 and later images, an unprivileged port.
ENV ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_HTTP_PORTS=8080 \
    Storage__Local__Path=/data/photos \
    DOTNET_NOLOGO=1

# Photo folder (ADR 0010): owned by the user "app" before the volume is declared,
# so that an empty named volume inherits it. A host folder mounted at this location must belong
# to uid 1654 (see docs/deployment.md).
RUN mkdir -p /data/photos && chown -R app:app /data
VOLUME ["/data/photos"]

# tini, a tiny "init" (a single real dependency, about 1 MB). Without it, dotnet is
# process 1 of the container: the kernel then ignores the SIGABRT with which .NET terminates on an
# unhandled exception, and a refusal to start (missing key, rejected configuration...) leaves the
# process running at 100% CPU instead of exiting. Observed; with tini the container
# stops (code 134), and the restart policy and alerts can kick in. tini also forwards
# SIGTERM to the API for a clean shutdown.
RUN apt-get update \
    && apt-get install --no-install-recommends --yes tini \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/publish ./
COPY --from=build /app/efbundle ./efbundle

USER app
EXPOSE 8080

# No curl or wget in the image: an HTTP/1.0 request written by hand with bash. HTTP/1.0 sends no
# Host header, which AllowedHosts accepts (otherwise the public name would have to be known).
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/${ASPNETCORE_HTTP_PORTS%%;*} && printf 'GET /api/v1/health HTTP/1.0\\r\\n\\r\\n' >&3 && head -n 1 <&3 | grep -q ' 200 '"]

ENTRYPOINT ["/usr/bin/tini", "--", "dotnet", "Uzu.Api.dll"]
