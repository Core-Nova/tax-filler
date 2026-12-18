# billing-service

The firm invoicing module (AX10): a firm's invoices to its client groups with lines from engagements' fees
(practice-service) and from extra work, VAT per line, the firm's 10-digit number series, issue and lock, credit notes
instead of edits, extra work and write-offs, on the record pattern of [libs/records](../../libs/records/README.md);
issuing tells work-service to move the billed filed jobs to `invoiced`. Payments recorded by hand or reported by the
payment provider's signed webhook, the portal's invoices and checkout (a fake provider until a real one is chosen),
reminders, an hourly overdue sweep, saved cards and direct-debit mandates with off-session charges and scheduled
collections (AF40, behind flags) and the firm's billing settings, including "pause on overdue" that work-service
follows; the platform's own checkout for taxpayers is a later module. The invoice rules are `[verify]`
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

Tests use the local database `billing` (role `billing_svc`), each JVM in a throwaway schema; the NATS consumers, the
outbox relay and the overdue sweep are switched off and driven by the tests; practice-service is replaced by a fake and
the webhook is signed with a made-up key.

## Configuration

| Property / variable                                        | Default                                                               | Meaning                                                                        |
| ---------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `BILLING_DB_URL`, `BILLING_DB_USER`, `BILLING_DB_PASSWORD` | `jdbc:postgresql://localhost:5432/billing`, `billing_svc`, `dev-service` | Database                                                                       |
| `NATS_URL`                                                 | `nats://localhost:4222`                                               | JetStream (outbox relay, consumers)                                            |
| `BILLING_CONSUMERS_ENABLED`                                | `true`                                                                | Consumers of the identity member events and practice's access events           |
| `BILLING_OUTBOX_RELAY_ENABLED`                             | `true`                                                                | Publishes `billing.firm_invoice.*`, `notify.requested`, `audit.decision.v1`   |
| `BILLING_PRACTICE_URL`                                     | `http://localhost:8091`                                               | practice-service, read with the caller's token for engagement fees             |
| `BILLING_DOCUMENT_URL`                                     | `http://localhost:8085`                                               | document-service, read with a partner's token for the firm's own statement (AF41c) |
| `BILLING_VAT_RATES`, `BILLING_DEFAULT_VAT_RATE`            | `20,0`, `20`                                                          | VAT rates a line may carry and the default `[verify]`                          |
| `BILLING_PAYMENT_TERM_DAYS`                                | `14`                                                                  | Default days from issue to due (a firm's own setting wins)                     |
| `BILLING_PAYMENT_PROVIDER`                                 | `fake`                                                                | Provider of the portal's checkouts (only `fake`: no money moves)               |
| `BILLING_FAKE_CHECKOUT_URL`                                | `https://pay.taxfiller.localhost/checkout`                            | Where the fake provider's checkout pages live                                  |
| `BILLING_FAKE_SETUP_URL`                                   | `https://pay.taxfiller.localhost/setup`                               | Where the fake provider's pages to save a card or mandate live (AF40)          |
| `BILLING_PAYMENT_WEBHOOK_SECRET`                           | empty                                                                 | HMAC key of `/v1/webhooks/payments/{provider}`; empty refuses every call       |
| `BILLING_SWEEP_ENABLED`                                    | `true`                                                                | The hourly overdue sweep                                                       |
| `BILLING_IDENTITY_URL`                                     | `http://localhost:8081`                                               | identity-service, asked who belongs to a workspace (client slots, AC08)        |
| `BILLING_FLAGS_ENABLED`                                    | empty                                                                 | Flags on for everyone here, e.g. `firm.billing` (default off: 404)             |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`                     | `http://localhost:8081/...`                                           | Token verification                                                             |

## Layout

`controller/` (`InvoiceController`, `ExtraWorkController`, `PaymentController`, `PortalInvoiceController`,
`PaymentWebhookController`, `SavedMethodController`, `SettingsController`, `RecordEndpoints`, `RequestProblems`), `service/` (query, command,
transition, the record loader, `InvoiceRules`, `InvoiceLines`, `InvoiceIssuing`, `ExtraWorkRules`, `ExtraWorkBilling`,
`InvoiceSettlement`, `PaymentService`, `PortalInvoiceService`, `PaymentWebhookService`, `OverdueSweepService`,
`SavedMethodService`, `SavedMethodCharges`, `SavedMethodNotices`, `DirectDebitSweepService`,
`BillingSettingsService`, client references, the access projection), `repository/` (`JdbcRecordRepository`, the number
series, `JdbcPaymentRepository`, `JdbcSettingsRepository`, `JdbcPortalRepository`, `JdbcSavedMethodRepository`), `client/` (`HttpEngagementFees`,
`FakePaymentProvider`, `FakeNotices`, `HmacWebhookSignature`), `entity/`, `dto/`, `model/` (record kinds and state machines, caller,
ports, payments, `InvoiceMath`, `InvoicePolicy`, problems), `mapper/`, `event/` (outbox events, consumers, relay and
sweep timers), `config/`.
Migrations in `src/main/resources/db/migration` (V4: `payment_method`, `payment_attempt`, `debit_notice_days`).
