# ADR 0043 — Free hosted demo: `Demo` environment, photos in S3 storage, Render and Supabase

- **Status:** Proposed
- **Date:** 20/11/2026
- **Refines:** [ADR 0010](0010-photo-storage.md) (a second implementation of `IPhotoStorage`), [ADR 0027](0027-demo-data.md) and [ADR 0031](0031-api-hardening.md) (a third environment allowed for the development tools), [ADR 0038](0038-production-image-and-migrations.md) (migrations at startup in this environment only).
- **Refined by:** [ADR 0046](0046-multiple-photos-and-object-storage.md) (S3 photo storage, hosted in the EU, also used in production); [ADR 0062](0062-warning-before-a-free-signing-build-expires.md) (the app warns before its signature expires).

## Context

The project owner wants to show Uzu to their circle from their iPhone, with the demo data, without their Mac running: the API must therefore be online, for free, with a PostGIS database and photos that survive restarts. The production host is not chosen ([deployment guide](../deployment.md)) and nothing must be decided for production here.

Constraints:

- The disk of the targeted free host (Render, free plan) is ephemeral: lost at each deployment, restart or sleep. Photos on disk (ADR 0010) would disappear there.
- There is no step before deployment: the migration bundle of ADR 0038 cannot be run between the stop of the old version and the start of the new one.
- The test sign-in and the demo data are refused outside `Development` and `Testing` (ADR 0031), which is intended: they must never open by mistake on a real server. Yet the demo requires them.
- The database must have PostGIS (ADR 0005); the photos must have durable storage.

## Decision

**A `Demo` environment.** It is added to `Development` and `Testing` in the allowlist of development tools (`DogoEnvironments.DevToolEnvironments`). This opens, when their options are true, the test sign-in (`/auth/dev`), the demo data (`/dev/demo-data`) and administration by a test account. All the rest of the hardening applies as in production: the versioned development signing key stays refused (a real key is mandatory), the connection string and the `Europe/Paris` time zone are required, HSTS is active (but is sent only if the API knows the request to be HTTPS, which requires `Proxy__*` behind Render: not set for the demo, see the guide), `AllowedHosts` and rate limiting apply. The checks reserved to `Production` (notification provider, Apple and Google audiences) do not apply there: notifications stay in the logs. Migrations are applied at startup in this environment, like in `Development`, except during the generation of `openapi.json`; elsewhere, ADR 0038 remains the rule. The startup checks are read before the migrations so that an empty connection string is named.

**S3 photo storage.** `S3PhotoStorage` (AWSSDK.S3) implements `IPhotoStorage` next to `LocalPhotoStorage`. `Storage:Provider` chooses (`Local` by default, or `S3`); `Storage:S3:{ServiceUrl, Bucket, Region, AccessKeyId, SecretAccessKey}` are validated at startup (startup refused with `Provider=S3` if one is missing). Path-style addressing, adjustable signing region, SDK checksums only when the protocol requires them (`WHEN_REQUIRED`). File names and their validation are shared with the local storage (`PhotoFileNames`). The photo serving (`/photos/{fichier}`) and `photoUrl` do not change: the API relays the bytes, the bucket stays private, the client sees no difference.

**Hosting.** API: free Render web service (Docker, `api/Dockerfile`, Frankfurt region, a single instance). Database: Supabase PostgreSQL with PostGIS, through the session pooler (the direct connection is IPv6 only on the free plan). Photos: Supabase Storage through its S3 API. A periodic call of `GET /api/v1/health` (cron-job.org, every 10 minutes) prevents the API from sleeping after 15 minutes without traffic and keeps some activity on the database. Step-by-step setup: [guide](../hosted-demo.md).

**Mobile app.** A local Release build, installed through Xcode on the owner's iPhone with a free Apple ID (personal team), without EAS or an Apple Developer account. Two variables, read at build time:

