#!/usr/bin/env bash
# Starts or stops what the gateway test needs on the Linux host: stub upstreams on 8080 (bff), 8081
# (identity), 8091 (practice), 8093 (conversation) and 8096 (billing), and Kong from compose with the config file in $KONG_E2E_CONFIG (a path as the host sees it).
# Run (any OS):  pnpm vm vm-kong-e2e.sh up|down   (scripts/kong-e2e.test.mjs does this for you)
set -euo pipefail
cd "$REPO"
mode="${1:?usage: vm-kong-e2e.sh up|down}"
dir="$REPO/build/kong-e2e"
compose() { docker compose -f "$REPO/docker-compose.yml" --profile gateway "$@"; }

case "$mode" in
  up)
    mkdir -p "$dir"
    if [ -f "$dir/stub.pid" ]; then kill "$(cat "$dir/stub.pid")" 2>/dev/null || true; fi
    nohup python3 "$REPO/scripts/kong-stub-upstream.py" 8080 8081 8091 8093 8096 >"$dir/stub.log" 2>&1 &
    echo $! >"$dir/stub.pid"
    compose up -d redis
    # fresh rate-limit counters, so a rerun within a minute starts from zero
    docker exec taxfiller-redis-1 sh -c 'redis-cli -a "${REDIS_PASSWORD:-dev-redis}" --no-auth-warning --scan --pattern "ratelimit:*" | xargs -r redis-cli -a "${REDIS_PASSWORD:-dev-redis}" --no-auth-warning del >/dev/null' || true
    KONG_DECLARATIVE_FILE="${KONG_E2E_CONFIG:?KONG_E2E_CONFIG not set}" compose up -d --wait --force-recreate kong
    ;;
  down)
    if [ -f "$dir/stub.pid" ]; then kill "$(cat "$dir/stub.pid")" 2>/dev/null || true; rm -f "$dir/stub.pid"; fi
    compose rm -sf kong
    ;;
  *) echo "unknown mode $mode" >&2; exit 2 ;;
esac
