# syntax=docker/dockerfile:1
# The build output is plain JavaScript, so it is built once on the host platform
# and copied into the runtime image for every target platform.
FROM --platform=$BUILDPLATFORM node:22-slim AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1 NX_DAEMON=false PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

COPY package.json package-lock.json ./
COPY packages/cli/package.json packages/cli/
COPY packages/config/package.json packages/config/
COPY packages/db/package.json packages/db/
COPY packages/mcp/package.json packages/mcp/
COPY packages/sdk/package.json packages/sdk/
COPY packages/sites/package.json packages/sites/
COPY packages/storage/package.json packages/storage/
COPY packages/ui/package.json packages/ui/
RUN npm ci --no-audit --no-fund

COPY . .
RUN npx nx build web
RUN npx esbuild scripts/container-start.mjs scripts/cleanup-expired-artifact-claims.mjs \
  --bundle --platform=node --format=esm --out-extension:.js=.mjs --outdir=/out \
  --external:./apps/web/server.js

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
# sharp is native code for the build platform. The app only serves SVG images,
# which never go through it.
COPY --from=build --chown=node:node --exclude=node_modules/@img --exclude=node_modules/sharp \
  /repo/apps/web/.next/standalone/ ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public apps/web/public
COPY --from=build --chown=node:node /repo/examples/artifacts examples/artifacts
COPY --from=build --chown=node:node /repo/packages/db/drizzle migrations
COPY --from=build --chown=node:node /out/ ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --start-interval=2s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "container-start.mjs"]
