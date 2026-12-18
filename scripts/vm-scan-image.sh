#!/usr/bin/env bash
# Trivy over a built image, in a container (P03). Run: pnpm vm vm-scan-image.sh <image name> [<tag>]
# (the name as scripts/docker-build-all.sh gives it, e.g. filing-service; scripts/scan.mjs builds the image first and
# applies the severity policy, use `pnpm scan:image <name>`). Writes build/scan/trivy-<name>.json.
# The vulnerability database is cached in the Docker volume taxfiller-trivy-cache.
set -euo pipefail
R="${REPO:-$(git rev-parse --show-toplevel)}"
IMAGE="${TRIVY_IMAGE:-aquasec/trivy:0.77.0}"
NAME="${1:?usage: vm-scan-image.sh <image name> [tag]}"
TAG="${2:-dev}"
mkdir -p "$R/build/scan"
docker run --rm \
  -v "${DOCKER_SOCK:-/var/run/docker.sock}:/var/run/docker.sock" \
  -v taxfiller-trivy-cache:/root/.cache \
  -v "$R/build/scan":/out \
  "$IMAGE" image --scanners vuln --format json --output "/out/trivy-$NAME.json" --quiet "taxfiller/$NAME:$TAG"
echo "trivy: build/scan/trivy-$NAME.json"
