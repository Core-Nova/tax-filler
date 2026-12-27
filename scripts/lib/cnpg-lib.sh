#!/usr/bin/env bash
# Shared helpers of the CloudNativePG scripts (Y09): vm-cnpg-migrate.sh and vm-cnpg-ops.sh source this file.
# Sourced, not run. No secret value is read or printed here: every command runs inside a database pod over its local socket.
# Variables (with defaults): KUBECONFIG, DATA_NS (taxfiller-prod-data), APP_NS (taxfiller-prod), CLUSTER (pg), OLD_POD (postgres-0).
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
DATA_NS="${DATA_NS:-taxfiller-prod-data}"
APP_NS="${APP_NS:-taxfiller-prod}"
CLUSTER="${CLUSTER:-pg}"
OLD_POD="${OLD_POD:-postgres-0}"
# the services of the layout (infra/postgres/init/01-service-databases.sh); database <name>, role <name>_svc
SERVICES="identity filing document submission audit notification admin practice work conversation compliance accounting billing insights engine"

die() {
  echo "$*" >&2
  exit 1
}

# pod of the current primary of cluster $1 (default: $CLUSTER)
primary_pod() {
  local p
  p="$(kubectl -n "$DATA_NS" get cluster "${1:-$CLUSTER}" -o jsonpath='{.status.currentPrimary}' 2>/dev/null || true)"
  [ -n "$p" ] || die "cluster ${1:-$CLUSTER} has no primary yet (kubectl -n $DATA_NS get cluster)"
  printf '%s' "$p"
}

# SQL on stdin against database $1 on the OLD server (postgres-0); unaligned, tuples only
old_sql() {
  kubectl -n "$DATA_NS" exec -i "$OLD_POD" -c postgres -- sh -c 'exec psql -U "$POSTGRES_USER" -X -q -At -v ON_ERROR_STOP=1 -d "$1"' sh "$1"
}

# SQL on stdin against database $1 on the primary of cluster ${2:-$CLUSTER}
new_sql() {
  kubectl -n "$DATA_NS" exec -i "$(primary_pod "${2:-$CLUSTER}")" -c postgres -- psql -X -q -At -v ON_ERROR_STOP=1 -d "$1"
}

# "schema.table|exact row count" per user table of database $2, with the SQL runner $1 (old_sql or new_sql), sorted.
# Two round trips: the first query writes one count(*) per table, the second runs them.
table_counts() {
  local runner="$1" db="$2" sql
  sql="$(printf '%s\n' "select format('select %L, count(*) from %I.%I', n.nspname || '.' || c.relname, n.nspname, c.relname)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname !~ '^pg_toast'
    order by 1;" | "$runner" "$db")"
  [ -n "$sql" ] || return 0
  printf '%s\n' "$sql" | sed 's/$/;/' | "$runner" "$db" | tr -d ' ' | sort
}

# databases of the old server that belong to a service (the layout), one per line
old_service_databases() {
  local db
  for db in $SERVICES; do
    if [ "$(printf "select 1 from pg_database where datname = '%s';\n" "$db" | old_sql postgres)" = 1 ]; then echo "$db"; fi
  done
}
