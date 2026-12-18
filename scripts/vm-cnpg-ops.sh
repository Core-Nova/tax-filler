#!/usr/bin/env bash
# Y09: day-two commands for the prod CloudNativePG cluster pg; kubectl only (the `cnpg` kubectl plugin is not needed).
# Owner-run: backup, restore-test and failover create or disturb things in taxfiller-prod-data. Runbook section 7.
#   pnpm vm vm-cnpg-ops.sh status                       instances, roles, lag, newest backups, archive state
#   pnpm vm vm-cnpg-ops.sh backup                       an on-demand base backup, waits until it is completed
#   pnpm vm vm-cnpg-ops.sh restore-test [--time T]      restore into the throwaway cluster pg-restore-test and compare
#                                                       with the live data; T = 'YYYY-MM-DD HH:MM:SS+00' for point in time
#   pnpm vm vm-cnpg-ops.sh restore-clean                delete pg-restore-test and its volume
#   pnpm vm vm-cnpg-ops.sh switchover                   planned: the replica becomes primary, the old primary follows
#   pnpm vm vm-cnpg-ops.sh failover                     unplanned: the primary pod is killed; measures the time to a new primary
# Env: DATA_NS, APP_NS, CLUSTER, TIMEOUT (seconds, default 900), see scripts/lib/cnpg-lib.sh.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="${REPO:-$(cd "$HERE/.." && pwd)}"
# shellcheck disable=SC1091
. "$HERE/lib/cnpg-lib.sh"
TIMEOUT="${TIMEOUT:-900}"
RESTORE_NAME=pg-restore-test

cmd="${1:-}"
shift || true

instance_table() {
  kubectl -n "$DATA_NS" get pods -l "cnpg.io/cluster=$CLUSTER" -L cnpg.io/instanceRole \
    -o custom-columns='POD:.metadata.name,ROLE:.metadata.labels.cnpg\.io/instanceRole,READY:.status.containerStatuses[*].ready,RESTARTS:.status.containerStatuses[*].restartCount,NODE:.spec.nodeName'
}

status() {
  kubectl -n "$DATA_NS" get cluster "$CLUSTER"
  instance_table
  echo "== replication (on the primary)"
  printf "select application_name, state, sync_state, pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) as replay_lag_bytes from pg_stat_replication;\n" | new_sql postgres
  echo "== WAL archiver (on the primary)"
  printf "select archived_count, failed_count, last_archived_wal, last_archived_time, last_failed_time from pg_stat_archiver;\n" | new_sql postgres
  echo "== backups"
  kubectl -n "$DATA_NS" get backup --sort-by=.metadata.creationTimestamp 2>/dev/null | tail -8
  kubectl -n "$DATA_NS" get scheduledbackup 2>/dev/null
}

backup() {
  local name
  name="pg-manual-$(date -u +%Y%m%d-%H%M%S)"
  kubectl -n "$DATA_NS" apply -f - <<YAML
apiVersion: postgresql.cnpg.io/v1
kind: Backup
metadata:
  name: $name
  namespace: $DATA_NS
spec:
  cluster: { name: $CLUSTER }
  method: plugin
  pluginConfiguration: { name: barman-cloud.cloudnative-pg.io }
  target: prefer-standby
YAML
  echo "waiting for $name (up to ${TIMEOUT}s)"
  kubectl -n "$DATA_NS" wait --for=jsonpath='{.status.phase}'=completed "backup/$name" --timeout="${TIMEOUT}s" ||
    {
      kubectl -n "$DATA_NS" get backup "$name" -o jsonpath='{.status.phase}{" "}{.status.error}{"\n"}'
      die "backup $name did not complete"
    }
  kubectl -n "$DATA_NS" get backup "$name"
}

