# syntax=docker/dockerfile:1
# Build context: the REPOSITORY ROOT.
#   docker build -f apps/admin/Dockerfile -t taxfiller/admin-web:dev .
# Static files only: the app talks to /api/admin on its own origin (the ingress sends that path to the BFF).
FROM node:22-slim AS build
RUN corepack enable && corepack prepare pnpm@12.21.0 --activate
WORKDIR /src
# Manifests first (layer cache). Every workspace package is listed because the lockfile lists them.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/admin/package.json apps/admin/package.json
COPY apps/bff/package.json apps/bff/package.json
COPY apps/client/package.json apps/client/package.json
COPY packages/api-types/package.json packages/api-types/package.json
COPY packages/authz/package.json packages/authz/package.json
COPY packages/e2e/package.json packages/e2e/package.json
COPY packages/flags/package.json packages/flags/package.json
COPY packages/test-data/package.json packages/test-data/package.json
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @taxfiller/admin...
COPY tsconfig.base.json ./
COPY packages/api-types/src ./packages/api-types/src
COPY packages/authz/src ./packages/authz/src
COPY apps/admin ./apps/admin
# vite.config.ts reads the coverage minimums (TP03) at config load
COPY scripts/lib/coverage-thresholds.mjs scripts/lib/coverage-thresholds.d.mts ./scripts/lib/
COPY docs/engineering/service-types.yaml ./docs/engineering/service-types.yaml
RUN pnpm --filter @taxfiller/admin build

FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
# The base image is republished seldom: take the fixed packages now, nginx (pinned there) from its own repository.
USER root
RUN sed -i "s/^\(nginx[^=]*\)=.*/\1/" /etc/apk/world \
  && apk upgrade --no-cache --repository "https://nginx.org/packages/alpine/v$(cut -d. -f1,2 /etc/alpine-release)/main"
COPY apps/admin/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/admin/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /src/apps/admin/dist /usr/share/nginx/html
# user nginx (101), no root, read-only root filesystem in the cluster (only /tmp is writable)
USER 101
EXPOSE 8080
