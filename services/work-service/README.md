# work-service

The firm's work (AX07): jobs and their pipeline (preparer, reviewer, client approval, filing with the NRA number),
tasks and checklists per job, with jobs made from signed proposals, document requests with items and reminders,
meetings and booking slots, the NRA letters register and client approvals answered through the portal, time entries
and weekly timesheets, capacity, automation rules and deadlines made from tax-engine rule packs, job templates (also from
the ready-made services) with recurring jobs made on a schedule, registrations and certificates, on the record pattern
of [libs/records](../../libs/records/README.md).
Contract: [openapi/work.yaml](../../contracts/openapi/work.yaml); rules and what is built: [SKILL.md](SKILL.md).

## Run, build, test

Port **8092**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `work`, NATS). On a
PostgreSQL volume created before this service existed, create the database and role once with
`pnpm vm vm-service-db.sh work`. Write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| What                                   | Command                                                                                         |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Run it with everything else            | `pnpm dev:stack`, or `pnpm dev:stack -- --only work`                                            |
| Run from Gradle                        | `./gradlew :services:work-service:bootRun` (set `WORK_FLAGS_ENABLED=firm.work` to switch it on) |
| Build, tests, ktlint, detekt, ArchUnit | `./gradlew :services:work-service:check` (needs `pnpm infra:up`: PostgreSQL)                    |
| Image (build context: repository root) | `docker build -f services/work-service/Dockerfile -t taxfiller/work-service:dev .`              |

Tests use the local database `work` (role `work_svc`), each JVM in a throwaway schema; the NATS consumers and the
outbox relay are switched off and driven by the tests.

## Configuration

| Property / variable                               | Default                                                            | Meaning                                                                                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WORK_DB_URL`, `WORK_DB_USER`, `WORK_DB_PASSWORD` | `jdbc:postgresql://localhost:5432/work`, `work_svc`, `dev-service` | Database                                                                                                                                                          |
| `NATS_URL`                                        | `nats://localhost:4222`                                            | JetStream (outbox relay, consumers)                                                                                                                               |
| `WORK_CONSUMERS_ENABLED`                          | `true`                                                             | Consumers of identity's member and absence events, practice's access and proposal events, the work command, billing's issued, overdue, paid and credited invoices |
| `WORK_OUTBOX_RELAY_ENABLED`                       | `true`                                                             | Publishes `work.*` events and `audit.decision.v1` from the outbox                                                                                                 |
| `WORK_FLAGS_ENABLED`                              | empty                                                              | Flags on for everyone here, e.g. `firm.work` (default off: 404), `firm.deadline_generation`                                                                       |
| `TAX_ENGINE_URL`                                  | `http://localhost:8083`                                            | tax-engine, for the rule packs' `deadlines` section (`/v1/deadlines/generate`)                                                                                    |
| `WORK_CAPACITY_HOURS_PER_DAY`                     | `8`                                                                | Working hours per weekday in `/v1/capacity`                                                                                                                       |
| `WORK_AUTOMATIONS_SWEEP_ENABLED`                  | `true`                                                             | Every sweep: automation runs that wait for their day (every minute), reminders, recurring jobs (six hours)                                                        |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`            | `http://localhost:8081/...`                                        | Token verification                                                                                                                                                |

## Layout

`controller/` (jobs, tasks, checklists, requests, meetings, slots, NRA letters, approvals, deadlines, time entries,
timesheets and capacity, automations, `RecordEndpoints`, `RequestProblems`), `client/` (tax-engine's deadlines), `service/` (query, command, transition, bulk, the record loader, the rules of each type,
checklists, request items and reminders, the client's answer, the job–approval link, jobs from events, the access
projection), `repository/` (`JdbcRecordRepository` over the record tables, checklists, handled events, the portal
contacts), `entity/`, `dto/` (the contract's shapes and list parameters), `model/` (record kinds and state machines,
caller, checklist, ports), `mapper/`, `event/` (outbox events and the `notify.requested` command, consumers of
identity, practice and the work command, relay timer), `config/`. Migrations: `src/main/resources/db/migration/`
(`V1__work.sql`: jobs, tasks, checklists; `V2__requests_meetings_letters_approvals.sql`;
`V3__time_capacity_automations_deadlines.sql`).

## Deployment

`deploy/k8s/base/apps/work-service/` holds a ConfigMap, Deployment and Service (port 8092). Not yet listed in
`deploy/k8s/base/apps/kustomization.yaml`: list it, add its overlay patches in `scripts/k8s-gen-overlays.mjs` and a
NetworkPolicy hop from the BFF, then `pnpm k8s:gen`, once the image is pushed. The cluster's PostgreSQL creates the
`work` database on a new volume (`deploy/k8s/base/data/postgres.yaml`); an existing one needs it created by hand.
