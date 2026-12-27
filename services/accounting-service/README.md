# accounting-service

The bookkeeping data an accounting firm keeps for its client companies (TX09): the accounting profile of each client
entity with its history by date, the VAT sales and purchase ledgers, the VAT months with their checks, approval, close,
filing and reopening, and the return and files each month was closed with. Behind a flag of its own, payroll (TX12): the
people of client employers, their contracts, absences and civil payments, payroll months, payslips and the data of
declarations 1 and 6. Behind another one, the double-entry books (TX24): chart of accounts, journal, posting proposals, bank
matching, fixed assets, trial balance and ledgers, month and year close. Behind a third, company tax (TX13, TX19): the figures of
a company's tax year, the registers it hands to the next one and the working paper of every close. Contract:
[openapi/accounting.yaml](../../contracts/openapi/accounting.yaml); rules: [SKILL.md](SKILL.md).

## Why this service exists

- **It owns data no other service has.** practice-service knows who the clients are, work-service what has to be done,
  document-service holds the papers. None of them holds the books: ledger rows, closed months, dated registrations.
- **It never computes tax.** Rates, columns, formulas, file formats and checks belong to a tax year, so they live in
  tax-engine's rule pack. This service sends a month's rows there, shows the answer and keeps it when the month closes.
- **One owner per fact.** The dated VAT registration here is the one that counts wherever VAT is computed or filed.
  practice-service keeps `vatRegistered` as a simple flag for lists and proposals; when the two differ, the profile here
  is right and the flag is out of date. Nothing copies one into the other.

## Run, build, test

Port **8097**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `accounting`, NATS). On a
PostgreSQL volume created before this service existed, create the database and role once with
`pnpm vm vm-service-db.sh accounting`. Write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| What                                   | Command                                                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Run it with everything else            | `pnpm dev:stack`, or `pnpm dev:stack -- --only accounting`                                                                                                         |
| Run from Gradle                        | `./gradlew :services:accounting-service:bootRun` (set `ACCOUNTING_FLAGS_ENABLED=firm.accounting,firm.payroll,firm.bookkeeping,firm.corporate_tax` to switch it on) |
| Build, tests, ktlint, detekt, ArchUnit | `./gradlew :services:accounting-service:check` (needs PostgreSQL)                                                                                                  |
| Image (build context: repository root) | `docker build -f services/accounting-service/Dockerfile -t taxfiller/accounting-service:dev .`                                                                     |

Tests use the local database `accounting` (role `accounting_svc`), each JVM in a throwaway schema; without that database,
`ACCOUNTING_TEST_DB_URL` and `ACCOUNTING_TEST_DB_USER` name another one whose role may create a schema. tax-engine and
practice-service are fakes there; the adapters are tested over HTTP against a stub.

## Configuration

Every variable is in [config.schema.yaml](config.schema.yaml), checked by `pnpm config:check`.

| Variable                                                                                | Default                                                                        | Meaning                                                                                                                       |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `ACCOUNTING_DB_URL`, `ACCOUNTING_DB_USER`, `ACCOUNTING_DB_PASSWORD`                     | `jdbc:postgresql://localhost:5432/accounting`, `accounting_svc`, `dev-service` | Database                                                                                                                      |
| `NATS_URL`                                                                              | `nats://localhost:4222`                                                        | JetStream (outbox relay, consumers)                                                                                           |
| `ACCOUNTING_CONSUMERS_ENABLED`                                                          | `true`                                                                         | Consumers of identity's member and practice's client events                                                                   |
| `ACCOUNTING_OUTBOX_RELAY_ENABLED`                                                       | `true`                                                                         | Publishes `accounting.*` events and `audit.decision.v1`                                                                       |
| `ACCOUNTING_COUNTRY`                                                                    | `BG`                                                                           | Whose rule pack is asked                                                                                                      |
| `ACCOUNTING_PRACTICE_URL`, `TAX_ENGINE_URL`                                             | `http://localhost:8091`, `http://localhost:8083`                               | The two services it asks, with the caller's token                                                                             |
| `ACCOUNTING_CALL_TIMEOUT`                                                               | `10s`                                                                          | Connect and read timeout of those calls                                                                                       |
| `ACCOUNTING_RETENTION_YEARS`                                                            | `10`                                                                           | Years a former client's books are kept `[verify]`                                                                             |
| `ACCOUNTING_PAYROLL_RETENTION_YEARS`                                                    | `50`                                                                           | Years a former client's payroll and its people are kept `[verify]`                                                            |
| `ACCOUNTING_FIELD_KEYS`, `ACCOUNTING_FIELD_KEY_ACTIVE`                                  | a development key, `k1`                                                        | Keys payroll is sealed with, `kid:base64,...` (runbook 5.2); behind https the service does not start with the development key |
| `ACCOUNTING_RESEAL_ENABLED`, `ACCOUNTING_RESEAL_INTERVAL_MS`, `ACCOUNTING_RESEAL_BATCH` | `true`, `300000`, `200`                                                        | The job that moves sealed values to the active key                                                                            |
| `ACCOUNTING_FLAGS_ENABLED`, `TAXFILLER_ENVIRONMENT`                                     | empty, `local`                                                                 | Flags on for everyone here, e.g. `firm.accounting,firm.payroll,firm.bookkeeping,firm.corporate_tax` (default off: 404)        |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`                                                  | `http://localhost:8081/...`                                                    | Token verification                                                                                                            |

## Layout

The layers of the code guidelines (`controller`, `service`, `repository`, `entity`, `dto`, `model`, `mapper`, `client`,
`event`, `metrics`, `config`, `crypto`), each with a package per subject: `profile`, `vat`, `payroll`, `books` and
`corporate`; `month` holds what a VAT, a payroll and a book month and a tax year share (states, second person, steps). What every record needs (record support, firm transactions, access projection, settings) stays at the top of
its layer. Migrations are in `src/main/resources/db/migration`.

The books are data as far as possible, in `src/main/resources/books/<country>`: `chart.yaml` (the neutral chart a company starts
from), `posting-rules.yaml` (which ledger column means what, and the lines each kind of record is posted with) and `texts.yaml`
(reasons and checklist points in Bulgarian and English). `accounting.books.currency-since` in `application.yml` says from which
year the books are kept in which currency.

Metrics: `accounting.vat.entries{source}`, `accounting.vat.periods{status}`, `accounting.payroll.runs{status}`, `accounting.books.posted{source}`,
`accounting.books.periods{kind,status}`, `accounting.corporate.years{status}`, `accounting.engine.calls{operation,outcome}`.
