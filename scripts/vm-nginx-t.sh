#!/usr/bin/env bash
# Syntax check of the client nginx config with the image's own nginx.
set -euo pipefail
REPO="${REPO:-$(cd "$(dirname "$0")/.." && pwd)}"
docker run --rm -v "$REPO/infra/docker/client-nginx.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$REPO/infra/docker/client-security-headers.conf:/etc/nginx/security-headers.conf:ro" \
  nginxinc/nginx-unprivileged:stable-alpine nginx -t
