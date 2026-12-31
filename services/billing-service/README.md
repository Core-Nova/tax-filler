# billing-service

The firm invoicing module (AX10): a firm's invoices to its client groups with lines from engagements' fees
(practice-service) and from extra work, VAT per line, the firm's 10-digit number series, issue and lock, credit and debit notes
instead of edits, extra work and write-offs, on the record pattern of [libs/records](../../libs/records/README.md);
issuing tells work-service to move the billed filed jobs to `invoiced`. Payments recorded by hand or reported by the
payment provider's signed webhook, the portal's invoices and checkout (a fake provider, or the in-process `sandbox`
provider that behaves like a provider's test mode, OP14, until a real one is chosen),
reminders, an hourly overdue sweep, saved cards and direct-debit mandates with off-session charges and scheduled
collections (AF40, behind flags) and the firm's billing settings, including "pause on overdue" that work-service
follows; the platform's own checkout for taxpayers is a later module. The invoice rules are `[verify]`
until checked against ЗДДС. Contract: [openapi/billing.yaml](../../contracts/openapi/billing.yaml); rules and what is
built: [SKILL.md](SKILL.md).

## Run, build, test

Port **8096**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `billing`, NATS). On a
PostgreSQL volume created before this service existed, create the database and role once with
`pnpm vm vm-service-db.sh billing`. Write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| What                                   | Command                                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Run it with everything else            | `pnpm dev:stack`, or `pnpm dev:stack -- --only billing`                                                  |
| Run from Gradle                        | `./gradlew :services:billing-service:bootRun` (set `BILLING_FLAGS_ENABLED=firm.billing` to switch it on) |
| Build, tests, ktlint, detekt, ArchUnit | `./gradlew :services:billing-service:check` (needs `pnpm infra:up`: PostgreSQL)                          |
| Image (build context: repository root) | `docker build -f services/billing-service/Dockerfile -t taxfiller/billing-service:dev .`                 |

Tests use the local database `billing` (role `billing_svc`), each JVM in a throwaway schema; the NATS consumers, the
outbox relay and the overdue sweep are switched off and driven by the tests; practice-service is replaced by a fake and
the webhook is signed with a made-up key.

## Configuration

