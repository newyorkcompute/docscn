# Architecture

docscn is an open-source platform for hosting, sharing, and collaborating on
self-contained HTML artifacts produced by AI agents and humans.

The core product loop is:

```text
publish -> review -> revise
```

## High-level system

```text
Agent / CLI                Browser
    |                         |
    v                         v
Authorization: Bearer    Better Auth session
    |                         |
    +------------+------------+
                 |
           apps/web API routes
                 |
     +-----------+-----------+
     |                       |
packages/db            packages/storage
Postgres metadata      S3-compatible HTML
```

## Monorepo packages

| Package            | Responsibility                                             |
| ------------------ | ---------------------------------------------------------- |
| `apps/web`         | Next.js App Router UI, API routes, artifact viewer         |
| `packages/cli`     | `login`, `publish`, `revise`, `thread`, `comment` commands |
| `packages/db`      | Drizzle schema, migrations, repository, mock fallback      |
| `packages/sdk`     | Shared TypeScript contracts for artifacts and review data  |
| `packages/sites`   | Markdown docs sites: routes, navigation, HTML, search      |
| `packages/storage` | S3 and Cloudflare R2 adapters for HTML and site files      |
| `packages/ui`      | Shared UI primitives and styling helpers                   |
| `packages/config`  | Shared env/config helpers                                  |

## Persistence modes

Everything branches on whether `DATABASE_URL` is configured.

### Mock / runtime fallback

When `DATABASE_URL` is missing:

- Seeded demo artifacts remain available
- Browser auth and durable accounts are not viable
- CLI login fails once API key creation is required
- Published artifacts live in process memory and disappear on restart

Good for UI exploration and docs screenshots.

### Persistent mode

When `DATABASE_URL` is set and migrations have been applied:

- Better Auth stores users and sessions in Postgres
- API keys are hashed and stored in Postgres
- Artifacts, revisions, review threads, and comments persist
- CLI device login creates a one-time API key after browser approval

When all `S3_*` variables are set, or an R2 bucket is bound on Cloudflare,
revision HTML is stored in object storage.
Otherwise HTML is stored inline in Postgres.

## Main request paths

### Publish artifact

1. CLI or browser sends `POST /api/artifacts`
2. Request auth resolves via session cookie or `Authorization: Bearer`
3. `publishArtifact()` writes artifact metadata and revision `v1`
4. HTML is stored in Postgres and/or S3
5. Response returns artifact id, slug, and viewer URL

### View artifact

1. Browser requests `/artifacts/[slug]`
2. Server loads artifact metadata and current revision HTML
3. `ArtifactFrame` renders HTML in a sandboxed iframe via `srcDoc`
4. Review pins and sidebar render from stored thread anchors

### Publish and view docs sites

A docs site is an artifact whose kind is `docs-site`, so ownership, visibility,
sharing, and revisions work the same way.

1. CLI sends the path and SHA-256 of every file to `POST /api/sites`
2. The server answers `409` with the hashes it does not have, and the CLI
   uploads those files in batches with `POST /api/site-blobs`, or one at a time
   with `PUT /api/site-blobs/{sha256}`
3. The CLI sends the first request again. The server reads the Markdown, checks
   links, and saves pages, files, and the revision in one transaction
4. `/sites/[slug]/...` renders a page's Markdown on request and sanitizes it,
   because it shares an origin with the app
5. `/site-files/[slug]/...` serves images and downloads

File contents are stored once per account and shared between revisions. Unused
ones are removed when an account runs out of space.

### Review and revise

1. Humans create review threads from the canvas or sidebar
2. Threads store anchors, requested changes, and comments in Postgres
3. Agents copy structured feedback from the sidebar or fetch via CLI/API
4. Revisions create a new artifact revision and optionally resolve threads

### Notifications and agent handoffs

1. New comments, replies, resolved threads, and finished handoffs add rows to
   `notifications` for the owner, people in the thread, and anyone mentioned
   with `@name`. Mentions only match people who can open the artifact
2. When SMTP is set, the same events are emailed after the response is sent.
   People can turn the emails off in Settings
3. The owner sends open threads to their agent, which adds an `agent_handoffs`
   row: `queued`, `working`, then `done`, `failed`, or `canceled`
4. An agent claims the handoff over MCP, the CLI, or the API. A revision
   submitted with the `handoffId` finishes it and resolves its threads, except
   threads that people commented on in the meantime

## Authentication

Two principals are supported:

- **Session:** browser user signed in through Better Auth
- **API key:** agent/CLI access through hashed bearer tokens

CLI login uses a device-code flow:

1. CLI calls `POST /api/cli/auth/start`
2. User approves at `/cli/login?code=...`
3. CLI polls `POST /api/cli/auth/poll`
4. Approved poll creates an API key and stores it locally in
   `~/.docscn/config.json`

## Artifact visibility

| Visibility | Listed by the API | Direct URL              |
| ---------- | ----------------- | ----------------------- |
| `public`   | to everyone       | yes                     |
| `unlisted` | to the owner      | yes                     |
| `private`  | to owner/invitees | owner and invitees only |

The dashboard lists only artifacts the signed-in user owns or was invited to.

Publishing needs an account unless `DOCSCN_ALLOW_ANONYMOUS_PUBLISHING` is `true`.
Anonymous publishes are always `unlisted` and view-only at first. Browser and
CLI publishes save local claim receipts, so signing in within 90 days can
automatically attach recoverable anonymous artifacts to the user. After the
claim token expires, the artifact remains viewable at its unlisted URL but the
receipt can no longer recover ownership; the cleanup job deletes only the
expired claim row, not the artifact.

## Key files

| Area             | Files                                                       |
| ---------------- | ----------------------------------------------------------- |
| API publish/read | `apps/web/src/app/api/artifacts/**`                         |
| CLI auth         | `apps/web/src/app/api/cli/auth/**`                          |
| Request auth     | `apps/web/src/lib/publisher.ts`, `apps/web/src/lib/auth.ts` |
| Repository layer | `packages/db/src/lib/repository.ts`                         |
| Artifact viewer  | `apps/web/src/components/artifact-workspace.tsx`            |
| Iframe bridge    | `apps/web/src/components/artifact-frame.tsx`                |
| Notifications    | `apps/web/src/lib/notify.ts`                                |
| Agent handoffs   | `apps/web/src/lib/handoffs.ts`                              |
| Docs sites       | `packages/sites/**`, `packages/db/src/lib/sites.ts`         |
| CLI commands     | `packages/cli/src/lib/cli.ts`                               |
| GitHub Action    | `action.yml`, `scripts/github-action/**`                    |
| Agent guidance   | `apps/web/src/app/skills.md/route.ts`                       |

## Local infrastructure

`docker-compose.yml` provides services for development (`selfhost/compose.yml`
runs the whole app instead):

- Postgres on `localhost:5433`
- S3-compatible storage (VersityGW) on `localhost:9000`

Use:

```bash
npm run setup:local
npm run dev:persistent
```

## Testing strategy

Current automated coverage focuses on contracts rather than UI snapshots:

- `npm run test:cli` — CLI parsing, config, and help behavior
- `npm run test:backend` — auth, publish, thread, revision API flow
- `npm run smoke:agent` — full CLI publish and reload verification

See [CONTRIBUTING.md](https://github.com/newyorkcompute/docscn/blob/main/CONTRIBUTING.md) for the contributor workflow and
[self-hosting.md](./self-hosting.md) for production deployment.
