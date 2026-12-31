# compliance-service

The firm's AML (ЗМИП) files (AX09): one file per client group and review round with the risk answers and the rating
they give, the checks of the demo (identity of the representative, register extract, beneficial owners, source of
funds, PEP and sanctions screening, risk rating, partner approval for high risk), beneficial owners, references to
documents in document-service, submit, approve, reject and re-review with review dates, on the record pattern of
[libs/records](../../libs/records/README.md); the staff AML training log, re-review reminders and the deletion of former
clients' files (and of files rejected for people who never became clients) after the retention period, both by a scheduled sweep; document-service then deletes their evidence. Answers and owners are sealed at rest. The
scoring, the review rules and the retention period are placeholders `[verify]` until checked against ЗМИП. Contract: [openapi/compliance.yaml](../../contracts/openapi/compliance.yaml);
rules and what is built: [SKILL.md](SKILL.md).

## Run, build, test

Port **8094**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `compliance`, NATS).
On a PostgreSQL volume created before this service existed, create the database and role once with
`pnpm vm vm-service-db.sh compliance`. Write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| What                                   | Command                                                                                                           |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Run it with everything else            | `pnpm dev:stack`, or `pnpm dev:stack -- --only compliance`                                                        |
| Run from Gradle                        | `./gradlew :services:compliance-service:bootRun` (set `COMPLIANCE_FLAGS_ENABLED=firm.compliance` to switch it on) |
| Build, tests, ktlint, detekt, ArchUnit | `./gradlew :services:compliance-service:check` (needs `pnpm infra:up`: PostgreSQL)                                |
| Image (build context: repository root) | `docker build -f services/compliance-service/Dockerfile -t taxfiller/compliance-service:dev .`                    |

Tests use the local database `compliance` (role `compliance_svc`), each JVM in a throwaway schema; the NATS consumers
and the outbox relay are switched off and driven by the tests.

## Configuration

| Property / variable                                                 | Default                                                                        | Meaning                                                                                 |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `COMPLIANCE_DB_URL`, `COMPLIANCE_DB_USER`, `COMPLIANCE_DB_PASSWORD` | `jdbc:postgresql://localhost:5432/compliance`, `compliance_svc`, `dev-service` | Database                                                                                |
| `NATS_URL`                                                          | `nats://localhost:4222`                                                        | JetStream (outbox relay, consumers)                                                     |
| `COMPLIANCE_CONSUMERS_ENABLED`                                      | `true`                                                                         | Consumers of the identity member events and practice's client, status and portal events |
| `COMPLIANCE_OUTBOX_RELAY_ENABLED`                                   | `true`                                                                         | Publishes `compliance.*` events and `audit.decision.v1` from the outbox                 |
| `COMPLIANCE_FIELD_KEYS`, `COMPLIANCE_FIELD_KEY_ACTIVE`              | empty (development key, refused behind https)                                  | AES-256 keys sealing answers and owners (`kid:base64,...`) and the one new values use   |
| `COMPLIANCE_REVIEW_LOW`, `_MEDIUM`, `_HIGH`                         | `P2Y`, `P1Y`, `P6M`                                                            | Next review after an approval, by rating `[verify]`                                     |
| `COMPLIANCE_EXTRACT_MAX_AGE`                                        | `P6M`                                                                          | Oldest register extract the `reg` check takes `[verify]`                                |
| `COMPLIANCE_REVIEW_REMINDER_LEAD`                                   | `P30D`                                                                         | How long before the review date the re-review reminder goes out                         |
| `COMPLIANCE_RETENTION_PERIOD`                                       | `P5Y`                                                                          | How long a former client's files are kept, then deleted `[verify]`                      |
| `COMPLIANCE_RETENTION_MAX_EXTENSION`                                | `P2Y`                                                                          | The most a partner may add to that for one file `[verify]`                              |
| `COMPLIANCE_SWEEP_ENABLED`, `COMPLIANCE_SWEEP_INTERVAL_MS`          | `true`, `3600000`                                                              | The re-review reminder and retention sweeps                                             |
| `COMPLIANCE_FLAGS_ENABLED`                                          | empty                                                                          | Flags on for everyone here, e.g. `firm.compliance` (default off: 404)                   |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`                              | `http://localhost:8081/...`                                                    | Token verification                                                                      |

## Layout

`controller/` (`AmlFileController`, `AmlPartsController`, `TrainingLogController`, `RecordEndpoints`, `RequestProblems`),
`service/` (query, command, transition, the record loader, `AmlFileRules`, `AmlPartsService`, `PlaceholderRiskScoring`,
`ManualScreening`, sealed fields, client references, the access projection, `TrainingLogService`,
`ReviewReminderService`, `RetentionService`), `repository/` (`JdbcRecordRepository` over `aml_file`, sealed content,
the training log, the sweeps' reads and reminders),
`crypto/` (AES-GCM field cipher and keys), `entity/`, `dto/`, `model/` (record kind and state machine, caller, ports,
review policy, problems), `mapper/`, `event/` (outbox events, consumers, relay and sweep timers), `config/`. Migrations in
`src/main/resources/db/migration`.
