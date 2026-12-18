#!/usr/bin/env bash
# Y10: scripted restore rehearsal and point-in-time recovery test (with P11). Self-contained: a throw-away PostgreSQL 16
# container writes its own marker data and archives WAL; the script takes a base backup (pg_basebackup), restores it into
# new containers (a) to the end of the archive and (b) to a recorded timestamp, and compares checksums and row counts.
# It never connects to the compose stack, k3s or any app database. Everything it creates carries the label
# taxfiller.y10-rehearsal=<run id> and is removed on exit, also after a failure (trap). Nothing else is ever removed.
# Why not CloudNativePG: cluster pg (Y09) is not installed (owner-run); once it is, use `pnpm vm vm-cnpg-ops.sh restore-test --time T`
# for the real cluster. Both paths: docs/operations/backup-restore.md, "Restore rehearsal and PITR (Y10)".
#   pnpm vm vm-restore-rehearsal.sh [--rows N] [--archive-timeout S] [--keep] [--image IMG]
#   pnpm vm vm-restore-rehearsal.sh cleanup        remove leftovers of earlier (killed) runs, label only
#   pnpm vm vm-restore-rehearsal.sh --help
set -euo pipefail

LABEL=taxfiller.y10-rehearsal
IMAGE="${REHEARSAL_IMAGE:-postgres:16-alpine}"
ROWS=100000
ARCHIVE_TIMEOUT=5
KEEP=0
RUN_ID="$(date -u +%Y%m%d%H%M%S)-$$"
PREFIX="tf-y10-$RUN_ID"
NET="$PREFIX-net"
SRC="$PREFIX-src"
V_SRC="$PREFIX-v-src"
V_ARCH="$PREFIX-v-arch"
V_BASE="$PREFIX-v-base"
TARGET_TIME=""
declare -A T=()
RC=0

usage() { sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }
log() { printf '[y10] %s\n' "$*"; }
die() {
  printf '[y10] FAIL: %s\n' "$*" >&2
  exit 1
}
now_ms() { date +%s%3N; }
secs() { awk -v a="$1" -v b="$2" 'BEGIN { printf "%.1f", (b - a) / 1000 }'; }

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
    --rows)
      ROWS="${2:?--rows needs a number}"
      shift 2
      ;;
    --archive-timeout)
      ARCHIVE_TIMEOUT="${2:?--archive-timeout needs seconds}"
      shift 2
      ;;
    --image)
      IMAGE="${2:?--image needs a name}"
      shift 2
      ;;
    --keep)
      KEEP=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *) die "unknown argument $1 (see --help)" ;;
    esac
  done
  [[ "$ROWS" =~ ^[0-9]+$ ]] && [ "$ROWS" -ge 10 ] || die "--rows must be a number >= 10"
  [[ "$ARCHIVE_TIMEOUT" =~ ^[0-9]+$ ]] && [ "$ARCHIVE_TIMEOUT" -ge 1 ] || die "--archive-timeout must be seconds >= 1"
}

# remove containers, volumes and networks carrying the label of this run ($1), or of any run of this script (no argument)
remove_labelled() {
  local filter="label=$LABEL${1:+=$1}" ids
  ids="$(docker ps -aq --filter "$filter")"
  # shellcheck disable=SC2086
  [ -z "$ids" ] || docker rm -f -v $ids >/dev/null
  ids="$(docker volume ls -q --filter "$filter")"
  # shellcheck disable=SC2086
  [ -z "$ids" ] || docker volume rm -f $ids >/dev/null
  ids="$(docker network ls -q --filter "$filter")"
  # shellcheck disable=SC2086
  [ -z "$ids" ] || docker network rm $ids >/dev/null
}

on_exit() {
  RC=$?
  trap - EXIT
  if [ "$KEEP" = 1 ] && [ "$RC" = 0 ]; then
    log "--keep: left $PREFIX-* in place; remove with: pnpm vm vm-restore-rehearsal.sh cleanup"
  else
    remove_labelled "$RUN_ID" || log "cleanup had errors; run: pnpm vm vm-restore-rehearsal.sh cleanup"
  fi
  if [ "$RC" = 0 ]; then log "PASS"; else log "FAILED (exit $RC), everything this run created was removed"; fi
  exit "$RC"
}

mk_volume() { docker volume create --label "$LABEL=$RUN_ID" "$1" >/dev/null; }

