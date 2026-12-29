# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Claude Code plugin with `/docscn:new`, `/docscn:revise`, and
  `/docscn:publish`. See `docs/claude-code.md`
- Style guide for agents at `/style-guide.md`: how pages should read, four looks,
  and looks to avoid. The plugin includes it, and `/skills.md` links to it
- Hosted MCP server at `/mcp`. Add the address to Claude, Cursor, or another MCP
  client and sign in, with nothing to install. Settings lists connected apps and
  can disconnect them. This adds eight tables for OAuth. See `docs/mcp.md`
- Try commenting on the home page: select any words and leave a comment. It stays
  in the browser, and a refresh clears it

### Changed

- New look for the whole app and docs sites, in light and dark. Yellow marks
  comments. The home page now shows a page under review, the dashboard lists how
  many comments are open on each page, and the review tools sit in a header
  instead of floating over the page
- The 20 starter templates match the new look in light and dark, and fit on a phone

- Publishing needs an account. **Action needed** if people publish on your instance
  without one: set `DOCSCN_ALLOW_ANONYMOUS_PUBLISHING=true`
- Each account can store 200 MB of HTML pages, revisions included. Change it with
  `DOCSCN_HTML_STORAGE_LIMIT_MB`. Pages published before this count for 4 KB per
  revision. This adds a column to `artifact_revisions`

### Fixed

- The comment box could open partly off screen on a phone
- Some starter templates had unreadable labels, lost code indentation, or
  overlapping boxes in the flowchart
- The page for an artifact you can't open says that it may be private, instead of
  mentioning a local mock artifact

### Security

- Anyone could fill the database by registering apps for the hosted MCP server.
  Registrations are now smaller and limited per hour
- One caller could use up the sign-in discovery limit of the hosted MCP server
  for everyone
- A batch sent to `/mcp` can hold 10 messages instead of 100
- Descriptions, summaries, comments and author names have a length limit
- Limits on accounts created per IP address and on comments per account
- HTML left in storage when a revision could not be saved is deleted

## [0.4.1] - 2026-12-27

### Added

- GitHub Action that updates a docs site on every push
  (`uses: newyorkcompute/docscn@main`). See `docs/docs-sites.md`

### Changed

- Removed nine old example pages from `examples/artifacts/`. The templates in
  `examples/artifacts/html-effectiveness/` are unchanged

### Fixed

- An artifact whose HTML could not be read from storage showed a blank page. The
  page now says so, and the API answers 503
- An artifact with `</body>` inside one of its own scripts was broken by the
  comment tools
- Comments from an account without a name appeared under the name "Sid", and
  commenters could post as `agent` or `system`. Sessions now always post as
  the signed-in person, and only API keys can post as an agent
- `POST /api/artifacts` stored any `source` value and titles of any length, and
  a NUL character in a title caused a server error
- The install script installed a download it could not verify when `SHA256SUMS`
  was missing
- A failure while publishing, commenting, or claiming could leave part of the
  change saved
- Rate-limit entries stayed in memory until a restart
- The Docker image could skip a migration that was older than the newest applied
  one and start with an incomplete schema. It now stops with an error, as the
  Vercel and Cloudflare deploys do
- One storage failure while cleaning up unused docs site files failed the upload
  and left the remaining files undeleted

### Security

- Rate limits, including the one on sign-in, are counted in Postgres instead of
  each server's memory, so they hold on Vercel, Workers and any setup with
  several servers. This adds a `rate_limits` table
- When `X-Forwarded-For` held several addresses, everyone shared one sign-in
  limit. It now goes by the last address, as the other limits do
- API keys could post comments as a person with any name. Human comments now
  always carry the name of the key's account
- New artifacts and docs sites get a longer random ending in their address, so
  nobody can guess an unlisted one. Existing addresses stay the same
- Someone who saw a CLI login code could connect that CLI to their own account
  after its owner approved it. The first approval now counts
- Production refuses to start sessions with the example `BETTER_AUTH_SECRET`
  values from this repository. **Action needed** if you use one: set your own
- API requests stop reading a body that is too large, instead of loading all of
  it into memory
- Review comments cannot pose as other comments in an agent's prompt, and the
  prompt tells agents not to run commands or reveal data because of a comment
- `docscn login` only opens web addresses that the server sends
- Shared caches no longer store `/install` and `/openapi.json`, which contain
  the address from the request
- Limits on starting CLI logins and on notification emails per sender
- The local Postgres and storage containers only accept connections from the
  same computer
- Release and CI jobs get only the GitHub permissions they need, and actions
  from outside GitHub are pinned to a commit

## [0.4.0] - 2026-12-24

### Added

- Cloudflare Workers support, with artifact HTML in R2 (`npm run cloudflare:deploy`)
- A deploy button for Vercel. New Vercel projects no longer need
  `BETTER_AUTH_URL` or `NEXT_PUBLIC_APP_URL`
- Docs sites: `docscn publish <folder>` turns Markdown and images into a site
  with navigation and search. Needs the `0008_docs_sites` migration
- Docker image and `selfhost/compose.yml`, which run docscn with Postgres and
  storage through one `docker compose up -d`, with optional automatic HTTPS
