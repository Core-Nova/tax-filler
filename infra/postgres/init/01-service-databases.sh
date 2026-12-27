#!/bin/sh
# Runs once, on first start of an empty data volume.
# Creates one database and one login role per service; a role can reach only its own database.
set -eu

PASS="${SERVICE_DB_PASSWORD:-dev-service}"

for svc in identity filing document submission audit notification admin practice work conversation compliance accounting billing insights engine; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE ROLE ${svc}_svc LOGIN PASSWORD '${PASS}';
CREATE DATABASE ${svc} OWNER ${svc}_svc;
REVOKE ALL ON DATABASE ${svc} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${svc} TO ${svc}_svc;
SQL
done

echo "service databases ready"
