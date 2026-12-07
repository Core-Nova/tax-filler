#!/usr/bin/env bash
# Creates one service's database and login role in the running compose PostgreSQL when they are missing.
# infra/postgres/init/01-service-databases.sh runs only on the first start of an empty volume, so a service added
# later (practice-service, AX06) needs this once on an existing volume. Safe to run again: it changes nothing then.
# Run (any OS):  pnpm vm vm-service-db.sh <name>      e.g.  pnpm vm vm-service-db.sh practice
set -euo pipefail

name="${1:-}"
if [[ ! "$name" =~ ^[a-z][a-z0-9_]{1,30}$ ]]; then
  echo "usage: vm-service-db.sh <name>   (lower case letters, digits and _; the role is <name>_svc)" >&2
  exit 2
fi

container="$(docker ps --filter 'label=com.docker.compose.service=postgres' --format '{{.Names}}' | head -1)"
if [[ -z "$container" ]]; then
  echo "no running compose postgres container; start it with: pnpm infra:up" >&2
  exit 1
fi

pass="${SERVICE_DB_PASSWORD:-dev-service}"
superuser="${POSTGRES_SUPERUSER:-postgres}"

docker exec -i "$container" psql -v ON_ERROR_STOP=1 -q --username "$superuser" --dbname postgres <<SQL
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', '${name}_svc', '${pass}')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${name}_svc')\gexec
SELECT format('CREATE DATABASE %I OWNER %I', '${name}', '${name}_svc')
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '${name}')\gexec
REVOKE ALL ON DATABASE ${name} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${name} TO ${name}_svc;
SQL

echo "database ${name} and role ${name}_svc ready"