| Property / variable                                        | Default                                                                  | Meaning                                                                                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `BILLING_DB_URL`, `BILLING_DB_USER`, `BILLING_DB_PASSWORD` | `jdbc:postgresql://localhost:5432/billing`, `billing_svc`, `dev-service` | Database                                                                                                                                    |
| `NATS_URL`                                                 | `nats://localhost:4222`                                                  | JetStream (outbox relay, consumers)                                                                                                         |
| `BILLING_CONSUMERS_ENABLED`                                | `true`                                                                   | Consumers of the identity member events and practice's access events                                                                        |
| `BILLING_OUTBOX_RELAY_ENABLED`                             | `true`                                                                   | Publishes `billing.firm_invoice.*`, `notify.requested`, `audit.decision.v1`                                                                 |
| `BILLING_PRACTICE_URL`                                     | `http://localhost:8091`                                                  | practice-service, read with the caller's token for engagement fees                                                                          |
| `BILLING_DOCUMENT_URL`                                     | `http://localhost:8085`                                                  | document-service, read with a partner's token for the firm's own statement (AF41c)                                                          |
| `BILLING_VAT_RATES`, `BILLING_DEFAULT_VAT_RATE`            | `20,0`, `20`                                                             | VAT rates a line may carry and the default `[verify]`                                                                                       |
| `BILLING_PAYMENT_TERM_DAYS`                                | `14`                                                                     | Default days from issue to due (a firm's own setting wins)                                                                                  |
| `BILLING_PAYMENT_PROVIDER`                                 | `fake`                                                                   | `fake` or `sandbox` (OP14, test mode in the service); no money moves with either                                                            |
| `BILLING_SANDBOX_ACTION_URL`                               | `https://pay.taxfiller.localhost/action`                                 | Where the sandbox's page for the customer's extra step would live (OP14)                                                                    |
| `BILLING_FAKE_CHECKOUT_URL`                                | `https://pay.taxfiller.localhost/checkout`                               | Where the fake provider's checkout pages live                                                                                               |
| `BILLING_SANDBOX_CHECKOUT_URL`                             | empty (the fake checkout URL)                                            | V31: where the sandbox's checkout pages live; `dev-stack --e2e` points it at the page billing serves itself                                 |
| `BILLING_SANDBOX_PAGES`                                    | `false`                                                                  | V31: serve the sandbox's test checkout page `/v1/sandbox/checkout/{id}` (development and browser tests only)                                |
| `BILLING_PLAN_PAYMENT_PROVIDER`                            | empty                                                                    | V31: the provider plan purchases are paid through (`fake`, `sandbox`); empty: purchases are only recorded                                   |
| `BILLING_PLAN_RETURN_URL`                                  | `http://localhost:8082/account`                                          | V31: where the provider sends the person back after paying for a plan (`?payment=paid` or `?payment=cancelled`)                             |
| `BILLING_FAKE_SETUP_URL`                                   | `https://pay.taxfiller.localhost/setup`                                  | Where the fake provider's pages to save a card or mandate live (AF40)                                                                       |
| `BILLING_PAYMENT_WEBHOOK_SECRET`                           | empty                                                                    | HMAC key of `/v1/webhooks/payments/{provider}`; empty refuses every call                                                                    |
| `BILLING_SWEEP_ENABLED`                                    | `true`                                                                   | The hourly overdue sweep                                                                                                                    |
| `BILLING_REMINDER_MIN_INTERVAL_HOURS`                      | `24`                                                                     | Least hours between two payment reminders of one invoice (AX10)                                                                             |
| `BILLING_REMINDER_MAX_PER_PERIOD`                          | `5`                                                                      | Most reminders of one invoice in the rolling period; over it 429 `reminder_rate_limited`                                                    |
| `BILLING_REMINDER_PERIOD_DAYS`                             | `30`                                                                     | The rolling period in days                                                                                                                  |
| `BILLING_IDENTITY_URL`                                     | `http://localhost:8081`                                                  | identity-service, asked who belongs to a workspace (client slots, AC08)                                                                     |
| `BILLING_FLAGS_ENABLED`                                    | empty                                                                    | Flags on for everyone here, e.g. `firm.billing` (default off: 404)                                                                          |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`                     | `http://localhost:8081/...`                                              | Token verification                                                                                                                          |
| `taxfiller.billing.plans.*` (no variable)                  | no plan; 14 days, Europe/Sofia; text versions `2026-12`                  | V14, V31: plans on offer (checked at start-up) and the withdrawal period and text versions `[verify]` (README, "Paid plans and withdrawal") |

## Layout

`controller/` (`InvoiceController`, `ExtraWorkController`, `PaymentController`, `PortalInvoiceController`,
`PaymentWebhookController`, `SavedMethodController`, `SettingsController`, `RecordEndpoints`, `RequestProblems`), `service/` (query, command,
transition, the record loader, `InvoiceRules`, `InvoiceLines`, `InvoiceIssuing`, `ExtraWorkRules`, `ExtraWorkBilling`,
`InvoiceSettlement`, `PaymentService`, `PortalInvoiceService`, `PaymentWebhookService`, `OverdueSweepService`,
`SavedMethodService`, `SavedMethodCharges`, `SavedMethodNotices`, `AttemptOutcomes`, `SandboxNoticeDelivery`,
`DirectDebitSweepService`,
`BillingSettingsService`, client references, the access projection), `repository/` (`JdbcRecordRepository`, the number
series, `JdbcPaymentRepository`, `JdbcSettingsRepository`, `JdbcPortalRepository`, `JdbcSavedMethodRepository`), `client/` (`HttpEngagementFees`,
`FakePaymentProvider`, `FakeNotices`, `HmacWebhookSignature`, `SandboxPaymentProvider`), `entity/`, `dto/`, `model/` (record kinds and state machines, caller,
ports, payments, `InvoiceMath`, `InvoicePolicy`, problems), `mapper/`, `event/` (outbox events, consumers, relay and
sweep timers), `config/`.
Migrations in `src/main/resources/db/migration` (V4: `payment_method`, `payment_attempt`, `debit_notice_days`; V6:
`requires_action`, `authentication_failed`, `action_url`; V7: `plan_purchase`; V8: its terms version, full performance
and refund status; V9: the read-only policy and index of the staff list of waiting refunds). Paid plans and withdrawal
(V14, V31): `PlanPurchaseController`, `PlanCatalogueController`, `PlanPerformanceController`, `PlanRefundController`
(V37, V40), `PlanPurchaseService`, `PlanRefundService`, `PlanRefundQueryService` (V40),
`ConfiguredPlanCatalogue`, `JdbcPlanPurchaseRepository`, `WithdrawalMath`, `PlanEventRecorder`, `ManualRefundProvider`, `PlanCatalogueLoader`, `PlanPurchaseConfig`.

## Issuing invoices and notes (V50)

A firm issues nothing until a partner has stated its details in `PUT /v1/settings` (`issuer`, `vatRegistered`, and
`noVatReason` for a firm outside VAT). Issuing copies both parties onto the document, asks for the tax event date once
the billed month is over and puts the document in the currency of the issue date. Credit notes in full or in part and
debit notes: `POST /v1/invoices/{id}/credit-notes` and `/debit-notes`. Rules, rounding and refusals in
[SKILL.md](SKILL.md), "What an issued document holds". Settings of the service (`application.yml`, no environment
variables): `taxfiller.billing.fixed-rates` (units of each former currency of `currency-since` for one of the next; the
service does not start without one), `invoices.issue-within-days` (5) and `invoices.tax-event-months-before` (12).

## Invoice issued notice (AF61)

Behind `billing.invoice_notice` (`BILLING_FLAGS_ENABLED=billing.invoice_notice`, with `firm.billing`): issuing a firm
invoice sends `notify.requested` `billing.invoice.issued` (audience `contact`, ids only) to the client group's portal
contacts who hold `pay`. `InvoiceIssuedNotice`; rules in [SKILL.md](SKILL.md). No new setting.

## Paid plans and withdrawal (V14, V31)

Behind `billing.withdrawal` (`BILLING_FLAGS_ENABLED=billing.withdrawal`); rules in [SKILL.md](SKILL.md). Configuration
(`application.yml`, `taxfiller.billing.plans`), all `[verify]` until a lawyer has checked them:

- Since V42 every plan also needs `type` (`term` or `one_return`), `renewal: ends` and, in `texts.bg` and `texts.en`,
  `name`, `includes`, `vat-statement`, `term-statement` and `terms`; and any plan needs `plans.trader` (`name`, `address`,
  `registration-number`, `email`, `phone`, `vat-number` when registered). The service does not start without them. The
  packaged wording of the consents (`src/main/resources/plans/consent-texts.yaml`) must have every version the withdrawal
  settings take. No plan and no price ships; the only one is the fictional `testplan` of `dev-stack --e2e`.
- `catalogue.<key>`: `price` (a quoted decimal above 0, at most 2 places), `currency` (one of `currency-since`; the plan
  is on offer only in the years of that currency), `term-days` (1 to 3660) and `terms-version` (the version of the
  plan's terms the checkout shows). None is set: the owner prices the plans (`application.yml` has a commented example
  without a price). A bad plan stops the service at start-up with the plan key and field in the message;
  `GET /v1/plans` lists the plans on offer (empty while none is set) and a purchase of any other key is 400
  `unknown_plan`. The price is always the catalogue's: the purchase body has no price.
- `withdrawal.period-days` (14), `withdrawal.zone` (Europe/Sofia): the period ends at the end of the 14th day after the
  day the contract was made.
- `withdrawal.request-versions`, `acknowledgement-versions`, `statement-versions` (`2026-12`; the statement `2027-01`): the versions of the texts
  the client shows (the express request to start early, the acknowledgement about the right of withdrawal, the
  withdrawal statement). Add a version here when a text changes; any other version is refused.
- `payment-provider` (`BILLING_PLAN_PAYMENT_PROVIDER`, V31): empty by default, so a purchase is only recorded. Set to
  `sandbox` (local and e2e) a purchase is `due` until the provider's signed notice says it was paid; the app sends the
  person to the provider's page (`POST /v1/plan-purchases/{id}/checkout`), which sends them back to `return-url`. A
  withdrawal of a paid purchase pays the refund back through the same provider at once; an unpaid one refunds 0.00.

What the confirmations on a durable medium need (notification-service, not built): a consumer of
`billing.plan.purchased.v1` and `billing.plan.withdrawn.v1` that looks up the account's address and language at send
time and sends, without delay:

- `plan_purchase_confirmed`: the plan, the day the contract was made, the last day of withdrawal (`withdrawalEndsAt`
  minus one second, Sofia date) and, when `earlyStart`, that the person asked for the service to start at once and
  acknowledged that the right ends once the service is performed in full (with both text versions); a link to the
  account page with the withdrawal function and to the terms (Annex 1 model form).
- `plan_withdrawal_received`: confirmation that the withdrawal statement (its version) was received on `receivedAt`
  (date and time), the statement itself (`consumerName`, `planKey`, `concludedAt`), that any refund is paid within 14 days by the means used (`refundDue`), and a link to the account page.

The first carries dates, versions and links only, the second also the statement's name, plan and address; the
refund amount is not in the event: the account page reads it from `GET /v1/plan-purchases`.

What V31 added, and what is left for later items (all `[verify]`, engineering reading, not legal advice):

- **Full performance** (ЗЗП чл. 57, т. 1 `[verify]`): with the express request and the acknowledgement, the right of
  withdrawal ends once the service is performed in full, read here as the earlier of (a) the plan's term served in
  full from `serviceStartsAt` and (b) a service call marking it performed (`PlanPurchaseService.markPerformed`, stored
  in `performed_at` / `performed_by`). Without both consents full performance does not end the right. After it ended a
  withdrawal is 409 `withdrawal_right_ended`. The service-call route (V37) is
  `POST /v1/internal/accounts/{accountId}/plan-purchases/{id}/performance`, `@ServiceCall(scope = "plan-performance:write")`
  (`Scopes.PLAN_PERFORMANCE_WRITE`, aud billing-service), called by filing-service's client `taxfiller-filing-service`
  (registered with the scope in identity-service; call map `filing-plan-performance`). filing-service does not know
  purchase ids, so it uses the V40 variant: `POST /v1/internal/accounts/{accountId}/plan-purchases/performance`
  `{taxYear, country, preparedAt}` (same scope and gate; call map `filing-prepared-return`), sent once a return of the
  account reaches `prepared` (filing flag `billing.plan_performance`). billing marks every active purchase of that account
  that covers it (`PlanPurchaseService.markCovering`: bought no later than `preparedAt`, term not served out by then) and
  answers `{items: [PlanPerformance]}`; none is the normal answer (200, no items). The plans do not say yet which years or
  countries they cover, so `taxYear` and `country` are checked but decide nothing `[assumption]`. A withdrawn purchase is
  never marked; another account's purchases are never read; sending it again answers the first marks.
- **Paying the refund back**: a refund above 0 goes to the `RefundProvider` port inside the withdrawal's transaction.
  Today's adapter, `ManualRefundProvider`, calls nothing and answers `owed`; the refund is then paid by hand (within
  14 days, by the means used, ЗЗП чл. 54 `[verify]`) and recorded with `PlanRefundService.markPaid` (`paid`,
  `refund_paid_at`, `refund_reference`, `refund_settled_by`). `failed` is for a real provider's refusal (OP14). A row
  from before V8 with a refund and no status reads as `owed`. Staff record it with
  `POST /v1/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment` `{reference}` (V37, staff permission
  `plans.refunds`, ADMIN through the admin client; who recorded it is `act.sub`, else `sub`). Staff find the work with
  two reads (V40, same permission, gate and decision records): `GET /v1/admin/plan-refunds` (every account's refunds
  still `owed` or `failed`, oldest withdrawal first) and `GET /v1/admin/accounts/{accountId}/plan-purchases` (one
  account's purchases, newest first), both `StaffPlanPurchasePage` (ids, plan key, amounts with currency, dates,
  statuses and the reference recorded; nothing else), paged by `cursor` and `limit` (at most 100). Row-level security
  is not loosened: one account's list binds that account as `markPaid` does; the cross-account list runs with no
  account bound and sets `app.refund_queue = 'on'` for its transaction only, which opens one read-only policy
  (`plan_purchase_refund_queue`, V9) on withdrawn purchases with a refund still waiting, nothing else (as the overdue
  and direct-debit sweeps do). The `billing.withdrawal` gate judges the account in the path; the cross-account list names
  none, so it judges the staff member's `sub` (the flags are configured on or off per environment). The admin panel's
  Refunds section (apps/admin) uses all three routes through the BFF. A real provider's
  adapter replaces `ManualRefundProvider` in `PlanPurchaseConfig` and should then run after commit (outbox), not in the
  withdrawal's transaction.