# the data volumes must belong to the postgres user (uid 70 in the alpine image)
own_volume() {
  docker run --rm --label "$LABEL=$RUN_ID" -v "$1:/v" --entrypoint sh "$IMAGE" -c 'chown postgres:postgres /v && chmod 700 /v'
}

# psql on container $1, SQL on stdin
sql() { docker exec -i "$1" psql -U postgres -X -q -At -v ON_ERROR_STOP=1 -d rehearsal; }

# container, expected pg_is_in_recovery value (f = promoted), timeout seconds
wait_ready() {
  local c="$1" want="$2" limit="$3" i=0 got=""
  while [ "$i" -lt "$limit" ]; do
    got="$(printf 'select pg_is_in_recovery();\n' | sql "$c" 2>/dev/null || true)"
    [ "$got" = "$want" ] && return 0
    sleep 1
    i=$((i + 1))
  done
  docker logs --tail 20 "$c" >&2 || true
  die "$c not ready after ${limit}s (pg_is_in_recovery=$got)"
}

start_source() {
  log "starting the throw-away source $SRC ($IMAGE, WAL archiving on, archive_timeout ${ARCHIVE_TIMEOUT}s)"
  local v
  for v in "$V_SRC" "$V_ARCH" "$V_BASE"; do
    mk_volume "$v"
    own_volume "$v"
  done
  docker network create --label "$LABEL=$RUN_ID" "$NET" >/dev/null
  docker run -d --name "$SRC" --label "$LABEL=$RUN_ID" --network "$NET" \
    -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=rehearsal -e PGDATA=/pgdata \
    -v "$V_SRC:/pgdata" -v "$V_ARCH:/archive" -v "$V_BASE:/base" "$IMAGE" \
    -c wal_level=replica -c archive_mode=on -c "archive_timeout=${ARCHIVE_TIMEOUT}s" \
    -c "archive_command=test ! -f /archive/%f && cp %p /archive/%f" >/dev/null
  wait_ready "$SRC" f 60
}

seed_base() {
  log "seeding marker table with $ROWS rows"
  printf "create table marker (id bigint primary key, phase text not null, payload text not null);\ninsert into marker select g, 'base', md5(g::text) from generate_series(1, %s) g;\n" "$ROWS" | sql "$SRC"
}

base_backup() {
  log "pg_basebackup (plain format, WAL streamed) into the base volume"
  T[bb0]="$(now_ms)"
  docker exec -u root "$SRC" sh -c 'chown postgres:postgres /base'
  docker exec "$SRC" pg_basebackup -U postgres -h /var/run/postgresql -D /base/data -Fp -X stream -c fast -l y10-rehearsal
  T[bb1]="$(now_ms)"
  log "base backup took $(secs "${T[bb0]}" "${T[bb1]}") s"
}

# marker rows before and after a recorded timestamp; the timestamp is taken by the server in its own clock
write_pitr_rows() {
  log "writing 'before' rows, recording the target time, writing 'after' rows"
  printf "insert into marker select g, 'before', md5(g::text) from generate_series(%s, %s) g;\n" "$((ROWS + 1))" "$((ROWS + 50))" | sql "$SRC"
  sleep 1
  TARGET_TIME="$(printf "select to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00';\n" | sql "$SRC")"
  sleep 1
  printf "insert into marker select g, 'after', md5(g::text) from generate_series(%s, %s) g;\n" "$((ROWS + 101))" "$((ROWS + 130))" | sql "$SRC"
  log "target time $TARGET_TIME"
}

# a last committed row, no forced WAL switch: how long until it is in the archive (the observed RPO window)
measure_rpo() {
  local t0 t1 want i=0
  printf "insert into marker values (%s, 'tail', md5('tail'));\n" "$((ROWS + 1000))" | sql "$SRC"
  t0="$(now_ms)"
  want="$(printf 'select pg_walfile_name(pg_current_wal_insert_lsn());\n' | sql "$SRC")"
  while [ "$i" -lt $((ARCHIVE_TIMEOUT * 4 + 30)) ]; do
    docker exec "$SRC" test -f "/archive/$want" 2>/dev/null && break
    sleep 1
    i=$((i + 1))
  done
  docker exec "$SRC" test -f "/archive/$want" || die "WAL $want was not archived"
  t1="$(now_ms)"
  T[rpo]="$(secs "$t0" "$t1")"
  log "last commit reached the archive after ${T[rpo]} s (archive_timeout ${ARCHIVE_TIMEOUT}s)"
}

