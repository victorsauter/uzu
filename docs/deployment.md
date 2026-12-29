# Uzu — API deployment guide

**Version:** 0.1 · 19/11/2026 · for a pilot (a few dozen users, one village)

This guide is for someone putting the API online for the first time. It assumes the repository is cloned, Docker is installed on the deployment machine, and [ADR 0038](adr/0038-production-image-and-migrations.md) is the reference for the choices (image, migrations). The choice of host is **not** made: section 7 compares options and makes a recommendation, and the decision is up to the project owner.

## 1. Target architecture

```
 phones ─────HTTPS──▶ TLS proxy ──HTTP :8080──▶ API (1 instance) ──▶ PostgreSQL + PostGIS
                       (Caddy, or the                │
                        host's own)                └──▶ photos: private S3 bucket in the EU (ADR 0046), or volume /data/photos
                                                       └──▶ outgoing HTTPS: Apple, Google (JWKS keys), Expo (notifications)
```

- **TLS proxy.** Terminates HTTPS and forwards over HTTP. The API refuses to read `X-Forwarded-For` and `X-Forwarded-Proto` except from the declared proxy (`Proxy__*`, ADR 0031): without this, the per-IP rate limit would see the proxy's address for everyone. The proxy must let 6 MB bodies through (photos).
- **One API instance.** `dogo-api` image, unprivileged user, port 8080, health check `/api/v1/health`.
- **PostgreSQL with PostGIS** (ADR 0005), reachable from the API only, never from the Internet.
- **Photos in S3-compatible object storage** hosted in the European Union, in a private bucket (ADR 0046, section 1.1). The local volume on `/data/photos` (ADR 0010) remains possible for a first pilot on one server, but it is no longer the production target. In both cases, photos are served without authentication by the API itself (`/photos/…`), which relays the bytes.

**What rules out several API instances**, and why:

| Item | Reason | Consequence with two instances |
| --- | --- | --- |
| Photos on local disk (ADR 0010), if `Storage__Provider=Local` | A volume attaches to one machine only | A photo written by one does not exist for the other: broken images. Lifted by S3 storage (section 1.1) |
| In-memory rate limit (ADR 0031) | Per-process counters | The real limit is multiplied by the number of instances |
| In-memory notification queue (ADR 0019) | Lost when the process stops, not shared | Queued notifications are lost at each restart (already the case with one instance) |
| Scheduled tasks | Each instance runs them; the database arbitrates (reminders at most once, ADR 0019) | Harmless, but pointless |

Moving to several instances requires S3 storage for the photos (available, section 1.1), a shared rate limit and a shared notification queue: the last two are out of scope for the pilot.

### 1.1 Photo storage in production: S3 (ADR 0046)

In production, photos go to an **S3-compatible object storage hosted in the European Union**, through `S3PhotoStorage` (already used by the hosted demo, ADR 0043). The provider is chosen at publication; nothing in the code depends on it.

- **What is stored.** Every photo is one object: avatars, covers, dog photos, and, from V2, the original **and** the thumbnail of each souvenir or organisation photo (`POST /photos`, two objects per upload). Names are random (32 hexadecimal characters and the extension), the same as on disk.
- **Private bucket.** No public access, no listing: the API reads the object and relays the bytes on `/photos/{file}` with its own headers (private cache of one year, `immutable`, since a file name is never reused; `nosniff`, sandbox). The client contract (`photoUrl`, `url`, `thumbnailUrl`, relative paths) does not change.
- **Settings.** `Storage__Provider=S3` and the five `Storage__S3__*` values below, all required: the API refuses to start, naming each missing value, otherwise. The secret key goes in the host's secret manager or the server's `.env`, never in the repository.
- **Access key.** Create a key restricted to this bucket, with read, write and delete rights on objects only (the API never creates or lists buckets).
- **Deletions.** The API deletes an object after the database commit that drops its reference (account deletion, replaced or deleted photo, purged draft, and the photos of content removed by an administrator, see below). A failed deletion is logged as a warning and leaves an orphan object: harmless, visible in the logs.
- **Files of removed content.** `RemovedContentPurgeJob` (hourly, with the draft purge) erases the original and the thumbnail of the photos of a souvenir or of an organisation page removed by an administrator, once every report on it is closed and at the latest `Photos__RemovedRetention` (90 days) after the removal; the row stays with its date. It is safe with several instances (row locks) and needs no setting beyond the retention. The same delete right on the bucket is all it uses.
- **Not verified.** Only MinIO was tried (tests, `S3PhotoApiTests`); the chosen provider's quirks (checksums, path-style addressing) must be checked at go-live with a real upload, a display and a deletion.

A deployment therefore has a **short interruption** (a few seconds during the update): acceptable here, and it is also the behaviour of volume-based platforms (Render, Railway).

## 2. Environment variables