## The sandbox provider (OP14)

`BILLING_PAYMENT_PROVIDER=sandbox` (with `BILLING_PAYMENT_WEBHOOK_SECRET` set: the sandbox signs its own notices with
it) runs a provider's test mode inside the service. No money moves and no card data exists anywhere. The saved method's
test token decides each charge (`SandboxTokens`):

| Token                  | Charge                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `sandbox_succeeds`     | pending; `charge.succeeded` follows through the webhook and the invoice is paid                 |
| `sandbox_declined`     | declined at once (`card_declined`); the invoice stays open, the contacts are told               |
| `sandbox_needs_action` | `requires_action` with the page of the customer's step (3-D Secure); the step's outcome follows |
| `sandbox_fails_later`  | pending; `charge.failed` (`insufficient_funds`) follows through the webhook                     |
| `sandbox_unavailable`  | the provider cannot be reached (503 `provider_unavailable`)                                     |

The sandbox's notices wait in memory (lost on restart) and a timer posts them to `/v1/webhooks/payments/sandbox` every
second (`sandbox-delivery-ms`; off with `sandbox-auto-deliver: false`, as the tests do), so they pass the same size,
signature, time window and once-per-event checks as a real provider's. What the provider's hosted pages and test
dashboard would do are methods of `SandboxPaymentProvider` (`completeSetup`, `failSetup`, `completeCheckout`,
`completeAction`). With `BILLING_SANDBOX_PAGES=true` (V31) billing serves a test checkout page for the sandbox's
checkouts at `/v1/sandbox/checkout/{id}` ("Pay (test)" and "Cancel", no card fields): paying there delivers the notice
at once and sends the person back to the checkout's return address. Setups and extra steps still have no page.
Refunds (`PaymentProvider.refund`, V31) are idempotent per key and refuse more than was paid (`amount_too_high`).

