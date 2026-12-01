# ADR 0045 — Renaming the code to Uzu

- **Status:** Accepted
- **Date:** 30/11/2026
- **Note:** decision of the project owner.
- **Partly supersedes:** [ADR 0002](0002-depot-dogo.md) and [ADR 0041](0041-nom-de-l-application-uzu.md), which kept the name `dogo` for the repository and the code.

## Context

ADR 0041 gave the product its final name, Uzu, but kept `dogo` for the repository, the folders, the .NET projects, the namespaces and the classes, to limit the risk. Since then, the GitHub repository has been renamed `victorsauter/uzu`. Two names for the same thing, `Uzu` in the app and `Dogo.Api` in the code, are confusing for people and for agents alike: it is no longer clear which to write in a new file, nor whether an occurrence of `dogo` is an oversight or a choice.

Renaming the code has no effect on the user and none on the data: the risk is limited to what is already deployed or already stored, which is listed below.

## Decision

The code, the names of projects and files, the namespaces and the documentation go from `Dogo` / `dogo` to `Uzu` / `uzu`. The infrastructure values already deployed or already stored keep `dogo`.

**What is renamed.**

| Before | After |
| --- | --- |
| `api/Dogo.slnx` | `api/Uzu.slnx` |
| `api/src/Dogo.Api/Dogo.Api.csproj` | `api/src/Uzu.Api/Uzu.Api.csproj` |
| `api/tests/Dogo.Api.Tests/Dogo.Api.Tests.csproj` | `api/tests/Uzu.Api.Tests/Uzu.Api.Tests.csproj` |
| Namespaces `Dogo.Api*`, `InternalsVisibleTo`, `RootNamespace` | `Uzu.Api*` |
| `DogoDbContext`, `DogoDbContextModelSnapshot`, `DogoEnvironments`, `DogoApiFactory` | `UzuDbContext`, `UzuDbContextModelSnapshot`, `UzuEnvironments`, `UzuApiFactory` |
| Extension methods `AddDogo…` and `UseDogo…` | `AddUzu…` and `UseUzu…` |
| `api/Dockerfile`: project paths, `dotnet publish`, `--project src/Uzu.Api`, `ENTRYPOINT … Uzu.Api.dll` | The same, under the name `Uzu.Api` |
| Documentation (`README.md`, `api/README.md`, `mobile/README.md`, `CLAUDE.md`, `docs/`): paths, commands, project names | `Uzu` |
| Local folder `~/dev/dogo` | `~/dev/uzu` |

The EF Core migrations follow the renaming for their namespaces, the `[DbContext(typeof(UzuDbContext))]` attribute and the name of the snapshot class; **their identifiers and file names do not change**, and no migration is added: the model is the same.

**What keeps `dogo`.**

| Value | Reason |
| --- | --- |
| Configuration key `ConnectionStrings:Dogo`, variable `ConnectionStrings__Dogo`, `DOGO_VERSION` and the other existing variable or section names | Already set on the hosts (environment variables of Render, of Supabase, `.env` file of the servers): renaming them would break startup until each host is updated, for no benefit. |
| Issuer and audience of the access tokens: `dogo-api`, `dogo-app` | Changing them would invalidate the open sessions (already decided in ADR 0041). |
| PostgreSQL database, user and password `dogo`, Compose project `name: dogo`, volume `dogo-db`, container names | Renaming the Compose project or the volume creates an empty database next to the old one: the local development data would be lost. |
| Local image tag `dogo-api` (Compose, Dockerfile comments, CI `dogo-api:ci`) | Simple tag, referenced by the deployment examples and the backups; no effect on the code. |
| Example addresses `admin@dogo.local` (development) and test addresses `…@dogo.test` | Development and test data, no effect outside the machine. |
| User secrets identifier (`UserSecretsId`: `dogo-api`) and lock key of the demo data (`"dogodemo"`) | Renaming the first would lose the local secrets already saved; the second is a value stored on the database side, which must stay the same from one version to the next. |
| Mobile app identifiers (already renamed by ADR 0041) | Nothing to do: `uzu.` for the storage keys, `com.victorsauter.uzu`, `uzu://`. |

When a C# identifier contains `Dogo` but only carries one of these values, the identifier is renamed and the value stays as is (for example, the constant `PersistenceSetup.ConnectionStringName` still equals `"Dogo"`).

## Consequences

- The local folder becomes `~/dev/uzu`. Terminals, editors and agent sessions open on the old path are to be reopened.
- The environment variables configured on Render and Supabase do not change.
- The Docker image built by the host now launches `Uzu.Api.dll`. The only place in the repository that names the file, the project or its folder is `api/Dockerfile`. The hosted demo ([ADR 0043](0043-demo-hebergee.md), `docs/demo-hebergee.md`) was reread: Render builds the Dockerfile image (Root Directory `api`, Dockerfile Path `./Dockerfile`), with no start command or project path typed by hand; **nothing changes on the Render side**. Its environment variables (`ConnectionStrings__Dogo`, `Storage__S3__*`, `Auth__Jwt__*`…) and the Supabase bucket `photos` keep their values. The deployment guide (`docs/deploiement.md`) only cites the migrations folder, which is updated. Only the name of the GitHub repository (`uzu`) is corrected in `docs/demo-hebergee.md`.
- The Git history keeps the old paths: `git log --follow` follows the renamed files. Older ADRs keep their original text, which cites `Dogo.Api` or `dogo://`; they are to be read as history.
- Pull requests and branches in progress, opened before this rename, touch paths that no longer exist: they will have to be rebased, Git generally follows moved files.
- `api/openapi.json` does not change (the API title is already "Uzu API"); the mobile TypeScript client therefore does not need to be regenerated.
- The mobile test `strings.test.ts` now reads `api/src/Uzu.Api/Common/ErrorCodes.cs`.

## Rejected alternatives

- **Also rename the infrastructure** (database, containers, volumes, configuration variables, tokens). Real risk (hosts' environment variables to change at the same time as the code, open sessions invalidated, local development data left in the old volume) for zero benefit: nobody sees these names.
- **Keep `dogo` in the code** (the state of ADR 0041). The two names would keep crossing in every file and in every conversation with an agent.
- **Rename the project without the namespaces.** An `Uzu.Api` project whose types live in `Dogo.Api` combines the flaws of both options.
