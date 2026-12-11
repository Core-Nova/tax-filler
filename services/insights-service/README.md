# insights-service

The firm workspace's read models (AX12): counts behind the Today page per member, fed by the events of identity,
practice, work, compliance and billing, filtered by who may see which client, and rebuildable by replaying the
streams; management reports (money per currency), the capacity planner and the global search (slice B). Read only. Contract:
[openapi/insights.yaml](../../contracts/openapi/insights.yaml); rules and what is built: [SKILL.md](SKILL.md).

## Run, build, test

Port **8095**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `insights`, NATS). On a
PostgreSQL volume created before this service existed, create the database and role once with
`pnpm vm vm-service-db.sh insights`. Write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| What                                   | Command                                                                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Run it with everything else            | `pnpm dev:stack`, or `pnpm dev:stack -- --only insights`                                                                                   |
| Run from Gradle                        | `./gradlew :services:insights-service:bootRun` (set `INSIGHTS_FLAGS_ENABLED=firm.insights` to switch it on)                                |
| Rebuild the read models                | `./gradlew :services:insights-service:bootRun --args="--taxfiller.insights.rebuild-on-start=true"` (replays the streams once, then serves) |
| Build, tests, ktlint, detekt, ArchUnit | `./gradlew :services:insights-service:check` (needs `pnpm infra:up`: PostgreSQL)                                                           |
| Image (build context: repository root) | `docker build -f services/insights-service/Dockerfile -t taxfiller/insights-service:dev .`                                                 |

Tests use the local database `insights` (role `insights_svc`), each JVM in a throwaway schema; the NATS consumers and
the outbox relay are switched off, events are handed to the subscribed handlers directly and the rebuild runs over a
fake stream.

## Configuration

| Property / variable                                           | Default                                                                    | Meaning                                                                           |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `INSIGHTS_DB_URL`, `INSIGHTS_DB_USER`, `INSIGHTS_DB_PASSWORD` | `jdbc:postgresql://localhost:5432/insights`, `insights_svc`, `dev-service` | Database                                                                          |
| `NATS_URL`                                                    | `nats://localhost:4222`                                                    | JetStream (consumers, rebuild, outbox relay)                                      |
| `INSIGHTS_CONSUMERS_ENABLED`                                  | `true`                                                                     | The durable consumers of the firm events                                          |
| `INSIGHTS_REBUILD_ON_START`                                   | `false`                                                                    | Replay every stream from its start once at start-up                               |
| `INSIGHTS_OUTBOX_RELAY_ENABLED`                               | `true`                                                                     | Publishes `audit.decision.v1`                                                     |
| `INSIGHTS_TODAY_ZONE`                                         | `Europe/Sofia`                                                             | The time zone of "today"                                                          |
| `INSIGHTS_AT_RISK_DAYS`, `INSIGHTS_EXPIRING_DAYS`             | `7`, `30`                                                                  | How far ahead a job is at risk and an authorisation is expiring                   |
| `INSIGHTS_TARGET_HOURS`                                       | `40.00`                                                                    | Weekly hours target (work-service's capacity default)                             |
| `INSIGHTS_HOURS_PER_DAY`                                      | `8`                                                                        | Working hours a day for capacity (= work-service's setting)                       |
| `INSIGHTS_BILLING_URL`                                        | `http://localhost:8096`                                                    | billing-service, read with the caller's token for invoice totals (aging, revenue) |
| `INSIGHTS_BILLING_TIMEOUT_MS`                                 | `2000`                                                                     | Per call; slower or failing: the report is `partial: [amounts]`                   |
| `INSIGHTS_FLAGS_ENABLED`                                      | empty                                                                      | Flags on for everyone here, e.g. `firm.insights` (default off: 404)               |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`                        | `http://localhost:8081/...`                                                | Token verification                                                                |

## Layout

`controller/` (`TodayController`, `ReportController` with the planner and search controllers), `service/`
(`TodayService`, `ReportService`, `ReportBuilder`, `PlannerService`, `SearchService`, `FactProjectionService`,
`RebuildService`, the access and member projections, `FirmPermissions`, `FirmTransactions`), `repository/`
(`JdbcFactRepository`, `JdbcTodayRepository`, `JdbcReportRepository`, `JdbcSearchRepository`), `client/` (`NatsStreamReplay`), `entity/`, `dto/`, `model/` (facts, Today, ports), `mapper/`,
`event/` (listeners per producer, consumers, relay timer, rebuild at start), `config/`. Migrations in
`src/main/resources/db/migration`.
