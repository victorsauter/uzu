# ADR 0038 — API image and migrations in production: non-root .NET Ubuntu image, EF Core bundle to run at each deployment

- **Status:** Proposed
- **Date:** 19/11/2026
- **Refined by:** [ADR 0043](0043-demo-hebergee.md) (migrations at startup in the `Demo` environment only).

## Context

Nothing existed to deploy the API: no image, and `MigrateAsync` only runs in Development (`Program.cs`). The host is not chosen; the API must be able to run on a Docker server as well as on a container platform. Constraints already decided: PostgreSQL with PostGIS (ADR 0005); photos on a local disk, so a single writing instance and a backed-up volume (ADR 0010); in-memory notification queue (ADR 0019); the API listens in HTTP behind a proxy that terminates TLS and refuses to start outside Development if its configuration is not safe (ADR 0031); the `Europe/Paris` time zone must exist; SkiaSharp with `SkiaSharp.NativeAssets.Linux.NoDependencies` (ADR 0032).

## Decision

**Image.** `api/Dockerfile`, in two stages, on the official images `mcr.microsoft.com/dotnet/sdk:10.0-noble` (build) and `aspnet:10.0-noble` (runtime). Ubuntu 24.04 is the default distribution of the .NET 10 images; it is named in the tag so that a base change does not go unnoticed. The "chiseled" images are ruled out: they have neither tzdata (Europe/Paris is mandatory) nor a shell. The build context is `api/`.

- **User**: `app` (uid 1654), provided by the image; the API listens on port 8080 (`ASPNETCORE_HTTP_PORTS`), unprivileged.
- **Environment**: `ASPNETCORE_ENVIRONMENT=Production` in the image; `appsettings.Development.json` is not copied there.
- **Volume**: `/data/photos`, owned by `app`, declared `VOLUME` and set by `Storage__Local__Path`; an empty named volume inherits its permissions, a host folder must belong to uid 1654.
- **Size**: only the Linux x64 and arm64 native libraries of SkiaSharp are kept (the package also brings Windows, macOS, Android: nearly 480 MB). Measured on 19/11/2026: image of 376 MB on arm64 (publish: 36 MB; bundle: 50 MB).
- **`openapi.json` generation**: building the project writes it two folders above the project, outside the context. In the image, it is neutralized by `OpenApiGenerateDocuments=false`, set in the environment of the build stage; nothing changes locally or in CI.
- **Health check**: `GET /api/v1/health` through an HTTP/1.0 request written with `bash` (the image has neither curl nor wget). HTTP/1.0 sends no `Host` header, which `AllowedHosts` accepts.
- **tini as process 1.** Observed: when the configuration is refused at startup, .NET ends with `SIGABRT`, which the kernel ignores for the process 1 of a container; the process then ran at 100% CPU instead of quitting (test: more than 60 s running, state "running"). With `tini` (Ubuntu package, 1 MB), the container stops in a few seconds (code 134) and the restart policy can kick in; `SIGTERM` is forwarded and the shutdown takes one second.

**Migrations: an EF Core bundle, built in the same image and run at each deployment.** `dotnet ef migrations bundle` produces at the build stage `/app/efbundle`, an executable that applies the migrations without the SDK or any EF tool. It is in the API image: a tag always designates a code and the schema that goes with it. Launch: `docker run --rm --entrypoint ./efbundle -e ConnectionStrings__Dogo=… dogo-api:<tag>` (or the `migrate` service of the Compose example), after the old API is stopped and before the new one starts. The connection string is passed through the variable `ConnectionStrings__Dogo` (the same as the API's): the bundle's `--connection` option is not enough, because the application creates its `DbContext` with the configuration before applying it (test: "Value cannot be null (Parameter 'Host')"). The bundle is built with `ASPNETCORE_ENVIRONMENT=Production` and a dummy string (the tool creates a context; it is not embedded).

Verified on 19/11/2026 on an empty database created in the development PostgreSQL: the 4 migrations apply, the resulting schema is identical to that of the idempotent SQL script (`pg_dump` comparison), a second run answers "No migrations were applied", PostGIS 3.6.4 is active.

## Consequences

- The deployment is: backup, image, stop the API, bundle, start, checks ([guide](../deploiement.md)). There is a short interruption, normal with a single instance.
- The bundle can run with a different PostgreSQL role than the API (the schema's one): recommended by the EF Core documentation, possible here without changing the code. For the pilot, a single role is enough.
- The first migration runs `CREATE EXTENSION IF NOT EXISTS postgis`: on a managed database, enable PostGIS first with the provider's administrator account; the command then requires no more rights.
- The bundle does not show the SQL it will run: to review it, generate a script (`dotnet ef migrations script --idempotent`), which stays a documented alternative.
- No change to `Program.cs`: `MigrateAsync` stays reserved to Development.
- The image is built for the architecture of the machine that builds it; the official PostGIS database exists only on amd64, so an x86 server is the simple choice.
- The logs of an empty database contain an apparent error (reading `__EFMigrationsHistory` before its creation) and a `libgssapi_krb5.so.2` message: harmless.
- If refusing to start on another container host does not quit either (platform without `tini`), it is the image that guarantees it: do not replace its `ENTRYPOINT`.

## Rejected alternatives

- **Idempotent SQL script.** Reviewable and no tool at runtime, but run outside EF Core (no migration lock, transaction and error behavior left to `psql`), and it requires a SQL client and a file to carry. Kept as a review tool, not as a deployment means.
- **"Migration" mode of the executable** (`Dogo.Api.dll --migrate`) or `MigrateAsync` at startup in Production. Zero extra artifact, but changes `Program.cs`, forces the API to use a role that owns the schema, and would make each instance migrate at startup; the EF Core documentation advises against it for automation. The EF Core 9 lock limits the danger, not the API's rights.
- **Bundle in a separate image.** Follows to the letter "one image for the API, one for the migration", but two tags to keep aligned, and an alignment error applies the wrong schema. 50 MB more in the API image is the lesser evil.
- **Self-contained bundle (`--self-contained`).** Useless: the API image already contains the runtime.
- **"Chiseled" or Alpine images.** Smaller, but without tzdata (chiseled) or with a different libc (Alpine); the standard Ubuntu image remains the only one that guarantees the time zone and SkiaSharp without tuning.
- **Docker's `--init` or Compose's `init: true`.** Fixes the same defect, but only where it is thought of: a platform that launches the image without this option would find the process that does not quit again. `tini` in the image protects everywhere.
- **Image registry.** No registry is chosen or used: the image is built on the deployment machine. To decide with the host.
