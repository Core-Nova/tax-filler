# audit-service

The audit trail (PV09): every access decision record (`audit.decision.v1`) stored once, append-only, in one hash chain
per day; "who saw my data" for the person; the firm's access log for its partners; a chain check for staff. Contract:
[openapi/audit.yaml](../../contracts/openapi/audit.yaml); events: [events/audit.md](../../contracts/events/audit.md);
rules: [SKILL.md](SKILL.md).

## Run on macOS, Linux or Windows

Port **8090**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `audit`, NATS). Every command runs from
the repository root; write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| Goal                                | Command                                                                                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Run it with everything else (way A) | `pnpm dev:stack`, or `pnpm dev:stack -- --only audit` for this service alone                                                                 |
| Run it from Gradle                  | `./gradlew :services:audit-service:bootRun`                                                                                                  |
| Tests, ktlint, detekt, ArchUnit     | `./gradlew :services:audit-service:check` (needs `pnpm infra:up`)                                                                            |
| Container image (way B)             | `docker build -f services/audit-service/Dockerfile -t taxfiller/audit-service:dev .`; on Windows `pnpm vm docker-build-all.sh audit-service` |
| Kubernetes (way C)                  | part of `pnpm k8s:up`; see the [root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host)                                         |

Set-up of the tools and the data stores: [root README, Getting started](../../README.md#getting-started).

## Run, build, test

| What                                   | Command                                                                                                   |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Build, tests, ktlint, detekt, ArchUnit | `.\gradlew.bat :services:audit-service:check` (needs `pnpm infra:up`: PostgreSQL)                         |
| Run locally (port **8090**)            | `.\gradlew.bat :services:audit-service:bootRun` (PostgreSQL `audit`, NATS, identity-service JWKS on 8081) |
| Image (build context: repository root) | `docker build -f services/audit-service/Dockerfile -t taxfiller/audit-service:dev .`                      |

Tests run against the local PostgreSQL database `audit` (role `audit_svc`), each JVM in a throwaway schema; NATS
and the scheduled jobs are switched off (`taxfiller.audit.nats.enabled=false`, `taxfiller.audit.jobs.enabled=false`).
The database and role are created by `infra/postgres/init/01-service-databases.sh` (and by the cluster's postgres).

## Configuration

| Property / variable                                  | Default                                                              | Meaning                                                                                                                |
| ---------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `AUDIT_DB_URL`, `AUDIT_DB_USER`, `AUDIT_DB_PASSWORD` | `jdbc:postgresql://localhost:5432/audit`, `audit_svc`, `dev-service` | Database                                                                                                               |
| `NATS_URL`                                           | `nats://localhost:4222`                                              | JetStream                                                                                                              |
| `AUDIT_NATS_ENABLED`                                 | `true`                                                               | The consumers `audit-service-decisions` (AUDIT) and `audit-service-user-deleted` (IDENTITY)                            |
| `AUDIT_JOBS_ENABLED`                                 | `true`                                                               | Nightly jobs: verify yesterday's chain (`AUDIT_VERIFY_CRON`, 01:30 UTC), retention (`AUDIT_RETENTION_CRON`, 03:00 UTC) |
| `AUDIT_RETENTION_YEARS`                              | `5`                                                                  | Years kept before the current one; fewer than 5 stops the start (the database refuses it too)                          |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`               | `http://localhost:8081/...`                                          | Token verification                                                                                                     |
| `taxfiller.audit.decisions.owner-read-sample-rate`   | `0.0`                                                                | Own decisions of this service: an owner reading their list is not recorded                                             |

## Layout

`controller/` (`AuditController`), `service/` (append with hash chain, ingest, chain verification, access history,
retention, erasure), `repository/` (`JdbcDecisionRecordRepository`, INSERT and SELECT only), `entity/`, `dto/`,
`model/`, `mapper/` (event reader, row and DTO mappers, cursor codec), `event/` (consumers, nightly jobs, the local
`DecisionRecorder`), `config/`. Migration: `src/main/resources/db/migration/V1__decision_record.sql`.

## Deployment

`deploy/k8s/base/apps/audit-service/` holds a ConfigMap, Deployment and Service (port 8090). Like admin-service it is
not yet listed in `deploy/k8s/base/apps/kustomization.yaml`, so no environment runs it: list it there, add its
ConfigMap patches (DB URL, NATS, issuer, JWKS) in `scripts/k8s-gen-overlays.mjs` and a NetworkPolicy hop from the BFF,
then `pnpm k8s:gen`, once the image is pushed (`scripts/docker-build-all.sh --push audit-service`).

Error reports (OP01c): the service has a flag client now (`config/FlagConfig.kt`, the configured snapshot as in
filing-service: `AUDIT_FLAGS_ENABLED`, `TAXFILLER_ENVIRONMENT`), so with `ERROR_TRACKING_DSN` set and
`AUDIT_FLAGS_ENABLED=ops.error_reporting` libs/web reports unexpected errors and failed NATS deliveries (ADR 0005).

Back to [services](../README.md) · index: [docs/README.md](../../docs/README.md).