restore_test() {
  local target="" time=""
  while [ $# -gt 0 ]; do
    case "$1" in
    --time)
      time="${2:?--time needs a timestamp}"
      shift 2
      ;;
    *) die "unknown option $1" ;;
    esac
  done
  [ -z "$time" ] || target="      recoveryTarget:\n        targetTime: '$time'"
  # the restored cluster gets the image of pg, so the major version matches
  local image
  image="$(kubectl -n "$DATA_NS" get cluster "$CLUSTER" -o jsonpath='{.spec.imageName}')"
  [ -n "$image" ] || die "cluster $CLUSTER has no spec.imageName"
  if kubectl -n "$DATA_NS" get cluster "$RESTORE_NAME" >/dev/null 2>&1; then die "$RESTORE_NAME exists: run restore-clean first"; fi
  sed -e "s|__NAME__|$RESTORE_NAME|; s|__NAMESPACE__|$DATA_NS|; s|__IMAGE__|$image|" \
    -e "s|^      # __TARGET__\$|$target|" "$REPO/deploy/platform/cnpg/restore-test.yaml" | kubectl apply -f -
  echo "restoring into $RESTORE_NAME (up to ${TIMEOUT}s) ..."
  kubectl -n "$DATA_NS" wait --for=condition=Ready "cluster/$RESTORE_NAME" --timeout="${TIMEOUT}s" ||
    {
      kubectl -n "$DATA_NS" get cluster "$RESTORE_NAME"
      kubectl -n "$DATA_NS" get pods -l "cnpg.io/cluster=$RESTORE_NAME"
      die "restore did not finish: logs of the job pod $RESTORE_NAME-1-full-recovery"
    }
  echo "== restored databases"
  printf "select datname || ' ' || pg_size_pretty(pg_database_size(datname)) from pg_database where not datistemplate order by 1;\n" | new_sql postgres "$RESTORE_NAME"
  if [ -z "$time" ]; then
    echo "== row counts, live cluster against the restore (rows written after the last archived WAL may differ)"
    local db a b
    for db in $SERVICES; do
      a="$(table_counts new_sql "$db")"
      b="$(table_counts restored_sql "$db")"
      if [ "$a" = "$b" ]; then echo "$db: same"; else
        echo "$db: differs (live left, restore right)"
        diff <(printf '%s\n' "$a") <(printf '%s\n' "$b") | head -20 || true
      fi
    done
  else
    echo "point in time $time: inspect with: kubectl -n $DATA_NS exec -it $RESTORE_NAME-1 -c postgres -- psql -d <database>"
  fi
  echo "when done: pnpm vm vm-cnpg-ops.sh restore-clean"
}
restored_sql() { new_sql "$1" "$RESTORE_NAME"; }

restore_clean() {
  kubectl -n "$DATA_NS" delete cluster "$RESTORE_NAME" --ignore-not-found --wait=true
  kubectl -n "$DATA_NS" get pvc -l "cnpg.io/cluster=$RESTORE_NAME" 2>/dev/null || true
}

wait_primary_change() { # old primary pod; prints seconds
  local old="$1" t0 now cur
  t0="$(date +%s)"
  while :; do
    cur="$(kubectl -n "$DATA_NS" get cluster "$CLUSTER" -o jsonpath='{.status.currentPrimary}' 2>/dev/null || true)"
    if [ -n "$cur" ] && [ "$cur" != "$old" ] && [ "$(printf 'select pg_is_in_recovery();\n' | new_sql postgres 2>/dev/null || echo t)" = f ]; then break; fi
    now="$(date +%s)"
    [ $((now - t0)) -lt "$TIMEOUT" ] || die "no new primary within ${TIMEOUT}s"
    sleep 1
  done
  echo "new primary $cur after $(($(date +%s) - t0)) s"
}

probe() { # write a marker row on the primary and print it
  printf "create table if not exists cnpg_probe (at timestamptz default now(), note text);\ninsert into cnpg_probe(note) values ('%s') returning note;\n" "$1" | new_sql postgres
}

switchover() {
  local old target
  old="$(primary_pod)"
  target="$(kubectl -n "$DATA_NS" get pods -l "cnpg.io/cluster=$CLUSTER,cnpg.io/instanceRole=replica" -o jsonpath='{.items[0].metadata.name}')"
  [ -n "$target" ] || die "no replica to promote"
  probe "before-switchover" >/dev/null
  # the same request the cnpg plugin sends: the operator promotes the target and demotes the old primary
  kubectl -n "$DATA_NS" patch cluster "$CLUSTER" --subresource=status --type=merge -p "{\"status\":{\"targetPrimary\":\"$target\"}}"
  wait_primary_change "$old"
  echo "marker rows on the new primary:"
  printf 'select note from cnpg_probe order by at;\n' | new_sql postgres
  probe "after-switchover"
  instance_table
}

failover() {
  local old
  old="$(primary_pod)"
  probe "before-failover" >/dev/null
  echo "killing $old (no grace period) ..."
  kubectl -n "$DATA_NS" delete pod "$old" --force --grace-period=0 >/dev/null 2>&1
  wait_primary_change "$old"
  echo "marker rows on the new primary (the committed one must be there):"
  printf 'select note from cnpg_probe order by at;\n' | new_sql postgres
  probe "after-failover"
  echo "waiting for the old primary to rejoin as a replica ..."
  kubectl -n "$DATA_NS" wait --for=condition=Ready "cluster/$CLUSTER" --timeout="${TIMEOUT}s" || true
  instance_table
  echo "the marker table lives in database postgres of the cluster; remove it: printf 'drop table cnpg_probe;' | kubectl -n $DATA_NS exec -i \$(kubectl -n $DATA_NS get cluster $CLUSTER -o jsonpath='{.status.currentPrimary}') -c postgres -- psql -d postgres"
}

case "$cmd" in
status) status ;;
backup) backup ;;
restore-test) restore_test "$@" ;;
restore-clean) restore_clean ;;
switchover) switchover ;;
failover) failover ;;
*) die "usage: vm-cnpg-ops.sh status | backup | restore-test [--time T] | restore-clean | switchover | failover" ;;
esac
