# Self-hosting docscn

This guide covers running docscn in production with persistent Postgres, object
storage, and Better Auth. For local development, see
[CONTRIBUTING.md](../CONTRIBUTING.md).

## Overview

docscn needs three durable services in production:

| Service                   | Purpose                                              |
| ------------------------- | ---------------------------------------------------- |
| **Postgres**              | Users, sessions, API keys, artifacts, review threads |
| **S3-compatible storage** | Revision HTML blobs                                  |
| **Node.js app**           | Next.js web app and API routes                       |

The app also expects a public HTTPS URL for browser auth and CLI device login.

## Prerequisites

- Node.js 22.12+
- A Postgres 14+ database
- An S3-compatible bucket for artifact HTML
- A domain or stable public URL (for example `https://docscn.example.com`)

Optional but recommended:

- Docker Compose for co-located Postgres and S3-compatible storage
- A reverse proxy or managed platform that terminates TLS

## Environment variables

Copy `.env.example` to your deployment environment and set every value below.

| Variable               | Required | Description                                                                                        |
| ---------------------- | -------- | -------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`  | yes      | Public app URL used in the browser                                                                 |
| `BETTER_AUTH_URL`      | yes      | Same public URL Better Auth should trust                                                           |
| `BETTER_AUTH_SECRET`   | yes      | Random secret, at least 32 characters (required in production — the app exits on startup if unset) |
| `DATABASE_URL`         | yes      | Postgres connection string                                                                         |
| `S3_ENDPOINT`          | yes\*    | S3-compatible endpoint URL                                                                         |
| `S3_REGION`            | yes\*    | Provider region                                                                                    |
| `S3_BUCKET`            | yes\*    | Bucket for artifact HTML                                                                           |
| `S3_ACCESS_KEY_ID`     | yes\*    | Object storage access key                                                                          |
| `S3_SECRET_ACCESS_KEY` | yes\*    | Object storage secret key                                                                          |

| `SMTP_URL` | no† | SMTP connection URL, for example `smtps://user:password@smtp.example.com:465` |
| `EMAIL_FROM` | no† | Sender address, for example `docscn <noreply@example.com>` |