# rows per phase and a checksum over every row of the marker table of container $1, as one line
fingerprint() {
  printf "select coalesce(string_agg(phase || '=' || n, ',' order by phase), '') || ' sum=' || (select md5(string_agg(id || phase || payload, ',' order by id)) from marker) from (select phase, count(*) n from marker group by phase) s;\n" | sql "$1"
}

# new data volume $2 holding a copy of the base backup, set up for archive recovery (target time $3, empty = end of archive)
prepare_restore_volume() {
  local vol="$1" when="$2" extra=""
  mk_volume "$vol"
  own_volume "$vol"
  docker run --rm --label "$LABEL=$RUN_ID" -v "$V_BASE:/base:ro" -v "$vol:/pgdata" --entrypoint sh "$IMAGE" -c \
    'cp -a /base/data/. /pgdata/ && rm -f /pgdata/postmaster.pid && touch /pgdata/recovery.signal'
  if [ -n "$when" ]; then
    extra="recovery_target_time = '$when'"$'\n'"recovery_target_action = 'promote'"
  fi
  printf "restore_command = 'cp /archive/%%f %%p'\n%s\n" "$extra" |
    docker run --rm -i --label "$LABEL=$RUN_ID" -v "$vol:/pgdata" --entrypoint sh "$IMAGE" -c 'cat >> /pgdata/postgresql.auto.conf'
}

# restore the base backup into a new container named $1 (target time $2, empty = end of archive); stores T[$1] seconds
restore_to() {
  local name="$1" when="${2:-}" t0 t1 vol="$PREFIX-v-$1"
  log "restoring into $name${when:+ at $when}"
  t0="$(now_ms)"
  prepare_restore_volume "$vol" "$when"
  docker run -d --name "$PREFIX-$name" --label "$LABEL=$RUN_ID" --network "$NET" -e PGDATA=/pgdata \
    -v "$vol:/pgdata" -v "$V_ARCH:/archive:ro" "$IMAGE" -c archive_mode=off >/dev/null
  wait_ready "$PREFIX-$name" f 120
  t1="$(now_ms)"
  T[$name]="$(secs "$t0" "$t1")"
  log "$name restored and promoted in ${T[$name]} s"
}

expect_equal() {
  [ "$2" = "$3" ] || die "$1: expected [$2] got [$3]"
  log "ok: $1 ($3)"
}

verify_full() {
  expect_equal "full restore equals the source (rows per phase and checksum of every row)" \
    "$(fingerprint "$SRC")" "$(fingerprint "$PREFIX-restore-full")"
}

verify_pitr() {
  local c="$PREFIX-restore-pitr"
  expect_equal "point in time restore holds only base and before rows" "base,before" \
    "$(printf "select string_agg(distinct phase, ',' order by phase) from marker;\n" | sql "$c")"
  expect_equal "before rows complete" 50 "$(printf "select count(*) from marker where phase = 'before';\n" | sql "$c")"
  expect_equal "no row written after the target time" 0 \
    "$(printf "select count(*) from marker where phase in ('after', 'tail');\n" | sql "$c")"
  expect_equal "total rows at the target time" "$((ROWS + 50))" "$(printf 'select count(*) from marker;\n' | sql "$c")"
}

report() {
  echo "== Y10 restore rehearsal (path: throw-away PostgreSQL container, pg_basebackup + WAL archive; CloudNativePG not used)"
  echo "image                      $IMAGE"
  echo "marker rows (base)         $ROWS"
  echo "base backup                $(secs "${T[bb0]}" "${T[bb1]}") s"
  echo "restore to end of archive  ${T[restore - full]} s (RTO measured: empty volume to promoted and queryable)"
  echo "restore to target time     ${T[restore - pitr]} s (target $TARGET_TIME)"
  echo "observed RPO window        ${T[rpo]} s (last commit to archived WAL, archive_timeout ${ARCHIVE_TIMEOUT}s)"
}

main() {
  if [ "${1:-}" = cleanup ]; then
    remove_labelled ""
    log "removed every leftover labelled $LABEL"
    exit 0
  fi
  parse_args "$@"
  command -v docker >/dev/null || die "docker not found (run in the VM: pnpm vm vm-restore-rehearsal.sh)"
  trap on_exit EXIT
  start_source
  seed_base
  base_backup
  write_pitr_rows
  measure_rpo
  restore_to restore-full ""
  verify_full
  restore_to restore-pitr "$TARGET_TIME"
  verify_pitr
  report
}

main "$@"
