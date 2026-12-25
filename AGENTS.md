# Working on docscn with a coding agent

[CONTRIBUTING.md](./CONTRIBUTING.md) covers setup, style and pull requests. This
page lists what agents most often get wrong here.

## Checking a change

- Run `npm run ci:affected -- --base=origin/main` for lint, build and unit tests
  of what you changed. Add `npm run typecheck` for changes in `apps/web`.
- Leave the Nx cache on. A repeated check takes seconds, and `--skip-nx-cache`
  or `nx reset` rebuilds everything. Stale output usually means an old server is
  still running, so stop it first.
- `test:cli`, `test:mcp` and `test:sdk` import from `dist/`. Use the npm scripts,
  which build first, instead of running `scripts/*-unit.mjs` directly.
- To try the production build, run `npm run build` and then `npm start`. It
  copies the static files for you.
- If a type check runs for more than a minute, stop it. Deeply inferred Zod types
  can use all of its memory. Give the schema or tool input an explicit type.

## Running commands

- Quote paths that contain brackets, such as
  `'apps/web/src/app/artifacts/[artifactId]/page.tsx'`. Otherwise zsh reads them
  as a pattern and the whole command fails.
- Nx is not installed globally. Use `npx nx`.
- `test:backend`, `test:mcp:integration` and `smoke:agent` need the persistent
  stack from CONTRIBUTING.md. Run `npm run doctor` first.
- Requests that sign in need an `Origin` header that matches the app's address.

## Pull requests

- Wait for CI with one `gh pr checks <number> --watch`, not a loop of repeated
  checks. A run takes about four minutes.
- Fetch before you push to a branch that a bot may have changed.
- Do not commit or restore `apps/web/next-env.d.ts`. Next.js generates it.
