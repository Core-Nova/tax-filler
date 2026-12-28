#!/usr/bin/env bash
# Builds the container images on the Linux host (run with: pnpm vm docker-build-all.sh [--push] [name ...]).
#   docker-build-all.sh [--push] [--pull] [name ...]    --pull: fetch fresh base images first (scripts/scan.mjs does: P03)
# names: identity-service tax-engine filing-service submission-service document-service document-worker-bg notification-service practice-service work-service conversation-service compliance-service accounting-service insights-service billing-service admin-service audit-service bff client admin-web (default: all)
#   document-worker-<cc> is the scanner worker of one country (CY14): the document-service Dockerfile, target worker-<cc>
# Every image gets these tags under taxfiller/<name>:
#   dev                 the local tag the manifests in deploy/k8s/base use (kept)
#   sha-<12 chars>      the first 12 characters of the commit HEAD of SRC (the copy built is SRC's working tree)
#   <RELEASE_VERSION>   only when env RELEASE_VERSION is set, e.g. 1.4.0
# --push also tags and pushes every tag as localhost:5000/taxfiller/<name>:<tag>, only if a registry answers there.
# Env: RELEASE_VERSION (semver without "v"), EXPO_PUBLIC_BFF_URL (client build arg, default empty = same origin),
#      SRC (repo path), REPO (fallback for SRC), WORK (build copy, default $HOME/build/tax-filler).
set -euo pipefail
SRC="${SRC:-${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}}"
WORK="${WORK:-$HOME/build/tax-filler}"
ALL="identity-service tax-engine filing-service submission-service document-service document-worker-bg notification-service practice-service work-service conversation-service compliance-service accounting-service insights-service billing-service admin-service audit-service bff client admin-web"
PUSH=0
PULL=0
NAMES=()
for a in "$@"; do case "$a" in --push) PUSH=1 ;; --pull) PULL=1 ;; *) NAMES+=("$a") ;; esac done
[ ${#NAMES[@]} -eq 0 ] && read -ra NAMES <<<"$ALL"

# Tags are taken before the copy: the copy has no .git directory.
GIT_SHA="$(git -C "$SRC" rev-parse HEAD)"
TAGS=(dev "sha-${GIT_SHA:0:12}")
if [ -n "${RELEASE_VERSION:-}" ]; then
  if ! [[ "$RELEASE_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
    echo "RELEASE_VERSION must look like 1.4.0, got: $RELEASE_VERSION" >&2
    exit 1
  fi
  TAGS+=("$RELEASE_VERSION")
fi
echo "=== tags: ${TAGS[*]}"

# Build from a copy on the Linux host: shared folders (/mnt/c, the macOS home) are slow for many small files.
mkdir -p "$WORK"
rsync -a --delete --exclude node_modules --exclude build --exclude .gradle --exclude .kotlin \
  --exclude .venv --exclude .claude/worktrees --exclude dist --exclude .expo --exclude .git "$SRC"/ "$WORK"/
cd "$WORK"

dockerfile() { case "$1" in
  bff) echo apps/bff/Dockerfile ;; client) echo apps/client/Dockerfile ;; admin-web) echo apps/admin/Dockerfile ;;
  admin-service | audit-service | practice-service | work-service | conversation-service | compliance-service | accounting-service | insights-service | billing-service) echo "services/$1/Dockerfile" ;;
  mail-sandbox-check) echo scripts/mail-sandbox-check/Dockerfile ;; # the staging CronJob only, so not in ALL
  document-worker-*) echo services/document-service/Dockerfile ;;
  identity-service | tax-engine | filing-service | submission-service | document-service | notification-service) echo "services/$1/Dockerfile" ;;
  *)
    echo "unknown image: $1" >&2
    return 1
    ;;
  esac }

export DOCKER_BUILDKIT=1
for n in "${NAMES[@]}"; do
  f="$(dockerfile "$n")"
  args=()
  [ "$PULL" = 1 ] && args+=(--pull)
  case "$n" in document-worker-*) args+=(--target "worker-${n#document-worker-}") ;; esac
  [ "$n" = client ] && args+=(--build-arg "EXPO_PUBLIC_BFF_URL=${EXPO_PUBLIC_BFF_URL:-}")
  for t in "${TAGS[@]}"; do args+=(-t "taxfiller/$n:$t"); done
  echo "=== building taxfiller/$n (${TAGS[*]})"
  docker build -f "$f" "${args[@]}" .
done

if [ "$PUSH" = 1 ]; then
  if curl -fsS -m 3 http://localhost:5000/v2/ >/dev/null; then
    for n in "${NAMES[@]}"; do
      for t in "${TAGS[@]}"; do
        docker tag "taxfiller/$n:$t" "localhost:5000/taxfiller/$n:$t"
        docker push "localhost:5000/taxfiller/$n:$t"
      done
    done
  else
    echo "no registry at localhost:5000, skipping push" >&2
  fi
fi
docker images 'taxfiller/*'