- `EXPO_PUBLIC_DEMO_MODE=true` displays the test sign-in and the demo data outside a development build (`config.devLogin = demo || (__DEV__ && EXPO_PUBLIC_DEV_LOGIN)`, a rule now held in a single place, `src/lib/config.ts`). The API address must still be `https`. The EAS profiles `preview` and `production` refuse this variable (`assertDistributionConfig`): a demo build never goes to a store.
- `UZU_FREE_SIGNING=true` removes what a personal team cannot sign: the "Sign in with Apple" entitlement (`usesAppleSignIn`, plugin `expo-apple-authentication`) and push notifications (plugin `expo-notifications`). `extra.freeSigning` hides the Apple button, whose native module stays linked. `UZU_IOS_BUNDLE_IDENTIFIER` replaces the bundle identifier if needed.

Such a build expires after 7 days: reinstall it from the Mac. Procedure: `mobile/README.md`, "Build de démo sur un iPhone avec un Apple ID gratuit" ("Demo build on an iPhone with a free Apple ID").

## Consequences

- **The demo API is open to anyone who knows its address**: anyone can sign in under any name, generate or delete the demo data and fill the database. It contains only fictional, disposable data, and never serves real people. `Admin:Emails` must stay empty in the demo: otherwise anyone, through the test sign-in, would have this e-mail and be an administrator.
- **Wake-up and restarts**: without a call, the API falls asleep after 15 minutes and takes about a minute to wake up; Render can also restart it at any time. The photos are safe in the bucket, the in-memory notification queue is lost (already true elsewhere, ADR 0019).
- **Database pause**: a free Supabase project with no activity for a week is paused. The periodic health call queries the database, which should be enough (not verified). A paused database makes `/health` answer 503; Render then restarts the API after a minute of failures.
- **Free quotas**: 750 hours per month for Render's free services (a service running permanently uses about 744), 500 MB of database and 1 GB of storage at Supabase; Render can suspend a service whose outgoing traffic is unusually high, objects included.
- **Rate limit**: behind Render's proxy, the API cannot read the clients' address as long as `Proxy:*` is not configured (proxy network not verified); all requests then share a single limiting key. Acceptable for a few people; the guide gives the procedure.
- **One code, two storage modes**: the S3 storage tests run against a MinIO in a container (image `chainguard/minio`, the only one found up to date on public registries), with the generic Testcontainers container (the `Testcontainers.Minio` module does not follow core version 4.17). Only MinIO was tried: the particularities of Supabase Storage are not verified before going online.
- Render's free plan and Supabase's can change: the guide lists the official pages to reread.
- A future production host will keep `Production` (key, notifications and audiences required, development tools closed); S3 storage could also serve there, which would lift the single-instance constraint tied to the disk (ADR 0010).

## Rejected alternatives

- **Tunnel from the Mac** (the local API exposed on the Internet). Free and no code, but the Mac must stay on and connected: exactly what the demo wants to avoid.
- **Open `Staging` or `Production` to the development tools through an option.** Would break the allowlist of ADR 0031, whose value is that no option can open them by mistake on a real server; an environment named `Demo` says explicitly what the server is.
- **Keep the photos on Render's disk.** Lost at each restart: the demo would show broken images.
- **Photos in the database.** Rejected by ADR 0010 (backups, queries); the free database is only 500 MB.
- **Render's PostgreSQL database.** Not chosen: Supabase brings the database and the object storage in a single free account.
- **Direct connection to the Supabase database.** Reserved to IPv6 on the free plan (Supabase documentation); the session pooler, in IPv4, suits an API that keeps its connections open.
- **Public bucket and absolute `photoUrl` to Supabase.** Would change the contract (relative `photoUrl`, ADR 0010), the URL computation on the mobile side and the access to photos; the API relaying the bytes changes nothing for the client.
- **Applying the migration bundle from a third-party machine** before each deployment. One more manual step for a disposable database; migrations at startup are enough here.
