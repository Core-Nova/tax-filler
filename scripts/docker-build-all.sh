#!/usr/bin/env bash
# Builds the container images on the Linux host (run with: pnpm vm docker-build-all.sh [--push] [name ...]).
#   docker-build-all.sh [--push] [name ...]
# names: identity-service tax-engine filing-service submission-service document-service notification-service bff client admin-web (default: all)
# --push tags as localhost:5000/taxfiller/<name>:dev and pushes, only if a registry answers there.
# Env: EXPO_PUBLIC_BFF_URL (client build arg, default empty = same origin), SRC (repo path).
set -euo pipefail
SRC="${SRC:-${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}}"
WORK="${WORK:-$HOME/build/tax-filler}"
ALL="identity-service tax-engine filing-service submission-service document-service notification-service bff client admin-web"
PUSH=0; NAMES=()
for a in "$@"; do case "$a" in --push) PUSH=1;; *) NAMES+=("$a");; esac; done
[ ${#NAMES[@]} -eq 0 ] && NAMES=($ALL)

# Build from a copy on the Linux host: shared folders (/mnt/c, the macOS home) are slow for many small files.
mkdir -p "$WORK"
rsync -a --delete --exclude node_modules --exclude build --exclude .gradle --exclude .kotlin \
  --exclude .venv --exclude dist --exclude .expo --exclude .git "$SRC"/ "$WORK"/
cd "$WORK"

dockerfile() { case "$1" in
  bff) echo apps/bff/Dockerfile;; client) echo apps/client/Dockerfile;; admin-web) echo apps/admin/Dockerfile;;
  admin-service|audit-service) echo "services/$1/Dockerfile";;
  identity-service|tax-engine|filing-service|submission-service|document-service|notification-service) echo "services/$1/Dockerfile";;
  *) echo "unknown image: $1" >&2; return 1;; esac; }

export DOCKER_BUILDKIT=1
for n in "${NAMES[@]}"; do
  f="$(dockerfile "$n")"
  args=()
  [ "$n" = client ] && args+=(--build-arg "EXPO_PUBLIC_BFF_URL=${EXPO_PUBLIC_BFF_URL:-}")
  echo "=== building taxfiller/$n:dev"
  docker build -f "$f" -t "taxfiller/$n:dev" "${args[@]}" .
done

if [ "$PUSH" = 1 ]; then
  if curl -fsS -m 3 http://localhost:5000/v2/ >/dev/null; then
    for n in "${NAMES[@]}"; do
      docker tag "taxfiller/$n:dev" "localhost:5000/taxfiller/$n:dev"
      docker push "localhost:5000/taxfiller/$n:dev"
    done
  else
    echo "no registry at localhost:5000, skipping push" >&2
  fi
fi
docker images 'taxfiller/*'