† Needed for private sharing. See [Email](#email).

\* All five `S3_*` variables must be set together. If any are missing, revision
HTML is stored inline in Postgres instead of object storage.

`REDIS_URL` is reserved for future queue/cache work and is not required today.

### Example production env

```bash
NEXT_PUBLIC_APP_URL=https://docscn.example.com
BETTER_AUTH_URL=https://docscn.example.com
BETTER_AUTH_SECRET=replace-with-a-long-random-secret

DATABASE_URL=postgres://docscn:strong-password@db.internal:5432/docscn

S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=docscn-artifacts
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

Generate a secret locally:

```bash
openssl rand -base64 48
```

## Database setup

1. Create a Postgres database and user.
2. Point `DATABASE_URL` at it.
3. Apply migrations before starting the app:

```bash
DATABASE_URL='postgres://...' npm run db:migrate
```

Managed Postgres works the same way as self-hosted Postgres. Common options:

- Neon
- Supabase
- RDS
- Cloud SQL
- Docker Compose Postgres from this repo

## Object storage setup

docscn stores revision HTML at keys like:

```text
artifacts/{artifactId}/revisions/{revisionId}.html
```

Create a bucket and credentials with read/write access. Compatible providers
include:

- Cloudflare R2
- AWS S3
- VersityGW
- Tigris

For storage on your own infrastructure, the repo's `docker-compose.yml` is a
reasonable starting point. With other providers, create the
bucket before publishing artifacts.

## Email

Private artifacts are shared with an email address, so docscn only opens them
for accounts that have verified that address. Verification emails go through
SMTP, which every major provider supports (Resend, Postmark, SES, SendGrid,
Mailgun, or your own server):

```bash
SMTP_URL=smtps://user:password@smtp.example.com:465
EMAIL_FROM="docscn <noreply@example.com>"
```

URL-encode special characters in the username and password. Accounts created
before email was set up can request a link from **Settings**.

On a closed instance where you trust everyone who can sign up, you can skip
verification with `DOCSCN_REQUIRE_EMAIL_VERIFICATION=false`. Do not use this
where sign-up is public: anyone could register an invited address and open the
artifacts shared with it.

## Build and run

Install dependencies and build the workspace:

```bash
npm ci
npm run build
```

The web app is configured with Next.js `output: 'standalone'`, which produces a
self-contained server bundle suitable for containers or VM deployment.

### Production on Vercel

docscn runs on Vercel as a Next.js standalone app. After the security hardening
release, **production will not start** unless `BETTER_AUTH_SECRET` is set at
runtime (a missing secret surfaces as HTTP 500 and
`BETTER_AUTH_SECRET is required in production` in function logs).

1. Import or connect the GitHub repository in Vercel.
2. Add **Production** environment variables (Project → Settings → Environment
   Variables):

| Variable              | Example                                 | Notes                                                       |
| --------------------- | --------------------------------------- | ----------------------------------------------------------- |
| `BETTER_AUTH_SECRET`  | output of `openssl rand -base64 48`     | **Required.** At least 32 characters.                       |
| `BETTER_AUTH_URL`     | `https://docscn.example.com`            | Must match the public URL users visit.                      |
| `NEXT_PUBLIC_APP_URL` | `https://docscn.example.com`            | Same origin as `BETTER_AUTH_URL`.                           |
| `DATABASE_URL`        | Neon / Supabase / RDS connection string | Required for auth, artifacts, and CLI login.                |
| `S3_*` (all five)     | R2, S3, or Tigris credentials           | Optional as a set; omit all five to store HTML in Postgres. |

3. Deploy, or **Redeploy** the latest production deployment after changing secrets
   so serverless functions pick up new values.

Leave **Root Directory** empty. The repo's `vercel.json` sets the framework,
build command, and output directory.

#### Migrations on Vercel

Production deployments apply pending migrations after the build succeeds and
before the new version goes live. If a migration fails, its changes are rolled
back, the deployment fails, and the previous version stays live.

That previous version keeps running against the migrated database until the new
one takes over, so migrations must work with both. To drop or rename a column,
first deploy code that no longer uses it.

Preview deployments never migrate by default, because they often share the
production database. `DOCSCN_MIGRATE_ON_DEPLOY` changes this:

- `true`, set for **Preview** only, migrates on preview deployments. Use it
  only when previews have their own database.
- `false` turns migrations off, so you run `npm run db:migrate` yourself.

Migrations use the unpooled connection string (`DATABASE_URL_UNPOOLED` or
`POSTGRES_URL_NON_POOLING`) when there is one.

For **Preview** deployments, repeat the same variables using each preview URL for
`BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL`, or previews will fail auth the same
way production did.

Verify after deploy:

```bash
curl -sI https://docscn.example.com | head -1
# HTTP/2 200
```

### Other managed platforms

1. Connect the repository.
2. Set all required environment variables in the project settings.
3. Run migrations against your production database.
4. Deploy the web app.

Make sure the platform exposes the same public URL you set in
`NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL`.

### Docker Compose infrastructure + app on a VM

A common self-hosted layout:

1. Run Postgres and storage with `docker compose up -d postgres storage`
2. Run migrations with production `DATABASE_URL`
3. Build and start the Next.js app with the same env vars
4. Put Caddy, nginx, or another reverse proxy in front of the app

Example migration and startup flow:

```bash
cp .env.example .env.production
# edit .env.production

export $(grep -v '^#' .env.production | xargs)
npm ci
npm run build
npm run db:migrate
HOSTNAME=0.0.0.0 PORT=3000 npm run start
```

If your host uses a process manager, run the web app through that instead of
keeping a shell session open.

## First-run checklist

After deploy:

1. Open the public URL in a browser
2. Create the first account through `/sign-up`
3. Install the CLI:

```bash
curl https://docscn.example.com/install -fsS | bash
```

Update the installed CLI later with `docscn update` or by rerunning the
installer.

4. Publish a test artifact:

```bash
docscn template get html-effectiveness-code-approaches --output artifact.html
docscn publish artifact.html --host https://docscn.example.com
docscn login --host https://docscn.example.com
docscn whoami --host https://docscn.example.com
```

5. Open the returned URL in a private window to confirm sharing works

## CLI distribution

Production users can install the CLI through your instance's `/install` route,
which downloads release binaries from GitHub Releases. Tag and publish CLI
releases with:

```bash
git tag v0.0.2
git push origin v0.0.2
```

The `Release CLI` workflow builds platform binaries automatically.

## Maintenance

Anonymous publish recovery tokens expire 90 days after publish. Expired
unclaimed tokens cannot recover ownership, but their unlisted artifacts remain
viewable at the original URLs.

Run the cleanup task periodically to delete expired unclaimed claim rows:

```bash
npm run claims:cleanup -- --dry-run
npm run claims:cleanup
```

Schedule the non-dry-run command with your platform scheduler or cron using the
same `DATABASE_URL` as the web app.

## Backups

Back up both persistence layers:

- **Postgres:** regular logical or managed backups of users, artifacts, threads,
  and API key metadata
- **Object storage:** bucket replication or provider-native backup/versioning

Restoring Postgres without the matching object storage bucket will leave
artifacts with missing HTML if revisions were stored in S3.

## Security checklist

- Use HTTPS in production
- Set a unique `BETTER_AUTH_SECRET`
- Keep Postgres and object storage credentials private
- Treat API keys like passwords; rotate compromised keys immediately
- Restrict database and bucket access to the app runtime only
- Review artifact visibility defaults before exposing a public instance

Report security issues privately through [SECURITY.md](../SECURITY.md).

## Troubleshooting

### CLI login returns 503

`DATABASE_URL` is missing or migrations have not been applied. Run
`npm run db:migrate` against the production database and restart the app.

### Published artifacts show blank HTML

All five `S3_*` variables are probably set, but the bucket is unreachable or
the object was not written. Verify bucket credentials and that the bucket
exists.

### Auth cookies fail after login

`BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` must match the public URL users
visit, including scheme (`https://`).

### Site returns HTTP 500 after deploy

Check function logs for `BETTER_AUTH_SECRET is required in production`. Add
`BETTER_AUTH_SECRET` to the deployment environment (Production and Preview on
Vercel), then redeploy.

### A Vercel deployment fails with "already exists"

The tables were created without `npm run db:migrate`, so docscn has no record of
which migrations ran. Nothing was changed. Compare the database with
`packages/db/drizzle`, then record the migrations it already has in
`drizzle.__drizzle_migrations`, or set `DOCSCN_MIGRATE_ON_DEPLOY=false`.

### Migrations fail on startup

Ensure Postgres is reachable and the database user can create tables. Retry
after the database is fully ready.

## Related docs

- [Architecture](./architecture.md)
- [Contributing](../CONTRIBUTING.md)
- [Security policy](../SECURITY.md)
