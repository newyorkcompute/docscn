# Self-hosting docscn

This guide covers running docscn in production with
[Docker](#quick-start-with-docker), [Vercel](#production-on-vercel),
[Cloudflare Workers](#production-on-cloudflare), or any server with Node.js. For local development, see
[CONTRIBUTING.md](https://github.com/newyorkcompute/docscn/blob/main/CONTRIBUTING.md).

## Quick start with Docker

You need Docker with Compose 2.24 or newer. This starts docscn with its own
Postgres and storage:

```bash
mkdir docscn && cd docscn
curl -fsSLO https://raw.githubusercontent.com/newyorkcompute/docscn/main/selfhost/compose.yml
docker compose up -d
```

Open `http://localhost:3000` and create an account. The first start generates
random passwords and applies database migrations. If the prebuilt image is not
available, Compose builds it from source, which takes a few minutes.

Settings go in a `.env` file next to `compose.yml`. Run `docker compose up -d`
again after changing it.

### Put it on a domain

Point your domain's DNS at the server, open ports 80 and 443, and set:

```bash
DOCSCN_PUBLIC_URL=https://docs.example.com
COMPOSE_PROFILES=https
```

This adds a [Caddy](https://caddyserver.com) container that gets and renews the
HTTPS certificate. If you already run a reverse proxy, leave out
`COMPOSE_PROFILES` and forward to `127.0.0.1:3000`. The proxy must set
`X-Forwarded-Host`, `X-Forwarded-Proto`, and `X-Forwarded-For`.

### Settings

| Variable            | Default                 | Description                                                 |
| ------------------- | ----------------------- | ----------------------------------------------------------- |
| `DOCSCN_PUBLIC_URL` | `http://localhost:3000` | The exact URL people open. Sign-in fails from any other URL |
| `DOCSCN_PORT`       | `3000`                  | Port on the host                                            |
| `DOCSCN_BIND`       | `127.0.0.1`             | Set to `0.0.0.0` to accept connections from other machines  |
| `DOCSCN_VERSION`    | `latest`                | Image tag, for example `sha-` and a full commit hash        |
| `COMPOSE_PROFILES`  |                         | Set to `https` for automatic HTTPS                          |

[Email](#email) settings go in the same file. Private sharing needs them.
So do the optional [GitHub and Google sign-in](#github-and-google-sign-in)
credentials.

To use docscn from other machines on a trusted local network without HTTPS, set
`DOCSCN_BIND=0.0.0.0` and `DOCSCN_PUBLIC_URL=http://<server-ip>:3000`. Copy
buttons do not work there, because browsers only allow them over HTTPS or on
`localhost`. MCP clients cannot sign in there either, so give them an API key as
described in [mcp.md](./mcp.md).

### Update

```bash
docker compose pull
docker compose up -d
```

Migrations run when the new version starts. Back up first.

### Back up and restore

```bash
docker compose exec -T postgres pg_dump -U docscn --clean --if-exists docscn > docscn.sql
docker compose exec -T storage tar -C /data -cf - docscn-artifacts > docscn-artifacts.tar
```

To restore, including on a new server, start docscn once and then run:

```bash
docker compose stop app
docker compose exec -T postgres psql -U docscn -q docscn < docscn.sql
docker compose exec -T storage tar -C /data -xf - < docscn-artifacts.tar
docker compose start app
```

`docker compose down` keeps your data. `docker compose down --volumes` deletes
it.

### Use your own Postgres or bucket

The image runs without Compose too. It needs the
[environment variables](#environment-variables) below:

```bash
docker run -d -p 127.0.0.1:3000:3000 --env-file docscn.env ghcr.io/newyorkcompute/docscn
```

`BETTER_AUTH_SECRET`, `DATABASE_URL`, `S3_SECRET_ACCESS_KEY`, and `SMTP_URL` can
also be read from files by adding `_FILE` to the name, for example
`DATABASE_URL_FILE=/run/secrets/database_url`. `GET /api/health` returns 200
once the app can reach its database.

The rest of this guide covers running docscn without the Compose file.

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
- An S3-compatible bucket or Cloudflare R2 for artifact HTML
- A domain or stable public URL (for example `https://docscn.example.com`)

Optional but recommended:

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
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | no | Turns on GitHub sign-in. See [GitHub and Google sign-in](#github-and-google-sign-in) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Turns on Google sign-in |

`DOCSCN_ALLOW_ANONYMOUS_PUBLISHING=true` lets anyone publish unlisted pages
without an account, up to 20 an hour from one IP address. It is off by default.
Turn it on only where you trust everyone who can reach the instance, because a
stranger could otherwise put a phishing page on your domain.

`DOCSCN_HTML_STORAGE_LIMIT_MB` limits how much each account can store in HTML
pages. It defaults to 200. Every revision counts, for at least 4 KB, and deleting
a page frees its space.

`DOCSCN_SITE_STORAGE_LIMIT_MB` limits how much each account can store for docs
sites. It defaults to 500.

† Needed for private sharing and password reset. See [Email](#email).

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

## Object storage setup

docscn stores revision HTML at keys like:

```text
artifacts/{artifactId}/revisions/{revisionId}.html
```

Files that belong to docs sites use `site-blobs/{blobId}`.

Create a bucket and credentials with read/write access. Compatible providers
include:

- Cloudflare R2
- AWS S3
- VersityGW
- Tigris

Create the bucket before publishing artifacts. The Docker setup does this for
you. The access key needs to read, write, and delete objects; deleting an
artifact also deletes its HTML from the bucket.

## Email

Private artifacts are shared with an email address, so docscn only opens them
for accounts that have verified that address. Verification emails go through
SMTP, which every major provider supports (Resend, Postmark, SES, SendGrid,
Mailgun, or your own server):

```bash
SMTP_URL=smtps://user:password@smtp.example.com:465
EMAIL_FROM="docscn <noreply@example.com>"
```

The same settings send notification emails about comments, mentions, and agent
updates. Without them, notifications only appear in the inbox.

URL-encode special characters in the username and password. Accounts created
before email was set up can request a link from **Settings**.

Password reset links use the same settings. Without them, people who forget
their password cannot get back in, and the reset page tells them so. A reset
signs out every session and revokes the account's API keys, so CLI and agent
users need to log in again.

On a closed instance where you trust everyone who can sign up, you can skip
verification with `DOCSCN_REQUIRE_EMAIL_VERIFICATION=false`. Do not use this
where sign-up is public: anyone could register an invited address and open the
artifacts shared with it.

## GitHub and Google sign-in

Both are optional. Email and password sign-in always works, and each provider's
button appears once its client ID and secret are both set. Restart or redeploy
after changing them.

**GitHub:** create an OAuth app under
[Developer settings](https://github.com/settings/applications/new).

- Homepage URL: `https://docscn.example.com`
- Authorization callback URL: `https://docscn.example.com/api/auth/callback/github`

Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

**Google:** configure the consent screen in the
[Google Cloud console](https://console.cloud.google.com/auth/clients), then
create an OAuth client of type **Web application**.

- Authorized redirect URI: `https://docscn.example.com/api/auth/callback/google`
- Publishing status: move the app from **Testing** to **In production**, or only
  the test users you list can sign in

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

The callback host must match `BETTER_AUTH_URL`. For local development, use
`http://localhost:3000` in its place, with a separate GitHub app, since a GitHub
OAuth app has one callback URL.

docscn only accepts a provider account with a verified email, and treats that
email as verified for private sharing. If a password account with the same email
exists and is verified, the provider is connected to it. If it is not verified,
sign-in is refused, because someone else may have registered the address. Its
holder can sign in with the password and connect the provider in **Settings**,
which also verifies the email without SMTP.

## Build and run

Install dependencies and build the workspace:

```bash
npm ci
npm run build
```

The web app is configured with Next.js `output: 'standalone'`, which produces a
self-contained server bundle suitable for containers or VM deployment.

### Production on Vercel

The quickest way is the deploy button. It copies the repo to your GitHub account
and creates a Neon Postgres database. You only provide `BETTER_AUTH_SECRET`:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fnewyorkcompute%2Fdocscn&project-name=docscn&repository-name=docscn&env=BETTER_AUTH_SECRET&envDescription=A%20random%20secret%20of%20at%20least%2032%20characters.%20Generate%20one%20with%3A%20openssl%20rand%20-base64%2048&envLink=https%3A%2F%2Fgithub.com%2Fnewyorkcompute%2Fdocscn%2Fblob%2Fmain%2Fdocs%2Fself-hosting.md%23production-on-vercel&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D)

The first deployment creates the tables. Artifact HTML is stored in Postgres
until you add the `S3_*` variables.

To set up a project by hand:

1. Import or connect the GitHub repository in Vercel.
2. Add **Production** environment variables (Project → Settings → Environment
   Variables):

| Variable             | Example                                 | Notes                                                       |
| -------------------- | --------------------------------------- | ----------------------------------------------------------- |
| `BETTER_AUTH_SECRET` | output of `openssl rand -base64 48`     | **Required.** At least 32 characters.                       |
| `BETTER_AUTH_URL`    | `https://docscn.example.com`            | Optional. Defaults to the project's production domain.      |
| `DATABASE_URL`       | Neon / Supabase / RDS connection string | Required for auth, artifacts, and CLI login.                |
| `S3_*` (all five)    | R2, S3, or Tigris credentials           | Optional as a set; omit all five to store HTML in Postgres. |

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

**Preview** deployments use their own Vercel URL, so leave `BETTER_AUTH_URL` and
`NEXT_PUBLIC_APP_URL` unset for Preview. They still need `BETTER_AUTH_SECRET`.

Verify after deploy:

```bash
curl -sI https://docscn.example.com | head -1
# HTTP/2 200
```

### Production on Cloudflare

docscn runs on Cloudflare Workers through
[OpenNext](https://opennext.js.org/cloudflare), with artifact HTML in R2. You
bring a Postgres database, such as Neon or Supabase. Use the Workers Paid plan:
the free plan allows 10 ms of CPU time per request, and hashing a password at
sign-in takes longer than that.

1. Clone the repo, install dependencies, and sign in:

```bash
npm ci
npx wrangler login
```

2. Create the R2 bucket named in `wrangler.jsonc`:

```bash
npx wrangler r2 bucket create docscn-artifacts
```

3. Connect the database. Hyperdrive is recommended, because it pools connections
   and keeps them open between requests:

```bash
npx wrangler hyperdrive create docscn --caching-disabled \
  --connection-string='postgres://...'
```

Uncomment `hyperdrive` in `wrangler.jsonc` and paste the ID that this prints.
Keep caching disabled, or people can see old comments and permissions. Without
Hyperdrive, store a pooled connection string as a secret instead:
`npx wrangler secret put DATABASE_URL`.

4. Deploy. This builds docscn, applies pending migrations to the database in
   `DATABASE_URL`, and uploads the Worker:

```bash
DATABASE_URL='postgres://...' npm run cloudflare:deploy
```

5. Set the secret and the public URL that the deployment printed. The app returns
   errors until the secret is set:

```bash
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put BETTER_AUTH_URL
```

For email, also set `SMTP_URL` and `EMAIL_FROM`. Use port 465 or 587, because
Workers cannot connect to port 25. The `S3_*` variables are not needed.

To deploy on every push, connect the repo under **Workers & Pages** with
`npm run cloudflare:deploy` as the deploy command and no build command, and add
`DATABASE_URL` as a build variable.

To try the Workers version locally, put the same variables in `.dev.vars` and run
`npm run cloudflare:preview`.

Rate limits are counted in Postgres, so all running instances share them. If the
database cannot be reached, each instance counts in its own memory.

### Other managed platforms

1. Connect the repository.
2. Set all required environment variables in the project settings.
3. Run migrations against your production database.
4. Deploy the web app.

Make sure the platform exposes the same public URL you set in
`NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL`.

### Without Docker on a VM

With Postgres, a bucket, and a reverse proxy already running:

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
docscn login --host https://docscn.example.com
docscn whoami --host https://docscn.example.com
docscn publish artifact.html --host https://docscn.example.com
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

If your instance allows anonymous publishing, its recovery tokens expire 90 days after publish. Expired
unclaimed tokens cannot recover ownership, but their unlisted artifacts remain
viewable at the original URLs.

Run the cleanup task periodically to delete expired unclaimed claim rows:

```bash
npm run claims:cleanup -- --dry-run
npm run claims:cleanup
```

With Docker:

```bash
docker compose exec app node cleanup-expired-artifact-claims.mjs
```

Schedule the non-dry-run command with your platform scheduler or cron using the
same `DATABASE_URL` as the web app.

## Backups

With Docker, see [Back up and restore](#back-up-and-restore). Otherwise, back up
both persistence layers:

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

Report security issues privately through [SECURITY.md](https://github.com/newyorkcompute/docscn/blob/main/SECURITY.md).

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
- [Contributing](https://github.com/newyorkcompute/docscn/blob/main/CONTRIBUTING.md)
- [Security policy](https://github.com/newyorkcompute/docscn/blob/main/SECURITY.md)
