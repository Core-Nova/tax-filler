# syntax=docker/dockerfile:1
# Build context: the REPOSITORY ROOT.
#   docker build -f apps/client/Dockerfile --build-arg EXPO_PUBLIC_BFF_URL=https://api.example.bg -t taxfiller/client:dev .
FROM node:22-slim AS build
RUN corepack enable && corepack prepare pnpm@12.21.0 --activate
WORKDIR /src
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/client/package.json apps/client/package.json
COPY apps/bff/package.json apps/bff/package.json
COPY packages/api-types/package.json packages/api-types/package.json
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @taxfiller/client...
COPY tsconfig.base.json ./
COPY apps/client ./apps/client
# Empty value = same origin (the BFF is served under the same host). Baked in at build time.
ARG EXPO_PUBLIC_BFF_URL=""
ENV EXPO_PUBLIC_BFF_URL=$EXPO_PUBLIC_BFF_URL CI=1
RUN pnpm --filter @taxfiller/client export:web

FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
# The base image is republished seldom: take the fixed packages now, nginx (pinned there) from its own repository.
USER root
RUN sed -i "s/^\(nginx[^=]*\)=.*/\1/" /etc/apk/world \
  && apk upgrade --no-cache --repository "https://nginx.org/packages/alpine/v$(cut -d. -f1,2 /etc/alpine-release)/main"
COPY infra/docker/client-nginx.conf /etc/nginx/conf.d/default.conf
COPY infra/docker/client-security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /src/apps/client/dist /usr/share/nginx/html
# user nginx (101), as in the cluster
USER 101
EXPOSE 8080
