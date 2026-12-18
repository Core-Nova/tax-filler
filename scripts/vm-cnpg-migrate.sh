#!/usr/bin/env bash
# Y09: moves the prod data from the old PostgreSQL (StatefulSet postgres, pod postgres-0) into the CloudNativePG cluster pg:
# one `pg_dump -Fc | pg_restore` stream per database, no dump file at rest, no password on any command line (both ends run
# inside their pods on the local socket). Owner-run; the runbook (docs/operations/runbook.md, section 7) says when.
#   pnpm vm vm-cnpg-migrate.sh acl                 close CONNECT to PUBLIC on every database; --check only reports
#   pnpm vm vm-cnpg-migrate.sh copy [db ...]       copy (default: every service database the old server has)
#   pnpm vm vm-cnpg-migrate.sh verify [db ...]     compare exact row counts per table, old against new
#   pnpm vm vm-cnpg-migrate.sh status              databases and sizes on both sides
# `copy` reads the old server only and REPLACES the content of the target database (pg_restore --clean --if-exists, one
# transaction per database). It refuses to run once the services use pg-rw (the cutover is done) and, without --live, while a
# service Deployment in the app namespace has ready pods (stop them first: runbook, maintenance window).
# Env: DATA_NS, APP_NS, CLUSTER, OLD_POD (scripts/lib/cnpg-lib.sh).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
. "$HERE/lib/cnpg-lib.sh"

cmd="${1:-}"
shift || true
live=0
check_only=0
dbs=()
for a in "$@"; do
  case "$a" in
    --live) live=1 ;;
    --check) check_only=1 ;;
    -*) die "unknown option $a" ;;
    *) dbs+=("$a") ;;
  esac
done
for d in "${dbs[@]:-}"; do
  [ -z "$d" ] || case " $SERVICES " in *" $d "*) ;; *) die "$d is not a service database ($SERVICES)" ;; esac
done

cutover_done() {
  kubectl -n "$APP_NS" get configmap identity-service-config -o jsonpath='{.data.IDENTITY_DB_URL}' 2>/dev/null | grep -q "pg-rw"
}

acl() {
  local db
  if [ "$check_only" = 0 ]; then
    for db in $SERVICES; do
      new_sql postgres <<SQL
SELECT 'database $db is missing on cluster $CLUSTER' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '$db');
SQL
      printf 'REVOKE ALL ON DATABASE %s FROM PUBLIC;\nGRANT CONNECT ON DATABASE %s TO %s_svc;\n' "$db" "$db" "$db" | new_sql postgres >/dev/null
    done
    echo "CONNECT revoked from PUBLIC; each service role may connect to its own database"
  fi
  local wrong
  wrong="$(new_sql postgres <<'SQL'
SELECT d.datname || ' <- ' || r.rolname
FROM pg_database d CROSS JOIN pg_roles r
WHERE r.rolname ~ '_svc$' AND NOT d.datistemplate AND d.datname <> 'postgres'
  AND r.rolname <> d.datname || '_svc' AND has_database_privilege(r.rolname, d.datname, 'CONNECT')
ORDER BY 1;
SQL
)"
  if [ -n "$wrong" ]; then echo "roles that can connect to another service's database:"; echo "$wrong"; return 1; fi
  echo "check ok: no service role can connect to another service's database"
}

copy_one() {
  local db="$1"
  [ "$(printf "select 1 from pg_database where datname = '%s';\n" "$db" | new_sql postgres)" = 1 ] ||
    die "database $db does not exist on cluster $CLUSTER yet (the Database objects sync first; kubectl -n $DATA_NS get database)"
  echo "copy $db ..."
  # the pipe carries the dump: nothing is written to disk here or in the pods; pipefail turns a failure at either end into an exit
  kubectl -n "$DATA_NS" exec "$OLD_POD" -c postgres -- sh -c 'exec pg_dump -U "$POSTGRES_USER" -Fc --no-owner --no-acl "$1"' sh "$db" |
    kubectl -n "$DATA_NS" exec -i "$(primary_pod)" -c postgres -- \
      pg_restore -d "$db" --clean --if-exists --no-owner --no-acl --role="${db}_svc" --single-transaction
}

copy() {
  cutover_done && die "the services already use pg-rw: copying from the old server would overwrite live data (rollback is runbook section 7.9)"
  if [ "$live" = 0 ]; then
    local ready
    ready="$(kubectl -n "$APP_NS" get deploy -o jsonpath='{range .items[*]}{.metadata.name}={.status.readyReplicas}{"\n"}{end}' | awk -F= '$2 > 0 {print $1}' | tr '\n' ' ')"
    [ -z "$ready" ] || die "services are running ($ready): stop them for the final copy (runbook 7.7) or pass --live for a rehearsal copy"
  fi
  local list=("${dbs[@]}")
  if [ "${#list[@]}" -eq 0 ] || [ -z "${list[0]:-}" ]; then mapfile -t list < <(old_service_databases); fi
  [ "${#list[@]}" -gt 0 ] || die "the old server has no service database"
  local db
  for db in "${list[@]}"; do copy_one "$db"; done
  echo "copied: ${list[*]}"
  echo "databases of the layout that the old server does not have (they stay empty; their service creates the schema on first start): $(comm -13 <(printf '%s\n' "${list[@]}" | sort) <(echo $SERVICES | tr ' ' '\n' | sort) | tr '\n' ' ')"
}

verify() {
  local list=("${dbs[@]}") bad=0 db
  if [ "${#list[@]}" -eq 0 ] || [ -z "${list[0]:-}" ]; then mapfile -t list < <(old_service_databases); fi
  for db in "${list[@]}"; do
    local a b
    a="$(table_counts old_sql "$db")"
    b="$(table_counts new_sql "$db")"
    if [ "$a" = "$b" ]; then
      echo "$db: ok ($(printf '%s\n' "$a" | grep -c .) tables, $(printf '%s\n' "$a" | awk -F'|' '{s += $2} END {print s + 0}') rows)"
    else
      echo "$db: DIFFERENT (old left, new right)"
      diff <(printf '%s\n' "$a") <(printf '%s\n' "$b") || true
      bad=1
    fi
  done
  return "$bad"
}

status() {
  echo "== old server ($OLD_POD)"
  printf "select datname || ' ' || pg_size_pretty(pg_database_size(datname)) from pg_database where not datistemplate order by 1;\n" | old_sql postgres
  echo "== cluster $CLUSTER (primary $(primary_pod))"
  printf "select datname || ' ' || pg_size_pretty(pg_database_size(datname)) || ' ' || datcollate from pg_database where not datistemplate order by 1;\n" | new_sql postgres
}

case "$cmd" in
  acl) acl ;;
  copy) copy ;;
  verify) verify ;;
  status) status ;;
  *) die "usage: vm-cnpg-migrate.sh acl [--check] | copy [--live] [db ...] | verify [db ...] | status" ;;
esac
