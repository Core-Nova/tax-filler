#!/usr/bin/env bash
# Samples the number of connections on the shared local PostgreSQL (read-only: counts rows of pg_stat_activity).
# Run (any OS):  pnpm vm vm-pg-connections.sh [seconds=120] [interval=2]
# Prints "<time> <connections>" per sample and the peak at the end. Stops early when the file
# given by $STOP_FILE (optional) exists. Use it beside a Gradle run to measure the connection budget of tests
# (libs/testing/README.md, "Connection budget").
set -euo pipefail
SECONDS_TOTAL="${1:-120}"
INTERVAL="${2:-2}"
CONTAINER="$(docker ps --format '{{.Names}}' | grep -i postgres | head -1 || true)"
[ -n "$CONTAINER" ] || {
  echo "no postgres container running (pnpm infra:up)"
  exit 1
}
peak=0
end=$((SECONDS + SECONDS_TOTAL))
while [ "$SECONDS" -lt "$end" ]; do
  if [ -n "${STOP_FILE:-}" ] && [ -e "$STOP_FILE" ]; then break; fi
  total="$(docker exec "$CONTAINER" psql -U "${POSTGRES_SUPERUSER:-postgres}" -tA -c 'select count(*) from pg_stat_activity' 2>/dev/null | tr -d '[:space:]' || true)"
  if [ -n "$total" ]; then
    if [ "$total" -gt "$peak" ]; then peak="$total"; fi
    echo "$(date +%T) $total"
  fi
  sleep "$INTERVAL"
done
echo "PEAK $peak"