The image already sets `ASPNETCORE_ENVIRONMENT=Production`, `ASPNETCORE_HTTP_PORTS=8080` and `Storage__Local__Path=/data/photos` (used only with `Storage__Provider=Local`). The full template is [`api/.env.example`](../api/.env.example) (copy it to `.env`, never versioned); the reference for each key is in the [API README](../api/README.md#configuration). Write no secret in this repository: manage these values in the host's secret manager or in a `.env` on the server (permissions 600).

| Variable | To set | If missing or wrong |
| --- | --- | --- |
| `ConnectionStrings__Dogo` | Yes. `Host=…;Port=5432;Database=dogo;Username=…;Password=…` | **Refuses to start** ("ConnectionStrings:Dogo is empty"). With an unreachable database: the API starts but `/api/v1/health` answers 503 |
| `Auth__Jwt__SigningKey` | Yes. At least 32 bytes, secret: `openssl rand -base64 48` | **Refuses to start**, including with the repository's development key. Changing it invalidates the access tokens in progress (15 minutes); sessions renew themselves, since the refresh tokens are in the database (ADR 0009) |
| `Auth__IdentityHold__Key` | Yes. At least 32 bytes, secret, different from the signing key: `openssl rand -base64 48` ([ADR 0075](adr/0075-suspension-and-blocks-survive-account-deletion.md)) | Missing: **refuses to start** in Production; elsewhere the feature is off, with a warning in the logs. Too short, or the repository's development key: **refuses to start**. Changing or losing it drops every suspension and block held after an account deletion |
| `Auth__IdentityHold__Retention` | Keep the default (`365.00:00:00`) unless the owner chooses a shorter period; the privacy text says 12 months at most | Zero, negative or more than 365 days: **refuses to start** |
| `Auth__Apple__Audiences__0` | The iOS app identifier (`com.victorsauter.uzu`, ADR 0041, from `mobile/app.config.ts`) | If `Auth__Google__Audiences__*` is also empty: **refuses to start** in Production. If only Apple is missing: Apple sign-in is rejected |
| `Auth__Google__Audiences__0`, `__1`… | Google OAuth client identifiers used by the app (web, and iOS: see `mobile/.env.example`) | See above; if only Google is missing: Google sign-in is rejected |
| `Notifications__Provider` | `Expo` | `Log` (default value) in Production: **refuses to start** |
| `Notifications__Expo__AccessToken` | Only if "enhanced security" is enabled in the Expo project | Otherwise optional; if it is enabled and the token is missing, sending is rejected by Expo (visible in the logs) |
| `AllowedHosts` | The public name, for example `api.example.com` (several: separated by `;`) | Missing, empty or `*`: **refuses to start** in Production. A wrong name: every request gets 400 |
| `Proxy__Enabled` | Yes. `true` behind a proxy, `false` only if clients reach the API directly | Missing: **refuses to start** in Production. `false` behind a proxy: `X-Forwarded-*` ignored, the API sees the proxy's address, the per-IP limit applies to everyone together (cascading 429s) |
| `Proxy__KnownProxies__0` or `Proxy__KnownNetworks__0` | Address or CIDR network of the proxy, as seen by the API | Empty: only loopback is trusted, so nothing behind a remote proxy. Invalid value: refuses to start |
| `Proxy__ForwardLimit` | `1` (default); more only with a chain of trusted proxies | |
| `RateLimiting__Enabled`, `RateLimiting__Auth__*`, `RateLimiting__Writes__*`, `RateLimiting__SensitiveWrites__*` | Keep the defaults (60 per minute, 60 per minute, 30 per 10 minutes) | `Enabled=false` turns off every limit: avoid online. Several people on the same address (carrier mobile network) share the `/auth` limit |
| `RateLimiting__Reads__*`, `RateLimiting__Search__*`, `RateLimiting__Photos__*` | Keep the defaults, per minute: 600 reads per user, 180 searches per user, 3,000 photo files per client address | Too low: ordinary use gets 429 (lists that stop refreshing, photos that stay blank). Everyone on the same address shares the photo limit, and all users do if the proxy is not declared. A value below 1: refuses to start |
| `RateLimiting__CalendarFeed__*` | Keep the default: 300 per 10 minutes, per client address (the anonymous calendar feed, ADR 0059) | Too low: calendar apps get 429 and stop refreshing. A value below 1: refuses to start |
| `Admin__Emails__0`, `__1`… | Emails (verified by Apple or Google) of the administrators | Empty: nobody is an administrator, no organisation can be validated, no report is readable |
| `Admin__ReportEmail` | Optional | No effect for now: no emails are sent (reports are read through `GET /admin/reports`) |
| `Storage__Provider` | `S3` in production (section 1.1) | `Local` (default): photos on the container's disk; without a mounted volume they disappear each time the container is recreated |
| `Storage__S3__ServiceUrl` | With `S3`: the provider's S3 endpoint, an `https` URL | Empty: **refuses to start**. Not an http or https URL: **refuses to start**. Wrong address: the API starts, the first photo fails (500, in the logs) |
| `Storage__S3__Bucket` | With `S3`: the private bucket's name | Empty: **refuses to start**. Missing bucket: the first photo fails (500) |
| `Storage__S3__Region` | With `S3`: the signing region given by the provider | Empty: **refuses to start** |
| `Storage__S3__AccessKeyId`, `Storage__S3__SecretAccessKey` | With `S3`: a key limited to the bucket; the secret only in the secret manager or `.env` | Empty: **refuses to start**. Wrong key: the first photo fails (500) |
| `Storage__Local__Path` | Only with `Local`: keep `/data/photos` and mount the volume there | Another path that is not mounted: photos disappear each time the container is recreated |
| `Photos__ThumbnailSide`, `Photos__DraftLifetime`, `Photos__MaxDraftsPerUser`, `Photos__RemovedRetention` | Keep the defaults (640, `1.00:00:00`, 20, `90.00:00:00`; the last one is the longest the files of removed content are kept) | Out-of-range values are brought back into range; an unreadable value **refuses to start** |
| `BackgroundJobs__Enabled`, `BackgroundJobs__Interval` | Keep `true` and `00:01:00` | `false`: no more walk reminders, weekly streaks, care follow-up (end of cares, reviews) or purges (drafts, removed files, expired tokens and identity holds: these then stay beyond the announced period) |
| `Auth__AllowDevLogin`, `DemoData__Enabled` | Do not set them (or `false`) | True outside `Development`, `Testing` and `Demo`: **refuses to start** |
| `ASPNETCORE_ENVIRONMENT` | Keep `Production`: it is the only name that runs every startup check (see below) | `Development`, `Testing` and `Demo` allow the test login and the demo data: never set them here. Another name (`Staging`…) refuses both, but skips the checks reserved to `Production` |
| `ASPNETCORE_URLS` | Do not set it with the image | It takes precedence over the image's port; the image's health check would no longer follow it |
| `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | Never set it | Trusts any sender of `X-Forwarded-For` |

Which startup checks apply depends on the environment name:

| Check (refuses to start) | `Production` | Another name (`Staging`…) | `Demo` | `Testing` | `Development` |
| --- | --- | --- | --- | --- | --- |
| Test login or demo data enabled | yes | yes | allowed | allowed | allowed |
| Signing key missing or too short | yes | yes | yes | yes | yes |
| Identity hold key too short, or retention out of range | yes | yes | yes | yes | yes |
| Development signing key or development identity hold key; empty connection string; missing time zone | yes | yes | yes | yes | no |
| `Notifications__Provider=Log`; no Apple and no Google audience; `AllowedHosts` missing or accepting any host; `Proxy__Enabled` not set; `Auth__IdentityHold__Key` not set | yes | **no** | no | no | no |

So a pre-production server named `Staging` starts with notifications that go nowhere, any `Host` accepted, an undeclared proxy and no identity hold: set these values by hand there. `Demo` is for the [hosted demo](hosted-demo.md) only; it also applies the migrations at startup.

The `Europe/Paris` time zone is provided by the image; on another base (without the image), install `tzdata` or the API refuses to start.

When the API refuses to start, the container stops (code 134) while logging the full list of errors: `docker logs <container>`.

## 3. Going online and updates

The commands below assume the Docker Compose example ([`api/deploy/docker-compose.production.example.yml`](../api/deploy/docker-compose.production.example.yml)), to be copied and adapted; on a managed platform, the same steps are done with its tools (see section 7). `dc` stands for `docker compose -f docker-compose.production.example.yml`.

### 3.1 First deployment

1. **Server.** Docker and Compose installed, ports 80 and 443 open, a DNS record from the public name to the server, a firewall that lets nothing else through (above all not 5432).
2. **Configuration.** In `api/deploy/`, create `.env` from `api/.env.example` plus `POSTGRES_PASSWORD` (`openssl rand -hex 24`), `API_DOMAIN` and `DOGO_VERSION`; permissions `chmod 600 .env`. No development variable.
3. **Image.** `DOGO_VERSION=$(git rev-parse --short HEAD)` (copy it into `.env`), then `dc build api`. The image is built on the server, without a registry.
4. **Database.** `dc up -d db`, wait for the `healthy` state (`dc ps`).
5. **Migrations.** `dc run --rm migrate`. On an empty database, the first migration runs `CREATE EXTENSION IF NOT EXISTS postgis`: the PostGIS image allows it; on a managed database, enable PostGIS first with the provider's administrator account, and the command then has no effect.
6. **Start.** `dc up -d api caddy`. The first TLS certificate takes a few seconds.
7. **Checks** (3.3).

### 3.2 Update

Order to follow:

1. **Backup** (section 4): at minimum the `pg_dump` of the database, note the current tag (`DOGO_VERSION`).
2. **Fetch the code** (`git pull`) and set the new tag: `DOGO_VERSION=$(git rev-parse --short HEAD)`, copied into `.env`.
3. **Build the image**: `dc build api`. The old image stays on the machine, it is the rollback.
4. **Stop the API**: `dc stop api` (service interruption during the next two steps, a few seconds).
5. **Apply the migrations**: `dc run --rm migrate`. The bundle does nothing if there is nothing to apply ("No migrations were applied"). It takes a database lock: two simultaneous runs do not get in each other's way.
6. **Start**: `dc up -d api`. Old images are cleaned up later (`docker image prune`).
7. **Checks** (3.3).

**Update that brings `AddIdentityHolds`** (ADR 0075): add `Auth__IdentityHold__Key` to `.env` before step 6, otherwise the API refuses to start in Production. The migration only adds the `identity_holds` table: the previous code runs with it, so a code-only rollback stays possible.

**Update that brings `AddOrganizationApprovedAt`** (ADR 0078): the migration only adds a column, so a code-only rollback stays possible, but it reopens what the update closed. While the previous code runs:

- the owner of an approved organization can change its name and kind again, and an approval does not compare them with what you read;
- the approvals are not dated: an organization approved, then withdrawn, both during the rollback, comes back with an editable name and kind.

After putting the new version back, first date the missing approvals (the approved organizations are locked without it):

```sql
UPDATE organizations AS o SET approved_at = o.created_at
WHERE o.approved_at IS NULL
  AND (o.status = 'Approved'
       OR (o.status = 'Rejected'
           AND (EXISTS (SELECT 1 FROM walks AS w WHERE w.organization_id = o.id)
                OR EXISTS (SELECT 1 FROM memberships AS m WHERE m.organization_id = o.id AND m.role <> 'Owner'))));
```

Like the migration, this statement misses an organization approved, then withdrawn, with no walk and no membership other than its owner's: its name and kind stay editable, but its name shows nowhere publicly (ADR 0078, Consequences).

Then read again the name and kind of every organization approved once, since any of them may have changed during the rollback. Withdraw the approval of one whose name or kind you do not accept, with the reason (section 5, "Organizations to validate"); its owner then asks for a change:

```sql
SELECT id, name, kind, status FROM organizations
WHERE status = 'Approved' OR approved_at IS NOT NULL ORDER BY name;
```

This last statement was not run while writing this guide.

**Update that brings `AddOrganizationChangeRequests` and `AddOrganizationDecisionDates`** (ADR 0078):

- **Ship both in the same release.** With the first alone, owners can file requests that nobody can answer, and an approval withdrawn in the meantime has no date: the administrator's lists then show the request as the last event, although the withdrawal came later.
- **Ship them with the owner's screens of the app** (ADR 0080). Until those are installed, an owner has no way in the app to ask for another name or kind, and the correction by hand in the database is no longer part of this guide.

The second migration only adds columns, so a code-only rollback stays possible. While the previous code runs, an administrator cannot answer the change requests, the refusals take no reason, and no date is recorded except that of a first approval. The dates and the reason of an earlier decision stay on the row, where they would pass for those of the new one. After putting the new version back, run these statements **once, together and in this order**:

```sql
BEGIN;
-- A first approval given during the rollback: its date is known.
UPDATE organizations SET last_approved_at = approved_at
WHERE last_approved_at IS NULL AND approved_at <> created_at;
-- Approved again during the rollback: the date kept is the one of an earlier approval.
UPDATE organizations SET last_approved_at = NULL
WHERE status = 'Approved' AND last_approved_at < GREATEST(rejected_at, resubmitted_at);
UPDATE organizations SET rejected_at = NULL, rejection_reason = NULL, resubmitted_at = NULL
WHERE status = 'Approved';
-- Refused during the rollback: the date and the reason kept are those of an earlier refusal.
UPDATE organizations SET rejected_at = NULL, rejection_reason = NULL
WHERE status = 'Rejected' AND rejected_at < GREATEST(approved_at, resubmitted_at);
COMMIT;
```

The dates that are not known are then empty. Three cases leave no trace in the row and stay wrong, so write down the decisions you take during the rollback and clear these fields by hand:

- an approval withdrawn, then given again, both during the rollback: `last_approved_at` keeps the date of the earlier approval;
- an organization already approved once, then approved again and withdrawn, both during the rollback: `last_approved_at` too, and, if it was already `Rejected` when the rollback started, `rejected_at` and `rejection_reason`, which keep those of that earlier decision;
- an organization decided on, then closed, both during the rollback: any of these fields may be that of an earlier decision.

These statements were run on a test database, on rows left as the previous code leaves them; never on a deployed one.

At each upgrade of the .NET SDK or runtime, re-read the release notes and rebuild the image without cache (`dc build --no-cache --pull api`): the base tag (`10.0-noble`) receives security fixes at each rebuild.

### 3.3 Checks after deployment

Replace `$API` with the public address (`https://api.example.com`).

```bash
API=https://api.example.com

# 1. The API answers and the database is reached (expected: 200 {"status":"Healthy"})
curl -sS -i $API/api/v1/health

# 2. The test login does not exist (expected: 404)
curl -sS -o /dev/null -w '%{http_code}\n' -X POST $API/api/v1/auth/dev \
  -H 'Content-Type: application/json' -d '{"subject":"x","displayName":"x"}'

# 3. A protected route requires a token (expected: 401)
curl -sS -o /dev/null -w '%{http_code}\n' $API/api/v1/me

# 4. Security headers (expected: strict-transport-security and x-content-type-options)
curl -sS -I $API/api/v1/health | grep -i -E 'strict-transport|x-content-type'

# 5. A foreign Host header is rejected (expected: 400)
curl -sS -o /dev/null -w '%{http_code}\n' --resolve other.example.com:443:$(dig +short api.example.com | head -1) \
  https://other.example.com/api/v1/health

# 6. HTTP redirects to HTTPS (expected: 308 or 301)
curl -sS -o /dev/null -w '%{http_code}\n' http://api.example.com/api/v1/health

# 7. An unknown photo: 404, with the headers of the photos route
curl -sS -i $API/photos/00000000000000000000000000000000.jpg | head -5

# 8. The certificate is valid and does not expire soon (expected: a date in 60 to 90 days)
echo | openssl s_client -connect api.example.com:443 -servername api.example.com 2>/dev/null | openssl x509 -noout -enddate
```

Then, on the server: `dc ps` (api `healthy`), `dc logs --tail 50 api` (no error), and, from the installed app, a real Apple or Google sign-in, the creation of a dog with a photo, then a restart (`dc restart api`): the photo must still be displayed.

### 3.4 Rollback

- **Code only** (no migration in the update, or a migration compatible with the old code): put the old tag back (`DOGO_VERSION=<previous>` in `.env`) then `dc up -d api`. The previous image is still on the machine; otherwise, `git checkout <commit>` and `dc build api`.
- **With a migration**: a migration cannot be undone on its own without risk. Two ways:
  1. *Restore the pre-update backup* (section 4): safe, loses the data written since. This is the default way for a pilot.
  2. *Step the schema down*: `dc run --rm migrate <NameOfTheLastGoodMigration>` (the service already has `./efbundle` as its entry point) runs the `Down` methods of the following migrations, with their possible data loss (dropped column). Reserve it for a migration that has been reviewed.
- Before any update, re-read the added migrations (`api/src/Uzu.Api/Infrastructure/Persistence/Migrations/`): a dropped or renamed column cannot be recovered without a backup. A migration that only adds is compatible with the old code.

## 4. Backups

Two things to back up: the **database** and the **photos** (the volume with `Local`, the bucket with `S3`). The rest (image, configuration) can be rebuilt from the repository and the secret manager: keep a copy of `.env` off the server.

| What | Frequency | Retention | Command |
| --- | --- | --- | --- |
| Database | Every night, plus before each update | 7 daily, 4 weekly | `dc exec -T db pg_dump -U dogo -Fc dogo > dogo-$(date +%F-%H%M).dump` |
| Photos | Every night | Same | `docker run --rm -v dogo-production_photos:/photos:ro -v "$PWD":/backup alpine tar czf /backup/photos-$(date +%F).tgz -C /photos .` |

- **Photos in a bucket (`S3`).** Copy the bucket to another location every night (for example `rclone sync` to a second bucket or another provider, in the European Union, with its own key), or enable the provider's versioning if it offers it. The `tar` command above only applies to the `Local` volume.
- **Order.** Back up the database **first**, the photos after: the file of a photo referenced by the database then always exists in the photos copy. The reverse would leave links to missing photos. Extra orphan photos are harmless.
- **Off the server.** Copy each backup somewhere other than the machine (another host or object storage, for example with `rclone` or `restic`); a backup on the disk that fails is useless. Encrypt the copy: it contains personal data.
- **Host snapshots** (whole disk): a complement, not the main backup; a copy of the disk of a running database may be inconsistent.
- **Schedule** with `cron` on the server (a script that chains dump, photos, copy, deletion of old ones) and make it fail loudly: a non-zero exit code sent to an alert (see section 5).

**Restore test** (before opening to testers, then once a month): on a test database, never on production.

```bash
dc exec db createdb -U dogo dogo_restore
dc exec -T db pg_restore -U dogo -d dogo_restore --no-owner < dogo-YYYY-MM-DD-HHMM.dump
dc exec db psql -U dogo -d dogo_restore -c 'select count(*) from users' -c 'select count(*) from walks'
dc exec db dropdb -U dogo dogo_restore
# Photos: extract the archive into an empty folder and open a photo
mkdir /tmp/photos-test && tar xzf photos-YYYY-MM-DD.tgz -C /tmp/photos-test && ls /tmp/photos-test | head
```

The numbers must match those of production, and `select postgis_version()` must answer. Note the duration: it is the real recovery time.

## 5. Minimal monitoring

- **Health.** `GET /api/v1/health` (200 if the database answers, 503 otherwise). Connect a free probe service (UptimeRobot, Better Stack, Healthchecks.io…) to this URL with an email alert; not verified here: choose from their official sites. The image carries its own check (`docker ps` shows `healthy`).
- **Logs.** On standard output, in .NET console format: `dc logs -f api`. The useful levels: `warn` and `fail`. With Compose, limit their size (`logging: driver: local` or `max-size`) so as not to fill the disk. The logs contain neither device tokens nor message text (except at Debug level). A `Cannot load library libgssapi_krb5.so.2` message at startup is harmless (the PostgreSQL driver looks for Kerberos, which is unused).
- **Disk.** Monitor the space (`df -h`, `docker system df`): photos, local backups and logs fill it. Alert at 80%.
- **Reports** (specification §4.7): no email is sent; each report writes only its identifier and type to the log, and sends a push notification to the administrators, except its author. Handle them in the app, signed in with an account listed in `Admin__Emails`: « Profil », section « Administration », « Signalements » ([ADR 0049](adr/0049-content-reports-and-moderation.md)). The API does the same with an administrator token: `GET /api/v1/admin/reports` (status `Open` by default), `PATCH /api/v1/admin/reports/{id}` to close one. Look at them at least daily during the pilot: a push notification can be missed.
- **Organizations to validate and changes of name or kind** ([ADR 0078](adr/0078-name-and-kind-of-an-approved-organization.md)). The administrators, except the author, receive a push notification when an organization is sent, sent again, or asks for another name or kind. It names nobody, and it can be missed: look at the two lists at least daily during the pilot. Nothing is done in the database any more. Handle them in the app, signed in with an account listed in `Admin__Emails`: « Profil », section « Administration », « Organisations » ([ADR 0080](adr/0080-organization-screens-validated-on-28-december-2026.md)). The API does the same with an administrator token (below). Rules: [V2 specification](specification-v2.md#414-map-and-typed-organizations), §4.14; every field: [`api/README.md`](../api/README.md).
  1. **What waits.** `GET /api/v1/admin/organizations` (the organizations, oldest sending first) and `GET /api/v1/admin/organization-change-requests` (the changes, oldest first).
  2. **Read one.** `GET /api/v1/admin/organizations/{id}` or `GET /api/v1/admin/organization-change-requests/{id}`: the page, the owner, the earlier refusal, the earlier requests.
  3. **Decide on an organization.** `POST …/organizations/{id}/approve` with the name and kind you read, `{ "name": "…", "kind": "…" }` (409 `organization.changed_since_review` if they changed meanwhile: read it again), or `POST …/organizations/{id}/reject` with `{ "reason": "…", "expectedStatus": "…" }`: the reason, 3 to 500 characters, and the status you read, `Pending` to refuse the organization or `Approved` to withdraw its approval (409 `organization.decided_meanwhile` if it changed meanwhile: read it again). A withdrawal: page hidden, no new registration, weekly walks stopped, walks already planned kept under its name.
  4. **Decide on a change.** `POST …/organization-change-requests/{id}/accept` applies the name and kind together; `POST …/organization-change-requests/{id}/decline` takes a `{ "reason": "…" }`.

  The owner receives each answer, with the reason as you wrote it: it can be read on a locked phone. Only an owner can ask for another name or kind, in the app (« Modifier l'organisation », then « Demander un changement »); an administrator cannot do it for them.
- **Administrator token.** The `/admin` routes require an access token for your account (listed in `Admin__Emails`). The app does not display it. As a last resort, sign it yourself with the signing key, for 15 minutes, reading the key from the environment (never as a command argument):

  ```bash
  export DOGO_KEY='…'   # the value of Auth__Jwt__SigningKey; do not leave it in the shell history
  python3 -I - <<'EOF'
  import base64, hashlib, hmac, json, os, time
  b = lambda d: base64.urlsafe_b64encode(d).rstrip(b"=").decode()
  now = int(time.time())
  head = b(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
  body = b(json.dumps({"sub": "<user-id>", "iss": "dogo-api", "aud": "dogo-app",
                       "iat": now, "nbf": now, "exp": now + 900}, separators=(",", ":")).encode())
  sig = b(hmac.new(os.environ["DOGO_KEY"].encode(), f"{head}.{body}".encode(), hashlib.sha256).digest())
  print(f"{head}.{body}.{sig}")
  EOF
  ```

  The user identifier is read from the database (`select id from users where email = '…'`). Neither the reports nor the organizations need this token any more, since the app has screens for both (ADR 0049, ADR 0080): it is a last resort.
- **Notifications.** If no notification arrives, look in the logs for errors sending to Expo; they are logged without breaking requests (ADR 0019). Notifications queued at the time of a restart are lost.

## 6. Checklist before opening to testers (API side)

- [ ] The API runs in `Production`; `/api/v1/auth/dev` answers 404; `DemoData__Enabled` and `Auth__AllowDevLogin` are not set.
- [ ] The signing key was generated for this deployment, is in no repository file, and a copy is in the password manager.
- [ ] `Auth__IdentityHold__Key` was generated for this deployment, differs from the signing key, and a copy is in the password manager (losing it drops the suspensions and blocks being held).
- [ ] `AllowedHosts` is the public name; another `Host` gets 400.
- [ ] Valid TLS (grade A expected on a test such as SSL Labs, not verified here), HTTP redirects to HTTPS, HSTS present.
- [ ] `Proxy__Enabled=true` with the right proxy address: check in the logs or with a test that two different clients do not have the same address as seen by the API (otherwise the rate limit mixes them up).
- [ ] `Notifications__Provider=Expo`; a real notification received on a physical device (join a walk with two accounts).
- [ ] Real Apple and Google sign-in tried from the test app, with the right audiences.
- [ ] `Admin__Emails` contains your address; the notification of a new test organisation was received, the organisation was validated in the app (« Profil », section « Administration », « Organisations »), a change of its name was requested by its owner then answered there, and a test report was read in « Signalements ».
- [ ] An uploaded photo survives `restart` and the recreation of the container; it no longer contains a GPS position (ADR 0032).
- [ ] The database and photo backups run, are copied off the server, and a restore has been **tried**.
- [ ] An external probe monitors `/api/v1/health` and sends an alert that reaches you.
- [ ] The firewall exposes only 80, 443 (and SSH, by key only); the database is not reachable from the Internet.
- [ ] The disk has room to spare (photos: a few hundred KB each, 2,048 px at most).
- [ ] A written recovery plan: who does what if the API goes down on a weekend evening, and the measured restore time.
- [ ] Outside the API, but blocking for testers: the API address in the mobile app, the final legal texts (the plan gives them as provisional) and the personal data declaration (GDPR, host and subcontractors to be confirmed).

## 7. Choosing a host

Pilot constraints: a small instance (512 MB to 2 GB of memory), PostgreSQL with **PostGIS**, a **persistent volume** for the photos (or, since ADR 0046, an S3 bucket in the European Union: section 1.1) and **a single instance** (section 1), data **in the European Union**, the cost of a pilot. Prices taken from the official sites on 18 and 19/11/2026, **excluding tax** unless stated, to be confirmed before committing. "Not verified" marks what I could not read.

| Option | Nature | PostGIS | Persistent volume | EU region | Monthly order of magnitude for the pilot |
| --- | --- | --- | --- | --- | --- |
| **A. Hetzner Cloud + Docker Compose** | Virtual private server, everything to manage yourself | `postgis/postgis` image in Compose (x86 only; the ARM range does not fit) | Server disk; daily server backups offered (7 slots, the attached volume is not part of them) | Germany (Falkenstein, Nuremberg) and Finland (Helsinki) | CPX12 (2 GB): €9.99 (Helsinki) or €11.99 (Germany); backups from €1.10; so about €12 to 15 |
| **B. Railway** | All-in-one managed platform (API, volume, database) | Separate PostGIS template in their catalogue (the default PostgreSQL template has none) | One volume per service, 5 GB at most on the Hobby plan; redeploy with a short interruption; no replicas with a volume | A single European region: Amsterdam (EU West Metal) | Hobby $5 per month, resources included up to $5; RAM $10/GB/month, CPU $20/vCPU/month, volume $0.15/GB/month: about $10 to 15 (computed from the price list, not measured) |
| **C. Render** | Managed platform + managed database | Yes, through `CREATE EXTENSION postgis` (not verified: the rights needed are not documented) | Disk on a paid service, one instance, no zero-downtime deployment, automatic backup every 24 h kept for 7 days | Frankfurt (only European region) | Not verified: the pricing page could not be read |
| **D. Fly.io** | Container platform; managed database optional | Yes on their managed database, to choose at creation | Volume attached to one machine, $0.15/GB/month; daily backup kept 5 days by default, not recommended as the main backup | API in Paris (`cdg`); managed database only in Amsterdam, Frankfurt or London | 512 MB machine: $4.39; "Basic" managed database: $38; so about $45 with the managed database |
| **E. Separate managed database: Scaleway** | Managed PostgreSQL database + small machine for the API | Yes (enabled through `CREATE EXTENSION postgis`) | On the API machine, like option A | France (Paris); other European regions (not verified here) | "DB-DEV-S" database node at €0.0156/h, about €11.4/month, plus storage, plus a machine (not verified: the pricing pages could not be read, this figure comes from a search result excerpt) |
| **F. Microsoft Azure** (Container Apps + PostgreSQL flexible) | Managed services from a large provider | Yes (PostGIS 3.6.4 on PostgreSQL 14 to 18, after adding it to the `azure.extensions` list) | Azure Files share mounted in the container (the storage supports several containers; we keep one replica) | Several European regions (not listed here) | Not verified; the heaviest set of services to configure for a pilot |
| **Ruled out: Scalingo** | Managed French platform | Yes | **No**: the container disk is temporary and lost at each restart; they recommend object storage | — | Unusable as is: ADR 0010 requires a persistent disk |

Sources: [Hetzner Cloud, Regular Performance plans](https://www.hetzner.com/cloud/regular-performance/) (prices, locations, backups), [Hetzner, backups and snapshots](https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/); [Railway, pricing](https://docs.railway.com/pricing/plans), [volumes](https://docs.railway.com/volumes/reference), [regions](https://docs.railway.com/deployments/regions), [PostgreSQL](https://docs.railway.com/databases/postgresql); [Render, PostgreSQL extensions](https://render.com/docs/postgresql-extensions), [disks](https://render.com/docs/disks), [regions](https://render.com/docs/regions); [Fly.io, pricing](https://fly.io/pricing), [volumes](https://docs.fly.io/volumes/overview), [Managed Postgres](https://docs.fly.io/mpg), [regions](https://docs.fly.io/reference/regions); Scaleway: [PostGIS tutorial](https://www.scaleway.com/en/docs/tutorials/postgis-managed-databases) and [managed database pricing](https://www.scaleway.com/en/pricing/managed-databases-pricing/) (these pages refuse automatic reading: only search excerpts were seen); [Azure, PostGIS on PostgreSQL flexible](https://learn.microsoft.com/azure/postgresql/extensions/concepts-extensions-versions) and [allow list](https://learn.microsoft.com/azure/postgresql/extensions/how-to-allow-extensions), [Azure Container Apps, volumes](https://learn.microsoft.com/azure/container-apps/storage-mounts); [Scalingo, file system](https://doc.scalingo.com/platform/app/filesystem) and [PostgreSQL](https://doc.scalingo.com/databases/postgresql/overview).

**What I could not verify:** the prices of Render and Azure; the prices and the extension-creation rights of Scaleway (pages inaccessible to the tool); the personal data processing terms (processing contract, GDPR) of each provider; the real availability of a PostGIS template on Railway at the time of the trial; the exact cost of a pilot, which depends on outbound traffic and storage; the behaviour of the image on the ARM range (PostGIS is not published there by the official image, see `api/README.md`). Do not take these prices as a quote either: re-read them on the day of the order.

**Notes on the image.** The API image runs with the `app` user (uid 1654); platforms that mount their volumes as `root` (Railway documents it: variable `RAILWAY_RUN_UID=0` for a non-root image) need one more setting, or relaxing this user. The image is built for the machine that builds it (amd64 or arm64): build on the target machine, or with `docker buildx build --platform linux/amd64`.

### Recommendation

**Option A: a Hetzner Cloud server with Docker Compose** (a 2 GB CPX12 in a German or Finnish data centre), adding the server backups and a daily copy of `pg_dump` and the photos to storage off the server.

- *Lowest and clearest cost* for a few dozen users: one invoice line, about €12 to 15 per month, with no consumption to watch.
- *Matches the decided constraints exactly*: one instance, a persistent disk (ADR 0010 needs no change), PostGIS with the official image already used in development, data in Germany or Finland.
- *The example file is ready*: the image, the migration bundle and the TLS proxy work together; the procedure in section 3 is the one that was tried.
- *The price to pay*: the system, the server's security updates, the firewall, the backups and the alerts are the project owner's responsibility. Enable Ubuntu's automatic security updates (`unattended-upgrades`), allow SSH by key only, and keep up the checklist of section 6.

If the project owner prefers to administer nothing, **option B (Railway)** is the fastest to set up (one service, one volume, one PostGIS template) for a comparable cost, with two reservations: a single European region (Amsterdam) and the volume permissions setting. Option C (Render) is equivalent with a more conventional managed database (Frankfurt), provided the prices are checked. Option E (Scaleway) is the one to pick if **France** is a data location requirement. The decision is up to the project owner; it becomes an ADR only once made.
