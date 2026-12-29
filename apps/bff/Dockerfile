# syntax=docker/dockerfile:1
# Build context: the REPOSITORY ROOT.
#   docker build -f apps/bff/Dockerfile -t taxfiller/bff:dev .
FROM node:22-slim AS deps
RUN corepack enable && corepack prepare pnpm@12.21.0 --activate
WORKDIR /src
# Manifests first (layer cache). The client manifest is needed only because the lockfile lists it.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/bff/package.json apps/bff/package.json
COPY apps/client/package.json apps/client/package.json
COPY packages/authz/package.json packages/authz/package.json
COPY packages/flags/package.json packages/flags/package.json
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter @taxfiller/bff...

FROM node:22-slim AS runtime
# Only node itself runs here: without the package managers of the base image, their advisories do not concern this image.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
ENV NODE_ENV=production PORT=8080
# The BFF runs TypeScript directly with tsx (simplest, robust), so tsx is a dependency; no other tooling is installed.
COPY --from=deps --chown=10001:10001 /src/node_modules ./node_modules
COPY --chown=10001:10001 package.json ./
COPY --chown=10001:10001 tsconfig.base.json ./
COPY --chown=10001:10001 apps/bff/package.json apps/bff/tsconfig.json ./apps/bff/
COPY --chown=10001:10001 apps/bff/src ./apps/bff/src
# feature flags: the shared package (workspace link in node_modules) and the registry it reads by relative path
COPY --chown=10001:10001 packages/flags/package.json packages/flags/tsconfig.json ./packages/flags/
COPY --chown=10001:10001 packages/flags/src ./packages/flags/src
COPY --chown=10001:10001 flags/registry.yaml ./flags/registry.yaml
# OP01: error reports are scrubbed with the same patterns as the logs, read by relative path like the registry
COPY --chown=10001:10001 deploy/platform/monitoring/log-patterns.json ./deploy/platform/monitoring/log-patterns.json
# the permission catalogue (role names, staff roles): generated TypeScript, no runtime dependencies
COPY --chown=10001:10001 packages/authz/package.json packages/authz/tsconfig.json ./packages/authz/
COPY --chown=10001:10001 packages/authz/src ./packages/authz/src
USER 10001:10001
WORKDIR /app/apps/bff
EXPOSE 8080
CMD ["node", "/app/node_modules/tsx/dist/cli.mjs", "src/server.ts"]