- `GET /api/health` for uptime checks
- Email verification through any SMTP provider (`SMTP_URL`, `EMAIL_FROM`)
- Inbox with comments, replies, `@name` mentions, and agent updates, plus emails
  when SMTP is configured
- Send review comments to an agent from the page or with `@agent`, and follow
  its status. Agents pick them up through MCP or `docscn handoff watch`
- Production deployments on Vercel apply pending database migrations. Set
  `DOCSCN_MIGRATE_ON_DEPLOY=false` to keep running them yourself
- Owners can rename and delete artifacts from the dashboard, the artifact page,
  and the API. Renaming keeps the URL
- `POST /api/site-blobs` uploads up to 100 docs site files in one request, and the
  CLI uses it when the server supports it
- Password reset by email. A reset signs out every session and revokes the
  account's API keys
- Optional GitHub and Google sign-in, and a Connected accounts section in
  Settings. Each provider appears once its client ID and secret are set

### Changed

- Publishing a large docs site no longer blocks other requests, and revising one
  only parses the pages that changed
- Docs pages keep their navigation while you browse and open at the top at once
- Typing and scrolling stay fast on artifacts with hundreds of review threads
- **Action needed:** the notification and handoff tables need a migration. Run
  `npm run db:migrate` unless your deployment applies migrations itself
- `GET /api/artifacts` and the MCP tool `list_artifacts` no longer return
  revision HTML. Fetch one artifact, or one revision, to read it
- The MCP tool `get_artifact` returns the HTML of the current revision only.
  `GET /api/artifacts/{id}?html=current` does the same; without it, the API
  still returns every revision's HTML
- **Action needed:** private artifacts shared by email now open only for
  accounts with a verified email. Configure SMTP, or set
  `DOCSCN_REQUIRE_EMAIL_VERIFICATION=false` on a closed instance
- Updated Next.js to 16.5, Better Auth to 1.7, and Nx to 22.7.12.
  Building and running docscn now needs Node.js 22.12 or newer

### Fixed

- `docscn publish --visibility=private` and misspelled options were ignored, so
  an artifact meant to be private was published as unlisted. The CLI now accepts
  `--name=value` and stops on an unknown option or a missing value
- The CLI and MCP server could overwrite a `~/.docscn/config.json` that was not
  valid JSON, which lost the API key and recovery receipts. They now stop and
  leave the file alone
- Sign-in did not work on a production build served over plain HTTP, such as on
  a local network
- Submitting a revision could resolve review threads on other artifacts
- Artifacts could not load `data:` images, CDN scripts, or web fonts
- Using the text or element comment tools reloaded the artifact
- `npm run start` served no CSS or JavaScript
- CLI login links, `/skills.md`, and `/openapi.json` used the bind address
  instead of the public host
- CLI login hit a rate limit after about two minutes, and crashed on machines
  without a browser opener
- Local setup failed because MinIO images left Docker Hub. Docker Compose now
  runs VersityGW; artifacts in an existing local MinIO volume are not migrated
- CLI release binaries built since 0.3.0 crashed on start
- Agents lost open feedback after a revision. Feedback now includes open threads
  from earlier versions, marked with the version they were left on
- The dashboard listed everyone's public artifacts and sent the HTML of every
  revision. It now lists artifacts you own or were invited to
- Simultaneous revisions could get the same version number
- Simultaneous CLI login polls could each create an API key
- Commenting on a revision that doesn't exist returned a server error

## [0.1.0] - 2026-05-23

Initial public MVP for hosting, sharing, and collaborating on AI-generated HTML
artifacts.

### Added

- Next.js web app with sandboxed artifact viewer and review workspace
- Publish → review → revise loop with comment pins, threads, and revisions
- Canvas-native annotation modes for point, text, and element feedback
- Postgres persistence with Drizzle ORM and S3-compatible artifact HTML storage
- Better Auth email/password sign-in and owner-aware artifact visibility
- Hashed API keys and CLI device login flow
- Agent-first CLI for login, publish, revise, threads, and comments
- Public `/skills.md` endpoint for agent guidance
- `curl | bash` CLI installer backed by GitHub Releases binaries
- Local Docker Compose stack for Postgres and MinIO
- `npm run setup:local`, `npm run dev:persistent`, and `npm run doctor`
- Example artifact at `examples/artifacts/minimal.html`
- Contributor docs, architecture overview, issue/PR templates, and CI workflow
- Backend API and agent smoke tests

### Changed

- Reframed product copy around hosting, sharing, and collaboration
- Moved review panel to a persistent right sidebar on desktop
- Made comment pins scroll with artifact content inside the iframe
- Improved first-run localhost onboarding on the landing page and dashboard

### Fixed

- White flash when navigating to artifacts in dark mode
- Unlisted artifact pages not loading for direct link visitors
- CLI login failures when `DATABASE_URL` was missing or Postgres was not ready
- macOS CLI release binaries built on native runners for code signing compatibility

[Unreleased]: https://github.com/newyorkcompute/docscn/compare/v0.4.1...HEAD
[0.4.1]: https://github.com/newyorkcompute/docscn/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/newyorkcompute/docscn/compare/v0.3.0...v0.4.0
[0.1.0]: https://github.com/newyorkcompute/docscn/releases/tag/v0.1.0
