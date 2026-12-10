# billing-service

The firm invoicing module (AX10): a firm's invoices to its client groups with lines from engagements' fees
(practice-service) and from extra work, VAT per line, the firm's 10-digit number series, issue and lock, credit notes
instead of edits, extra work and write-offs, on the record pattern of [libs/records](../../libs/records/README.md);
issuing tells work-service to move the billed filed jobs to `invoiced`. Payments, the portal checkout and overdue
handling are slice B; the platform's own checkout for taxpayers is a later module. The invoice rules are `[verify]`
until checked against ЗДДС. Contract: [openapi/billing.yaml](../../contracts/openapi/billing.yaml); rules and what is
built: [SKILL.md](SKILL.md).

## Run, build, test

Port **8096**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `billing`, NATS). On a
PostgreSQL volume created before this service existed, create the database and role once with
`pnpm vm vm-service-db.sh billing`. Write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| What                                   | Command                                                                                                    |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Run it with everything else            | `pnpm dev:stack`, or `pnpm dev:stack -- --only billing`                                                    |
| Run from Gradle                        | `./gradlew :services:billing-service:bootRun` (set `BILLING_FLAGS_ENABLED=firm.billing` to switch it on)   |
| Build, tests, ktlint, detekt, ArchUnit | `./gradlew :services:billing-service:check` (needs `pnpm infra:up`: PostgreSQL)                            |
| Image (build context: repository root) | `docker build -f services/billing-service/Dockerfile -t taxfiller/billing-service:dev .`                   |

Tests use the local database `billing` (role `billing_svc`), each JVM in a throwaway schema; the NATS consumers and the
outbox relay are switched off and driven by the tests; practice-service is replaced by a fake.

## Configuration

| Property / variable                                        | Default                                                               | Meaning                                                                        |
| ---------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `BILLING_DB_URL`, `BILLING_DB_USER`, `BILLING_DB_PASSWORD` | `jdbc:postgresql://localhost:5432/billing`, `billing_svc`, `dev-service` | Database                                                                       |
| `NATS_URL`                                                 | `nats://localhost:4222`                                               | JetStream (outbox relay, consumers)                                            |
| `BILLING_CONSUMERS_ENABLED`                                | `true`                                                                | Consumers of the identity member events and practice's access events           |
| `BILLING_OUTBOX_RELAY_ENABLED`                             | `true`                                                                | Publishes `billing.firm_invoice.*` events and `audit.decision.v1`              |
| `BILLING_PRACTICE_URL`                                     | `http://localhost:8091`                                               | practice-service, read with the caller's token for engagement fees             |
| `BILLING_VAT_RATES`, `BILLING_DEFAULT_VAT_RATE`            | `20,0`, `20`                                                          | VAT rates a line may carry and the default `[verify]`                          |
| `BILLING_PAYMENT_TERM_DAYS`                                | `14`                                                                  | Days from issue to due when a draft names no due date                          |
| `BILLING_FLAGS_ENABLED`                                    | empty                                                                 | Flags on for everyone here, e.g. `firm.billing` (default off: 404)             |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`                     | `http://localhost:8081/...`                                           | Token verification                                                             |

## Layout

`controller/` (`InvoiceController`, `ExtraWorkController`, `RecordEndpoints`, `RequestProblems`), `service/` (query,
command, transition, the record loader, `InvoiceRules`, `InvoiceLines`, `InvoiceIssuing`, `ExtraWorkRules`,
`ExtraWorkBilling`, client references, the access projection), `repository/` (`JdbcRecordRepository`, the number
series), `client/` (`HttpEngagementFees`), `entity/`, `dto/`, `model/` (record kinds and state machines, caller, ports,
`InvoiceMath`, `InvoicePolicy`, problems), `mapper/`, `event/` (outbox events, consumers, relay timer), `config/`.
Migrations in `src/main/resources/db/migration`.
