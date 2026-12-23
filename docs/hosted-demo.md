# Uzu — Putting the demo online for free (Render + Supabase)

**Version:** 0.1 · 20/11/2026 · to show Uzu from an iPhone, without the computer running

This guide is for someone doing it for the first time. It puts a **demonstration API** online with fictional data, **for free**, and follows [ADR 0043](adr/0043-hosted-demo.md). It is **not** a production guide: for a real deployment, see the [deployment guide](deployment.md). The iPhone part (Xcode build) is in the [mobile README](../mobile/README.md#demo-build-on-an-iphone-with-a-free-apple-id).

**"Not verified" notes.** The demo was put online on 22/11/2026 by following this guide, but the notes below have not been re-read since. When the guide was written, no account had been created and nothing had been deployed. What comes from the official documentation is linked to its source; what I could not confirm is marked **not verified**: the exact button names may have changed, and each free plan may change. When in doubt, the official page wins.

## 0. Overview

```
iPhone (Release build, free Apple ID)
        │ HTTPS
        ▼
Render, free service ── API .NET, ASPNETCORE_ENVIRONMENT=Demo
        │                         │
        ▼                         ▼
Supabase Postgres + PostGIS    Supabase Storage (S3 API): photos
        ▲
Supabase scheduled job (pg_cron + pg_net) ── GET /api/v1/health every 10 minutes
```

What you need: a **GitHub** account with the `uzu` repository and the `feat/demo-hebergee` branch pushed, an email address for the two accounts to create (Supabase, Render), `curl` and `openssl` in the Mac terminal, and `jq` (optional, to read the responses). Plan for one hour the first time, including several minutes of waiting while the image is built.

Keep these in a password manager, **never in the repository or in a conversation**: the database password, the S3 keys, the token signing key.

## 1. Supabase: the database and the photos

In order:

### 1.1 Create the project

1. Create an account on [supabase.com](https://supabase.com), then a project **in a European Union region** (Frankfurt, `eu-central-1`, is the closest to Render, which will also be set to Frankfurt). The `uzu-demo` project was in fact created in Ireland (`eu-west-1`): each query then crosses regions, about 22 ms measured per query on 2026-12-03 (see `plan-performance.md`).
2. Choose a database password **without special characters** (letters and digits, 24 characters: `openssl rand -hex 12`): it ends up in a connection string where `;` and `=` cause problems. Write it down.
3. Note the **project reference** (a string of letters, visible in the dashboard address and in the settings): it is called `<ref>` below.

The free plan allows two active projects, 500 MB of database, 1 GB of storage ([Supabase billing](https://supabase.com/docs/guides/platform/billing-on-supabase)).

### 1.2 Enable PostGIS

The API needs it; its first migration runs `CREATE EXTENSION IF NOT EXISTS postgis`, which then needs no extra rights ([ADR 0038](adr/0038-production-image-and-migrations.md)). In the dashboard, **SQL Editor**, run:

```sql
create extension if not exists postgis with schema extensions;
```

(or Database > Extensions > `postgis`, keeping the proposed `extensions` schema; [Supabase PostGIS documentation](https://supabase.com/docs/guides/database/extensions/postgis)). Check: `select postgis_version();` returns a version number.

> **Not verified.** With PostGIS in the `extensions` schema, the API migrations create `geography` columns without a schema name: this works if `extensions` is in the `search_path` of the connecting role, which is the usual Supabase setting but which I did not try with the pooler role. If the first migration fails with "type "geography" does not exist", run `alter database postgres set search_path to "$user", public, extensions;` in the SQL Editor, then restart the Render service (section 2.5).

### 1.3 The photos bucket and the S3 keys

1. **Storage** > new bucket named `photos`, **private** (do not tick "public"): the API relays the bytes, so the bucket does not need to be readable from outside.
2. Storage settings page (`/dashboard/project/_/storage/settings`): create an **S3 access key** ("S3 Access Keys"; the exact label is **not verified**). Note the **Access Key ID** and the **Secret Access Key**: the secret key is shown only once.
3. S3 configuration page (`/dashboard/project/_/storage/s3`): note the **endpoint address** and the **region**. The address has the form `https://<ref>.storage.supabase.co/storage/v1/s3` ([Supabase S3 documentation](https://supabase.com/docs/guides/storage/s3/authentication)); the region is the project's region, for example `eu-central-1`.

This key gives **full rights on all buckets** of the project and ignores the access rules (RLS): it must only be in the Render configuration.

### 1.4 The database connection string

1. **Connect** button in the dashboard, connection strings tab: choose the **Session pooler** (port **5432**). Why not the "direct connection": on the free plan it is reachable only over IPv6, while the session pooler is reachable over IPv4; and not the "Transaction pooler" (port 6543), which does not suit an API that keeps its connections ([documentation](https://supabase.com/docs/guides/database/connecting-to-postgres)). I do not know whether Render can reach IPv6: **not verified**, hence the pooler.
2. Copy the **host** as displayed: `aws-<n>-<region>.pooler.supabase.com`, whose number `<n>` cannot be guessed.
3. Write the string for the API (Npgsql format, not the Supabase `postgresql://` URL):

```
Host=aws-0-eu-central-1.pooler.supabase.com;Port=5432;Database=postgres;Username=postgres.<ref>;Password=<password>;SSL Mode=Require;Trust Server Certificate=true;Minimum Pool Size=2;Maximum Pool Size=7;Keepalive=30;Connection Idle Lifetime=300
```

The pool settings at the end keep two connections open (the API opens them at startup), allow seven at most (in session mode each connection holds one client of the pooler, whose default size is 15, and a deployment runs two instances for a moment), and ping an idle connection every 30 seconds ([Npgsql: connection parameters](https://www.npgsql.org/doc/connection-string-parameters.html)). **Not verified**: whether the Supabase pooler closes idle clients on its side.

The user is `postgres.<ref>` (with the dot and the reference), not `postgres`. `SSL Mode=Require` encrypts the connection; `Trust Server Certificate=true` prevents the API from rejecting the Supabase certificate, which is not signed by an authority known to the system ([Npgsql: security](https://www.npgsql.org/doc/security.html), [Supabase: SSL](https://supabase.com/docs/guides/platform/ssl-enforcement)). **Not verified**: I did not try the connection; if the API complains about the certificate without this option, it was missing; this is the simplest string, but it does not check the identity of the server. The strict variant would be to provide the Supabase certificate through `Root Certificate=…`: it requires embedding it in the image, which is out of scope for a demo. A database that holds real data needs it: see [before production](before-production.md), section 13.

### 1.5 Close the Supabase data API (required)

By default, Supabase exposes a REST API on the tables of the `public` schema, which includes those of the Uzu API. The API's migrations do not enable row-level security on these tables, and Supabase gives its public roles full rights on new tables of this schema by default: with the data API on, anyone who has the project's public key could read and write every table without going through the Uzu API.

We do not use it, so **turn it off before putting any data in**: in the dashboard, open the Data API page of the project and switch off **Enable Data API** ([Supabase: securing your API](https://supabase.com/docs/guides/api/securing-your-api); the place of the page in the menus is **not verified**). The Uzu API connects to the database directly and is not affected. Check it on an existing demo too.

### 1.6 The demo photo pack

The pictures of the demonstration set are chosen by hand ([ADR 0061](adr/0061-demo-pictures-from-a-curated-manifest.md)); their files are not in the repository, and almost none has an address to download it from. Without them, the generation draws nearly every picture. The API reads them from the `photos` bucket, under `demo-pack/`, **with no setting to add on Render**.

Upload them once from the Mac, from the folder of the photo pack (and again when the manifest changes). In the terminal (zsh), the keys being typed rather than written in a command, so that they stay out of the shell history:

```zsh
cd api
export Storage__S3__ServiceUrl='https://<ref>.storage.supabase.co/storage/v1/s3'   # section 1.3
export Storage__S3__Region='eu-central-1'                                          # section 1.3
read -rs "Storage__S3__AccessKeyId?Access Key ID: "; echo
read -rs "Storage__S3__SecretAccessKey?Secret Access Key: "; echo
export Storage__S3__AccessKeyId Storage__S3__SecretAccessKey
dotnet run tools/upload-demo-pack.cs -- <folder of the photo pack>
unset Storage__S3__AccessKeyId Storage__S3__SecretAccessKey
```

The bucket is `photos` unless `Storage__S3__Bucket` says otherwise. Expected last line: `uploaded: …, skipped (already there): …, missing locally: 0, failed: 0`. The script can be run again: what is already there with the same size is skipped. The files stay in the private bucket: the photo API does not serve them, and generating or deleting the demo data never removes them. They count in the 1 GB of storage.

## 2. Render: the API

### 2.1 Create the service

1. Create an account on [render.com](https://render.com) and give it access to the `uzu` GitHub repository (Render offers to install its GitHub app on the repository). The free plan may ask for a bank card at sign-up: **not verified**.
2. **New** > **Web Service** > `uzu` repository. Fill in (labels **not verified** to the letter):

| Field | Value |
| --- | --- |
| Name | `uzu-demo` (gives the address `https://uzu-demo.onrender.com`, or a similar one if the name is taken) |
| Language / Runtime | **Docker** |
| Branch | `feat/demo-hebergee` (or the branch to show) |
| Region | **Frankfurt (EU Central)** |
| Root Directory | `api` |
| Dockerfile Path | `./Dockerfile` |
| Docker Build Context Directory | `.` |
| Instance Type | **Free** |
| Health Check Path (Advanced) | `/api/v1/health` |

**Why these values.** The Dockerfile and its context are the `api/` folder ([ADR 0038](adr/0038-production-image-and-migrations.md)); Render evaluates the Dockerfile path and the context **relative to the Root Directory** ([Render: monorepo support](https://render.com/docs/monorepo-support)). The health check sends a GET request every few seconds and expects a 2xx or 3xx code in under 5 seconds; after 60 seconds of failures, Render restarts the instance ([Render: health checks](https://render.com/docs/health-checks)). It uses the service's `onrender.com` address as the `Host` header.

3. Do not click "Create" before the next section: the environment variables are set at creation (otherwise the first start fails, which is harmless but wastes five minutes).

### 2.2 The environment variables

In the **Environment Variables** section (mark the secrets as such if Render offers it). The keys are those of [`api/.env.example`](../api/.env.example):

| Variable | Value | Note |
| --- | --- | --- |
| `ASPNETCORE_ENVIRONMENT` | `Demo` | Exactly this word. The image sets `Production`: this variable takes precedence. |
| `PORT` | `8080` | The image listens on 8080 (`ASPNETCORE_HTTP_PORTS`, set in the Dockerfile; the API itself does not read `PORT`); Render routes to `PORT` (10000 by default), so it must be aligned ([Render: ports](https://render.com/docs/web-services)). |
| `ConnectionStrings__Dogo` | the string from section 1.4 | Secret. |
| `Auth__Jwt__SigningKey` | a random key | `openssl rand -base64 48` in the terminal. Secret, at least 32 bytes. The repository's development key is rejected. |
| `Auth__IdentityHold__Key` | another random key | Optional in the demo ([ADR 0075](adr/0075-suspension-and-blocks-survive-account-deletion.md)): without it the API starts, logs a warning, and a suspended or blocked account starts afresh after a deletion. Secret, at least 32 bytes. |
| `Auth__AllowDevLogin` | `true` | Enables the test login, which the demo app uses ("Se connecter comme…", i.e. "Sign in as…"). |
| `DemoData__Enabled` | `true` | Enables `/dev/demo-data`. Requires `Auth__AllowDevLogin=true`. |
| `Storage__Provider` | `S3` | |
| `Storage__S3__ServiceUrl` | the address from section 1.3 | `https://<ref>.storage.supabase.co/storage/v1/s3` |
| `Storage__S3__Bucket` | `photos` | |
| `Storage__S3__Region` | the region from section 1.3 | for example `eu-central-1` |
| `Storage__S3__AccessKeyId` | the Access Key ID | Secret. |
| `Storage__S3__SecretAccessKey` | the Secret Access Key | Secret. |

**Do not set**:

- `Admin__Emails__*`: in the demo, anyone can sign in through the test login **with the email of their choice**; with a listed address, they would be an administrator. Without this variable, nobody is.
- `Notifications__Provider`, `Auth__Apple__Audiences__*`, `Auth__Google__Audiences__*`: useless in `Demo` (notifications stay in the logs, Apple sign-in is removed from the demo app).
- `ASPNETCORE_URLS`, `ASPNETCORE_FORWARDEDHEADERS_ENABLED`: see the [deployment guide](deployment.md#2-environment-variables).
- `AllowedHosts`: optional; leaving it at its default value avoids any risk that the Render health check is rejected (400). If you set it, use exactly `<service>.onrender.com`. The API requires `AllowedHosts` and `Proxy__Enabled` at startup only in `Production`, not in `Demo`.

**The Render proxy (`Proxy__*`).** Render terminates HTTPS and forwards to the API over HTTP. The API reads `X-Forwarded-For` only from a declared proxy ([ADR 0031](adr/0031-api-hardening.md)), and I was **not able to verify** which address or network Render uses to reach a service, nor whether it does send this header (Render's page on request headers cannot be found). **Do not set `Proxy__*` for the demo.** Consequence, acceptable for a few people: the API sees a single address for everyone, so the per-address rate limit (`/auth`, 60 requests per minute) is **shared** among all visitors, and HSTS is not sent (the API does not know the request was over HTTPS; no effect for a native app). If 429 errors appear during a demonstration with several people, raise the limit: `RateLimiting__Auth__PermitLimit=300`. The limit on photo files (3,000 per minute per address) is shared by all visitors in the same way: if photos stay blank with a crowd, raise `RateLimiting__Photos__PermitLimit`. Never declare `0.0.0.0/0` as a trusted network: any client would choose its own address.

### 2.3 Create, wait, check

1. Click **Create Web Service**. Render builds the Dockerfile image: **several minutes** (.NET SDK, publish, migration bundle). The logs scroll in the Logs tab.
2. On the first start, the API **applies the migrations** (`Applying migration…` in the logs) and then listens. The service becomes "Live" when the health check answers.
3. If the deployment fails, read the start of the logs: the API names configuration errors (missing variable, key too short, `Storage:S3:Bucket is empty but Storage:Provider is S3`…).

### 2.4 Updates

By default, Render redeploys on every push to the chosen branch. Later migrations are applied at startup. To redeploy by hand: **Manual Deploy** > **Deploy latest commit**, or **Restart** to restart without rebuilding.

### 2.5 If there is a problem at startup

| Symptom in the logs | Likely cause |
| --- | --- |
| `ConnectionStrings:Dogo is empty` | variable missing or misnamed (two underscores). |
| `Auth:Jwt:SigningKey is missing…` | key missing or shorter than 32 bytes. |
| `Storage:S3:… is empty but Storage:Provider is S3` | one of the five S3 values is missing. |
| `Auth:AllowDevLogin must not be enabled in the '…' environment` | `ASPNETCORE_ENVIRONMENT` is not exactly `Demo`. |
| SSL certificate or authentication error towards the database | `Trust Server Certificate=true` missing from the string (section 1.4). |
| `password authentication failed` | wrong password or user (`postgres.<ref>`). |
| `type "geography" does not exist` | see the note in section 1.2. |
| Render detects no open port (exact message **not verified**) | `PORT` different from 8080. |

## 3. Keeping the API awake: a scheduled job in Supabase

With no visit for **15 minutes**, a free Render service goes to sleep; waking it takes **about one minute** ([Render: free plan](https://render.com/docs/free)). A call every 10 minutes avoids this, and since `GET /api/v1/health` queries the database, it also keeps some activity there (see "Limits").

The call is made by the database itself, with the `pg_cron` and `pg_net` extensions: no other account is needed. In the SQL editor of the project (replace the address):

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'uzu-keep-awake',
  '*/10 * * * *',
  $$ select net.http_get(
       url := 'https://<service>.onrender.com/api/v1/health',
       timeout_milliseconds := 30000
     ) as request_id; $$
);
```

`net.http_get` gives up after 2 seconds by default: the longer timeout keeps a call to a slow service from being recorded as a failure. A call that times out still reaches Render and wakes the service.

Check that it runs (responses are kept for about six hours):

```sql
select jobname, schedule, active from cron.job;
select status_code, timed_out, error_msg, created from net._http_response order by created desc limit 5;
```

Stop it with `select cron.unschedule('uzu-keep-awake');`. `cron.job_run_details` is never emptied by itself: at six lines per hour it stays small for a demo, delete old lines from time to time.

The job was created on the `uzu-demo` project on 2026-12-03. Before that date nothing kept the API awake: the cron-job.org job described by the first version of this guide was never created.

Render's documentation does not mention keep-awake calls; it only says that any incoming traffic resets the counter. Quota: a service that is always on uses about 744 hours per month out of the **750** of the free plan, which are **shared by all free services** of the account: have only one. If the Supabase project is paused, the job stops with it.

## 4. Checks with curl

Replace the address. If the service was asleep, the first command may take a minute.

```bash
API=https://<service>.onrender.com

# 1. The API answers and the database is reached (expected: 200 and {"status":"Healthy"}).
curl -sS -i $API/api/v1/health

# 2. The test login exists (expected: 200 and an accessToken). The "demo-" prefix is reserved for generated accounts.
curl -sS -X POST $API/api/v1/auth/dev -H 'Content-Type: application/json' \
  -d '{"subject":"essai","displayName":"Essai"}' | jq '{ok: (.accessToken != null), user: .user.displayName}'

# 3. The photo pack (section 1.6) is seen by the service, before touching its data (expected: "found" equal to "entries").
curl -sS $API/api/v1/dev/demo-data/photo-pack

# 4. Generate the demonstration data, photos included (expected: non-zero "counts", photosStored > 0 and photosFailed 0).
#    Allow about five minutes: the pictures are read from the pack or downloaded (8 minutes at most) then stored in the
#    bucket. If curl gives up, the generation goes on; a second POST meanwhile answers 409.
curl -sS -X POST $API/api/v1/dev/demo-data -H 'Content-Type: application/json' -d '{"photos":true}' \
  --max-time 600 | jq

# 5. A photo is served by the API (expected: 200 and an image/… type).
PHOTO=$(curl -sS $API/api/v1/dev/demo-data | jq -r '[.accounts[] | select(.photoUrl != null)][0].photoUrl')
echo $PHOTO
curl -sS -o /dev/null -w '%{http_code} %{content_type}\n' "$API$PHOTO"
```

Then the test that proves the photos are not on Render's ephemeral disk:

```bash
# 6. In Render: Manual Deploy > Restart, wait for "Live", then run command 5 again with the same $PHOTO.
#    Expected: still 200. The data (command 4) is still there: GET $API/api/v1/dev/demo-data gives "exists": true.
curl -sS -o /dev/null -w '%{http_code} %{content_type}\n' "$API$PHOTO"
```

Other useful checks:

```bash
# 7. A protected route requires a token (expected: 401).
curl -sS -o /dev/null -w '%{http_code}\n' $API/api/v1/me

# 8. An unknown photo: 404.
curl -sS -o /dev/null -w '%{http_code}\n' $API/photos/00000000000000000000000000000000.jpg
```

In the Supabase dashboard, **Storage** > `photos` should show files with 32-character names after command 4, next to the `demo-pack` folder.

With the pack in place, the **Generate** button of the app keeps the real photos: it runs the same generation as command 4, which reads them from the bucket. **The app shows a timeout after about 20 seconds; the generation goes on.** Wait a few minutes, then reopen the demo data screen: the new accounts are there once it has ended. Do not tap Generate again meanwhile: a second request is refused. Until the end, the previous data stays; if the generation fails or the service restarts or is redeployed in the middle, it stays for good, and you generate again. If command 3 gives `found: 0`, the pack is not uploaded (or not under `demo-pack/`, or the deployed version is older than this feature: command 3 then answers 404); a 503 means the bucket could not be listed (the Render logs say why). A `photosFailed` above 0 although every picture is found means some could not be read or stored in time: look at the logs, and generate again.

Then, on the iPhone side: [mobile README](../mobile/README.md#demo-build-on-an-iphone-with-a-free-apple-id) with `EXPO_PUBLIC_API_URL=https://<service>.onrender.com`.

## 5. Limits to know

- **Wake-up.** Without calls, the API goes to sleep after 15 minutes and takes about one minute to come back. With the ping from section 3, this is rare. Render may also **restart** a free service at any time: the app must tolerate a slow or failing first request.
- **Database pause.** A free Supabase project **with no activity for one week is paused** ([Supabase: pausing projects](https://supabase.com/docs/guides/platform/free-project-pausing)). The ping calls `/health`, which opens a connection to the database: this should count as activity, **not verified** (according to an answer from a Supabase team member found while searching, real queries count, not mere connections). A paused database makes `/health` answer 503 and Render ends up restarting the API in a loop: reactivate the project from the Supabase dashboard.
- **Quotas.** 750 service hours per month at Render (a service that is always on takes about 744), 500 MB of database and 1 GB of storage at Supabase. Render may **suspend** a free service whose outbound traffic is unusually high (calls to databases or object storage included), and suspends all free services when the free hours or bandwidth are used up ([Render: free plan](https://render.com/docs/free)).
- **Ephemeral disk.** Any local file of the API disappears at each redeploy or restart: this is why the photos are in Supabase Storage. The in-memory notification queue is lost too (already the case elsewhere).
- **The API is open to anyone who knows its address.** The test login lets anyone sign in under any name, and `/dev/demo-data` is anonymous: anyone can generate or delete the demonstration data, or fill the database. Put **only fictional data**, do not share the address, never invite real people. To close it: delete the Render service (or set `Auth__AllowDevLogin=false` and `DemoData__Enabled=false`, but the demo app will no longer be able to sign in).
- **Shared rate limit** (see section 2.2, proxy).
- **Demonstration photos.** The pictures come from the curated manifest of the API ([ADR 0061](adr/0061-demo-pictures-from-a-curated-manifest.md)), read from the photo pack of the bucket (section 1.6), from DiceBear for the drawn avatars, and otherwise are drawn by the API ([API README](../api/README.md#demo-data-development)). In the `Demo` environment the photos have 8 minutes, with nothing to set on Render. Measured in a local container limited to 0.1 CPU and 512 MB, with the whole pack and a local storage and database: a generation took about **4 min 40 s**, every picture was a real one, and the health check kept answering (3.2 s at worst). **Not measured on Render.** If pictures come out drawn although command 3 finds them all, look at the logs; `DemoData__Photos__TotalTimeout` (for example `00:12:00`) gives them more time. Some licences require a credit (CC BY, CC BY-SA): the pictures stay in this private demo and are not to be published.
- **Free Apple ID.** The iPhone build stops opening after 7 days: see the mobile README.
- **Plans change.** Re-read the linked pages before committing.

## 6. Stopping everything

Delete the service in Render, pause or delete the Supabase project, and delete the S3 key (Storage > settings). None of this touches the repository.

## 7. What could not be verified

- The whole real path: Supabase and Render accounts, image build at Render, first migration on Supabase, photos in Supabase Storage. Only S3 storage was tried, **against a local MinIO** (automated tests); Supabase Storage may have particularities that MinIO does not.
- The exact names of the buttons and fields in Supabase and Render.
- `Trust Server Certificate=true` for the Supabase database (section 1.4) and the resolution of `geography` with PostGIS in the `extensions` schema (section 1.2).
- The photo pack on Supabase Storage (listing, reading and upload script were only tried against a local MinIO), and how long a generation with the whole pack takes on Render's free instance.
- The network and the `X-Forwarded-For` header of the Render proxy (section 2.2), hence no `Proxy__*` configuration.
- Whether the health ping is enough to avoid the pause of the Supabase database.
- Whether Render asks for a bank card for the free plan.
- The property names `RequestChecksumCalculation` and `ResponseChecksumValidation` of the AWS SDK for .NET: they are those of version 4.1.2, with which the project compiles and whose tests pass; their documentation page could not be read.

## Sources

- Render: [free plan](https://render.com/docs/free), [web services and ports](https://render.com/docs/web-services), [Docker](https://render.com/docs/docker), [monorepos and root directory](https://render.com/docs/monorepo-support), [health checks](https://render.com/docs/health-checks).
- Supabase: [connecting to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres), [PostGIS](https://supabase.com/docs/guides/database/extensions/postgis), [S3: authentication and address](https://supabase.com/docs/guides/storage/s3/authentication), [pausing free projects](https://supabase.com/docs/guides/platform/free-project-pausing), [billing and limits](https://supabase.com/docs/guides/platform/billing-on-supabase), [SSL](https://supabase.com/docs/guides/platform/ssl-enforcement).
- Npgsql: [security and SSL](https://www.npgsql.org/doc/security.html), [connection parameters](https://www.npgsql.org/doc/connection-string-parameters.html).
- Supabase: [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net), [Cron quickstart](https://supabase.com/docs/guides/cron/quickstart).
