# admin-service

Owns the feature flag store and, later, the admin panel's back end. Flags are defined in
[flags/registry.yaml](../../flags/README.md); this service holds the overrides and targeting per
environment, keeps a history of every change and serves a snapshot that other services read
through OpenFeature. Contract and rules for agents: [SKILL.md](SKILL.md).

Port 8087, database `admin` (role `admin_svc`, created by `infra/postgres/init`; on a machine whose
PostgreSQL volume already exists, create the role and database by hand, as the init script does).

## Run and test

```
pnpm infra:up                                         # PostgreSQL, NATS
.\gradlew.bat :services:admin-service:bootRun
.\gradlew.bat :services:admin-service:test            # needs the PostgreSQL above
```

Settings (environment): `ADMIN_DB_URL`, `ADMIN_DB_USER`, `ADMIN_DB_PASSWORD`, `IDENTITY_JWKS_URI`,
`IDENTITY_ISSUER`, `NATS_URL`, `ADMIN_ENVIRONMENT` (default `dev`).