## A real payment provider (owner decision)

No real provider is wired and none was guessed at. A real one is another `PaymentProvider` in `client/`, added at the
seam marked `REAL PROVIDER SEAM` in `config/PaymentConfig.kt` under its own name (that name is also the webhook's
`{provider}`). It must:

- open hosted checkouts and hosted setup pages (PCI SAQ-A: card numbers and IBANs are typed only on the provider's
  pages), and hand back the provider's own references;
- charge a saved method off-session with the attempt's idempotency key and answer a `ChargeResult`: pending, declined
  (with the provider's code mapped to `FailureReasons`) or action required (with the provider's page);
- verify the provider's own webhook signature scheme (its header names, its signed content, its time window) in constant
  time, and read its events into `CheckoutNotice`, `SetupNotice` and `ChargeNotice` with the provider's event id, which
  the service takes once;
- detach a replaced or removed method at the provider;
- never log a body, a token or anything the customer typed.

The owner must decide: the provider (and so its fees, payouts and SEPA support); its test and live API keys and the
webhook secret (as `BILLING_PAYMENT_WEBHOOK_SECRET` or the provider's own scheme, from a Secret); the SEPA direct-debit
texts (mandate wording, pre-notification days `[verify]`, creditor identifier); and whether the sandbox may run in
staging. Follow-ups: the BFF and client screens for the customer's step (`actionUrl`) and the attempt statuses, a
development-only route or page that finishes the sandbox's steps by hand, and the platform billing module's checkout.
