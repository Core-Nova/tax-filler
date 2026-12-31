---
name: svc-billing-service
description: Contract and rules for billing-service — a person's paid plan purchases with the early-start request, acknowledgement and online withdrawal (V14), the firm invoicing module (AX10; invoices of a firm to its client groups with lines from engagements' fees and extra work, VAT per line, Bulgarian numbering per firm from the firm's first number, issue and lock, credit notes instead of edits, extra work and write-offs; payments by hand and from the payment provider's signed webhook, the portal's invoices and checkout, reminders, the overdue sweep, the firm's billing settings and pause on overdue; the issued, paid, overdue and credited events that work-service and others read) and the platform billing module still to come (plans, checkout, payment webhooks, accountant subscriptions). Use when changing invoices, numbering, VAT, credit notes, extra work, payment providers or the paid/unpaid gate before filing.
---

# billing-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `billing`), NATS JetStream. Port 8096 (8088 is the admin app's
development server, 8095 insights-service's). Two modules: **firm invoicing** (built, AX10) and **platform billing**
(design, below). Both share the payment provider adapter and the Bulgarian invoice rules.

**Builds alone:** `.\gradlew.bat :services:billing-service:check`; `libs/*` only, never another service; CI picks it up
from `settings.gradle.kts` without a workflow edit.

Contract: [openapi/billing.yaml](../../contracts/openapi/billing.yaml) (firm invoicing; the spec, `ServedContractTest`
compares what springdoc sees with it; every operation is served). Events: `billing.firm_invoice.*`, the command
`notify.requested` and the identity and practice events it consumes in
[asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design: "Firm workspace architecture" tab; statuses and
fields from the demo [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html) (`LIFE.inv`, `EXTRA`).

**Legal status.** The invoice rules are engineering choices marked `[verify]`, not legal requirements, until checked
against ЗДДС (чл. 114 for the invoice's contents and numbering) and the accounting rules: the 10-digit sequential number
per firm with no gaps, one series for invoices and credit notes, credit notes with negative amounts, the VAT rates
(20 and 0, default 20, `taxfiller.billing.invoices.*`), rounding per line, the tax event date defaulting to the issue
date, a firm continuing its series from another system (`firstInvoiceNumber`). V50 follows the legal review of
30 December 2026 (L5-07, L5-18 to L5-20): currency by issue date (ЗДДС чл. 114, ал. 5), parties and the ground for no
VAT (чл. 114, ал. 1; чл. 113, ал. 9), the tax event date and the 5 days (чл. 25; чл. 113, ал. 4), notes (чл. 115). skills/tax-law has no invoice topic yet;
none of these names a legal basis in code.

## Firm invoicing (built, slices A and B)

| Record (`type`, table)                  | Statuses and moves (action key)                                                                                                                                                                                                                                                                                                                                                                                                                        | Write permission |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| invoice (`invoice`, `invoice`)          | draft → issued `issue` (a line needed, else 422 `no_lines`); issued, partial, overdue, paid → credited `credit` (`invoice.credit`, `input.reason`). The system only: issued → partial `pay_part`, issued/partial/overdue → paid `pay` (payments), issued/partial → overdue `overdue` (the sweep); a member gets 403 `permission_missing`. Not draft: locked `invoice_issued`, moves still go; only a draft is deleted (`not_draft`). Credit notes never move; debit notes move like invoices | `invoice.issue`  |
| extra work (`extra_work`, `extra_work`) | open → written_off `writeoff` (optional `input.reason`) → open `reopen`, both `invoice.credit`; open → billed `bill` and back `unbill` by the system only (a member gets 403 `permission_missing`); billed locks with `invoice_issued`; only open work no draft carries is deleted (`not_open`, `on_invoice`)                                                                                                                                          | `invoice.issue`  |

Reads need `invoice.read` (partner, accountant, assistant, read-only); issue, credit, payments and reminders are
partner rights in the catalogue (refusals answer `partner_only`); the settings change with `firm.manage`. Reception has
none here; portal contacts have only `/v1/portal/invoices` (`portal.read`, the checkout `portal.pay`).

| Route                                                     | What                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Permission                       |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `POST /v1/invoices/{id}/payments`                         | A payment by hand (`Idempotency-Key`, `If-Match`): above zero, the invoice's currency, not in the future, at most what is open (422 `overpayment`); answers the invoice (201)                                                                                                                                                                                                                                                                             | `invoice.issue`                  |
| `POST /v1/invoices/{id}/remind`                           | `notify.requested` `billing.invoice.reminder` to the client's portal contacts; a history line `system` note `reminder`; 202; 429 `reminder_rate_limited` (`nextAllowedAt`) when sent too soon or too often                                                                                                                                                                                                                                                | `invoice.issue`                  |
| `GET /v1/invoice-totals?ids=`                             | The total and currency of each named non-draft invoice and what was paid on it so far (`paid`, same currency, `0.00` until a payment is recorded; read from the invoice's `paid`, so insights' reports show a part paid invoice's rest) (at most 200 ids, 400 `too_many`; drafts, unknown ids and restricted clients' invoices left out): the one way other services read amounts, since events carry none (insights-service's aging and revenue reports) | `invoice.read`                   |
| `GET /v1/payments`                                        | Payments newest first (`client`, `invoice`, page); restricted clients left out                                                                                                                                                                                                                                                                                                                                                                            | `invoice.read`                   |
| `GET /v1/portal/invoices`, `GET /v1/portal/invoices/{id}` | A contact's non-draft invoices of the client groups and entities their access covers, no actions                                                                                                                                                                                                                                                                                                                                                          | `portal.read` (list: in service) |
| `POST /v1/portal/invoices/{id}/checkout`                  | The provider's page for what is open (an open checkout of the same amount within 30 minutes is reused)                                                                                                                                                                                                                                                                                                                                                    | `portal.pay`                     |
| `POST /v1/webhooks/payments/{provider}`                   | The provider's signed notice; no token                                                                                                                                                                                                                                                                                                                                                                                                                    | none (signature)                 |
| `GET` / `PUT /v1/settings`                                | `paymentTermDays`, `pauseOnOverdue`, `overdueDays`, `firstInvoiceNumber` (`seriesStarted` read only), `debitNoticeDays` (AF40)                                                                                                                                                                                                                                                                                                                            | `invoice.read` / `firm.manage`   |

## What an issued document holds (V50)

Everything here sits behind the module's own flag `firm.billing`; the refusals are part of issuing and not switchable.
Order of the checks: a line, the firm's details, the client's details, the tax event date, VAT; the number is taken last.

- **Currency.** The one of the issue date's year (`CurrencyCalendar`), never of the billed period. A draft is in the
  currency of the day it was opened and keeps it through its edits (its unit prices are in it); issuing converts it at
  the fixed rate (`taxfiller.billing.fixed-rates`, units of the former currency; `FixedRates`, checked at start-up,
  only forwards) and keeps the old figures in `original` (document: currency, rate, sums; each line: price, net, VAT,
  total). Rounding (`InvoiceConversion`): net half up to cents, VAT = rate of that net, sums = sums of lines; the unit
  price has as few decimals (2 to 10) as still give the net. A fee or extra work in the former currency is converted
  when a line takes it; one in a later currency than the draft's is 400 `wrong_currency`.
- **Parties** (`InvoiceParties`). The firm's own details are kept here: `issuer` {name, address, identificationNumber,
  vatNumber}, `vatRegistered`, `noVatReason` in `PUT /v1/settings` (`firm.manage`; V14 columns of `billing_settings`).
  The client's are stated on the draft (`recipient`) or in the issue (`input.recipient`); billing projects only ids and
  access of clients, so there is no other source. Both are copied onto the document; later changes never touch it. 422
  `issuer_details_missing` / `recipient_details_missing` with `missing`. A private person (`individual`) needs no number.
- **VAT.** `vatRegistered` false: lines default to 0 and any other rate is 400 `vat_not_registered` on a draft, 422 on
  issue. A line at 0 needs `noVatReason` by the issue (422 `no_vat_reason_required`, `lines`); the setting `noVatReason`
  fills it only for a firm that is not registered.
- **Tax event date** (`TaxEventDates`). `input.taxEventDate`, else the draft's, else the issue date while the billed
  month still runs; after it 422 `tax_event_date_required`. Not in the future, not over 12 months before the billed
  period (`tax-event-months-before`, a typing check, not law). Issued more than `issue-within-days` (5) after it: the
  warning `issued_late` in `data.warnings` (not shown in the portal).
- **Credit notes** (`InvoiceNoteService`, `CreditPlanner`, `InvoiceNotes`): `POST /v1/invoices/{id}/credit-notes`
  (`invoice.credit`, `Idempotency-Key`, `If-Match`) with `amount` (with VAT, one VAT rate), `lines` (net per line) or
  neither (the rest); several per document, also when paid, and to a debit note. In the document's own currency; the
  note itself in today's. The invoice keeps `credited`, `creditedLines`, `creditNoteIds`; its row is locked, so notes at
  once never exceed the rest (422 `credit_too_high`, `creditable`). Nothing left: the move `credit` with its event, as
  from `/transitions` (which credits the rest). In part: no event of its own; the invoice becomes `paid` when its
  payments cover the rest (with the paid event, so a pause ends), else keeps its status; extra work of a line credited to
  its end by `lines` is open again. Open = total - credited - paid everywhere: payments, checkout, charges, debits,
  statement matching, reminders, sweep. Refundable = paid above total - credited.
- **Debit notes**: `POST /v1/invoices/{id}/debit-notes` (`invoice.issue`), hand-written lines above zero in the invoice's
  currency. A document of its own (`kind` `debit_note`, `debitOf`): due, paid, reminded of, overdue, credited; publishes
  `issued`. The invoice's status and balance do not change (`debitNoteIds` names it).
- A note carries `noteReason` and `invoiceRef` (the invoice's id, number and date; for a credit note to a debit note
  also the invoice). Its tax event date is the day of the change: today unless stated, not before the invoice's.
- `GET /v1/invoice-totals` answers `total` net of the credit notes, and `credited`; insights needs no change.
- Documents issued before V50 are not altered: a note to one needs `recipient` in the request.
- Not built: the finished document (PDF), the BFF and client screens. A payment is still recorded
  in the invoice's currency, so an unpaid invoice in leva takes payments in leva only.
- Tests: `InvoiceIssueRulesTest`, `InvoiceNoteTest`, `ChangeoverTest` (moved clock), `InvoiceConversionTest`,
  `CreditPlannerTest`.

## Saved methods and direct debit (AF40, flags `billing.saved_methods`, `billing.direct_debit`)

A portal contact saves a card or a SEPA direct-debit mandate for a client group on the provider's hosted page (PCI
SAQ-A: card numbers and IBANs never reach the platform). Table `payment_method` (V4) keeps only the provider's token,
the mandate reference and display hints (brand, last four digits, expiry); one active method per kind and client group
(a newer one replaces the older, whose token is detached at the provider). `payment_attempt` keeps every charge and
collection with its idempotency key, the provider's reference, the collection day and a failure reason.

| Route                                    | What                                                                                                                     | Permission                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| `GET /v1/portal/payment-methods`         | Active methods of the contact's client groups and the kinds on offer; both flags off is 404                              | `portal.read` (in service)   |
| `POST /v1/portal/payment-methods`        | `{clientId, kind}`: a pending method and the provider's setup page; the kind's flag off is 404                           | `portal.pay` (in service)    |
| `DELETE /v1/portal/payment-methods/{id}` | Removes it; its scheduled collections are cancelled (`method_removed`); 204                                              | `portal.pay` (in service)    |
| `POST /v1/portal/invoices/{id}/charges`  | `{paymentMethodId}` + `Idempotency-Key`: an off-session charge of what is open with the group's active card; 202 pending | `portal.pay` on the invoice  |
| `GET /v1/portal/invoices/{id}/attempts`  | The invoice's attempts, newest first (at most 20)                                                                        | `portal.read` on the invoice |

- **Charges.** The same key answers the same attempt (another invoice or method under it is 409 `idempotency_key_reused`);
  one open attempt (scheduled or pending) per invoice (409 `payment_in_progress`); only an active card of the invoice's
  client group (422 `method_not_usable`); the invoice must take payments and have something open (409). The provider is
  called outside the transaction with the attempt id as its idempotency key; unreachable → the attempt fails
  `provider_unavailable` and the call answers 503.
- **Notices** (the same signed webhook, its order above): `method.setup_succeeded` activates the method with its hints (a
  mandate needs its reference, else 400), `method.setup_failed` removes it; `charge.succeeded` records the payment
  (`provider`, `card` or `direct_debit`, reference = the provider's charge) and settles the invoice; `charge.failed`
  marks the attempt failed with its reason (`card_declined`, `insufficient_funds`, `expired_method`, `mandate_revoked`
  — which also retires the mandate —, `provider_unavailable`, `other`), writes a `system` history note
  `payment_failed:<reason>` and asks `notify.requested` `billing.invoice.payment_failed` for the portal contacts
  (`authentication_failed` too since OP14). The
  invoice's status never moves on a failure: it stays open (issued, partial or overdue). Charge outcomes are recorded
  while `firm.billing` is on even if `billing.saved_methods` was switched off meanwhile.
- **Direct-debit sweep** (`DirectDebitSweepService`, hourly with the overdue sweep, `taxfiller.billing.direct-debit.*`):
  through the select-only policy on `app.debit_sweep` it finds firms with an active mandate or a scheduled collection,
  then per firm with `firm.billing` and `billing.direct_debit` on: schedules each payable invoice of a group with a
  mandate (no open attempt, no earlier collection) for `max(dueDate, today + debitNoticeDays)`, history note
  `debit_scheduled` and `notify.requested` `billing.invoice.debit_notice` (the pre-notification; no amount in the
  notice, the portal shows it); on the day it collects `min(open, notified amount)` with the attempt id as idempotency
  key, or cancels the attempt when the mandate is gone (`method_removed`) or nothing is open. An unreachable provider
  leaves it scheduled for the next run. Two replicas may sweep at once: an attempt moves only from the status its mover
  expects (`AttemptStore.move(…, from)`), so one of them takes it and the provider is asked once. A failed collection is not retried by itself; a cancelled one may be scheduled
  again.
- **Settings.** `debitNoticeDays` (1–30, default 14 `[verify]` against the SEPA rulebook and the firm's mandate text).
- The fake provider (`fake_setup_<id>`, `fake_charge_<attempt>` references, pages under
  `taxfiller.billing.payments.fake-setup-url`) moves no money; tests send its notices signed with a made-up key.

## Provider outcomes and the sandbox provider (OP14, behind `billing.saved_methods` / `billing.direct_debit`)

- **Port.** `PaymentProvider.charge` creates and confirms a charge and answers a `ChargeResult`: `pending` (the
  webhook decides), `declined` (with the provider's code) or `action_required` (with the provider's page). One route
  does both steps: `POST /v1/portal/invoices/{id}/charges` creates the attempt under the `Idempotency-Key`, then calls
  the provider outside the transaction with that key `[A-OP14-1]`.
- **Outcomes** (`AttemptOutcomes`, shared with the `charge.failed` notice): declined fails the attempt at once with the
  code, the invoice keeps its status, a `payment_failed:<reason>` history line and `billing.invoice.payment_failed` to
  the contacts (ids only); action required makes the attempt `requires_action` with `actionUrl` (kept only in that
  status; the attempt stays open, so a second charge is 409 `payment_in_progress`), and the webhook's
  `charge.succeeded` / `charge.failed` (`authentication_failed`) ends it. A direct-debit collection has nobody to finish a
  step: action required fails it with `authentication_failed`.
- **Sandbox** (`SandboxPaymentProvider`, `provider: sandbox`, needs the webhook secret): a provider's test mode in
  the service. Test tokens `sandbox_succeeds`, `sandbox_declined`, `sandbox_needs_action`, `sandbox_fails_later`,
  `sandbox_unavailable` (`SandboxTokens`) decide every charge; charges are idempotent on the key; its notices (the fake
  provider's shapes, `sandbox_evt_<uuid>` event ids) wait in memory and `SandboxNoticeDelivery` posts them, signed at
  delivery, through `PaymentWebhookService.receive` (timer `SandboxNoticeScheduler`, every
  `sandbox-delivery-ms`); a refused one is retried up to 5 times. Only the configured provider is known, so with the
  sandbox the `fake` webhook is 404 and the other way round.
- **Real provider**: not written; the seam and what the owner decides are in the README ("A real payment provider").
- **Refunds** (V31, `PaymentProvider.refund`, idempotent per key): the fake provider always succeeds
  (`fake_refund_<key>`); the sandbox refuses a payment it did not take (`unknown_payment`) and a running total above
  the payment (`amount_too_high`), else succeeds (`sandbox_refund_<key>`).
- **Sandbox checkout page** (V31, `SandboxCheckoutController`, only with `payments.sandbox-pages=true`, development and
  browser tests): `GET /v1/sandbox/checkout/{id}` is the test page of a sandbox checkout (`sandbox-checkout-url` points
  there), `POST …/pay` completes it, delivers its signed notice at once and answers 303 to the checkout's return address
  with `payment=paid`; `POST …/cancel` records nothing (`payment=cancelled`). No token, no card fields; not routed by the
  gateway; outside the `firm.billing` gate (the webhook checks each checkout's own flag).
- **Two providers at once**: `payments.provider` (firm checkouts) and `plans.payment-provider` (plan purchases) may name
  different adapters; both are registered (`PaymentConfig.paymentProviders`), so firm e2e stays on `fake` while plans
  use `sandbox`.
- Not built: the BFF and client handling of `requires_action`.

## Refunds of firm invoice payments (AX10, `PaymentRefundService`)

`POST /v1/invoices/{id}/refunds` (`invoice.credit` on the invoice, `Idempotency-Key`, `{paymentId, amount: Money,
reason?}`) pays part or all of a provider payment back through the provider that took it; `GET` lists the invoice's
refunds. The refundable amount is what was paid beyond what is owed (total less credit notes; everything once credited) and never more than
the payment less its earlier refunds; failed refunds do not count. Refusals: 422 `not_provider_payment` (a payment
recorded by hand: refund it outside the app), 422 `refund_too_high` (extension `refundable`), 400 `not_positive`,
`invalid` (more than 2 decimals), `wrong_currency`, `paymentId not_found`; the same key with another body is 409. The
refund row (`payment_refund`, V11, forced RLS) is written `pending` first, the provider is called outside that
transaction (unavailable: `failed` `provider_unavailable` and 503), then `succeeded` or `failed` with the provider's code
(`other` when it is not a plain code) and a `system` history line `refund` / `refund_failed:<code>`. Ids, amounts and
codes only; nothing about the payer. Tests: `PaymentRefundTest`.

## Invoice issued notice (AF61, flag `billing.invoice_notice`)

When a draft invoice moves to `issued`, `InvoiceIssuedNotice` (called from `InvoiceRules.saved`, in the issue's
transaction) records `notify.requested` with the key `billing.invoice.issued`, audience `contact`, for the client
group's portal contacts whose `portal_access` rights hold `pay` and cover the invoice's entity
(`PortalDirectory.contacts(..., right = "pay")`; the projection of practice's `portal.access_changed`, no call to
another service). Refs: `invoiceId`, `clientId` only: no name, number or amount. Flag key: the firm; off, nothing is
sent and the issue is unchanged. No contact with `pay`: nothing is sent. Once per invoice: `issue` is refused a second
time (`transition_not_allowed`), and a credit note is inserted, not issued by that move, so it sends nothing.
Catalogue entry: notification-service (`billing.invoice.issued`).

## Statement matching (AF41c, flag `billing.statement_matching`)

The firm's own bank statement (imported by document-service, AF41) is matched against its open invoices; a partner
confirms or rejects each proposal. Needs `firm.billing`; off, the routes below are 404 (`StatementMatchingFlagGate`) and
the event is not taken. Code: `StatementMatchController` -> `StatementImportService` / `StatementMatchService` ->
`JdbcStatementMatchRepository`, `JdbcPayableInvoiceReader`; `StatementMatcher` (pure); `HttpBankStatements`,
`HttpClientNames`; `StatementEventsListener`. Tables (V5, forced RLS): `statement_matching_settings`, `consumed_event`
(the inbox), `statement_import`, `statement_match`.

- **Whose statement.** A firm files its own statements under a client group of its own in document-service;
  `PUT /v1/statement-matching/settings` `{ownClientId}` (`firm.manage`) names it. `document.statement_imported` of another
  client group is a client's statement and is left alone; with none named nothing is taken `[A-AF41c-1]`.
- **Event in, lines over HTTP.** Durable `billing-document-statement-imported` (stream DOCUMENT): once per firm and event
  id (`consumed_event`) and once per file (`statement_import` key), only ids, format and counts (the event carries no
  line, by the events' rule). The lines are read when a partner asks
  (`POST /v1/statement-imports/{documentId}/proposals`, `invoice.issue`) from document-service's
  `GET /v1/files/{id}/statement` with the partner's token (call map `billing-bank-statement`; 404 when document-service
  refuses, 503 `document_unavailable` when it is down), and the candidates' client group and entity names from
  practice-service the same way (`billing-client-names`; a name not given is left out). Chosen over a service token,
  which would let billing-service read every firm's statements, and over carrying lines in the event (amounts,
  references and names are personal or financial data) `[A-AF41c-2]`.
- **Matcher** (`StatementMatcher`, `[A-AF41c-3]`): a credit line (above zero) and an issued, part paid or overdue invoice
  (never a credit note) the partner may see; the amount equals what is still open, compared as decimals in the same
  currency (no conversion); plus evidence in the reference or counterparty name: the invoice number as a run of digits
  (equal, or equal without leading zeros with at least 3 digits left), else the client group's or entity's name as
  whole words (case and punctuation ignored, at least 3 characters). A number beats a name; several invoices with the
  same evidence give `ambiguous` (candidates listed, none picked, at most 20). No evidence, another amount or currency,
  a debit line: no proposal. At most 5000 open invoices and 200 name reads per statement.
- **Stored**: per proposal the line's place (statement, entry), amount, currency, booking date, basis, invoice or
  candidates and their client groups; never a reference, a name or an account. Proposals are made once per statement
  (the import becomes `proposed`; a second call answers the stored ones without reading again).
- **Confirm** (`POST /v1/statement-matches/{id}/confirm`, `invoice.issue`): through `PaymentService.record` (the path of
  `POST /v1/invoices/{id}/payments`: payable, currency, not in the future, 422 `overpayment`; history, settlement,
  `billing.firm_invoice.paid.v1`), as `bank_transfer` on the booking date with the idempotency key
  `nameUUID("statement-match:<id>")`, in the transaction that marks the match `confirmed`. An ambiguous match needs
  `invoiceId` among its candidates (400 `required` / `not_candidate`). Confirming again answers it unchanged; a
  rejected one is 409. **Reject** (`.../reject`): `proposed` or `ambiguous` -> `rejected`; a confirmed one is 409.
- **Reads**: `GET /v1/statement-imports?status=` (newest 100), `GET /v1/statement-matches?document=&status=`
  (`invoice.read`); a match whose candidates belong to a restricted client the caller is not assigned to is left out
  (404 on confirm and reject).
- Not built: the BFF and client screens, matching several lines to one invoice or one line to several, debit lines
  (refunds), re-proposing after new invoices.
- Tests: `StatementMatcherTest` (exact, reference, name, number over name, ambiguous, other currency, no evidence),
  `StatementMatchTest` (the event once, other client groups, proposals once, confirm once through the payment path,
  ambiguous choice, reject, an invoice paid meanwhile, permissions, other firms, restricted clients, RLS),
  `StatementMatchFlagOffTest`. Fakes: `FakeStatements`, `FakeClientNames`; made-up names, references and random ids.

## Client slots (AC08, flag `accountant.slots`)

An accountant workspace (a solo accountant's own workspace or a firm's; the id is the workspace id of identity-service)
works on a limited number of clients per season. Tables `slot_entitlement(workspace_id, season, count)` (what staff set)
and `slot_use(case_id, workspace_id, season, taxpayer_id, taken_at, prepared_at, freed_at)` (V3), both with forced
row-level security on the workspace (the setting `app.firm_id` bound to the workspace id). Code: `SlotController` ->
`SlotService` / `SlotCounter` -> `JdbcSlotRepository`; `CaseEventsListener`; `IdentityWorkspaceMembership`;
`WorkspaceResourceLoader`. Tests: `SlotTest`, `SlotCounterTest`.

- **Season** is the tax year of the case (`taxYear` of the event), whatever the country: a client's Bulgarian and German
  returns of one year share one slot (the slot is the right to work on the client that season; the permissions contract
  carries `used`, `limit` and `held` per season only). Entitlements are therefore per workspace and tax year, not per country.
- **Use**: one row per case. A client holds a slot while at least one of their cases in the season has no `freed_at`
  (`used` = distinct taxpayers), so a second case, a correction or another country takes none and deleting one of two
  cases keeps the slot. `case.created` takes it, `case.prepared` keeps it for good, `case.deleted` before preparation
  frees it. The three handlers write the same row (insert or conflict), so redeliveries and any arrival order give the
  same count; a preparation read after the deletion takes the freed slot back. Cases without `workspaceId` and `taxpayerId` (personal ones) are skipped.
- **Events**: durables `billing-filing-case-created|prepared|deleted` on stream FILING. `workspaceId` and `taxpayerId`
  are new optional fields of the case events and `case.deleted` is a new event (contracts/asyncapi/events.yaml): filing
  does not publish them yet (nothing writes `tax_case.workspace_id` before AC06), so today nothing arrives.
- **Routes**: `GET /v1/workspaces/{id}/slots?season=&taxpayerId=` (tables), `GET /v1/workspaces/{id}/slots/{season}/facts`
  (the cached counter, 30 s, dropped on every change here; for the decision `slotAvailable`), both `slots.read`;
  `PUT /v1/workspaces/{id}/slots/{season}` `{count}` is `slots.manage` (ADMIN, decision record in the outbox). A missing
  entitlement row means 0 slots. Own flag: `accountant.slots` off answers 404 on `/v1/workspaces/**`; the events are
  recorded either way.
- **Who may read**: the person in person in their own workspace (`ws` without `ws_roles`, accountant tier) or staff.
  The `ws` claim is kept only when identity-service confirms membership (`Subjects.ofVerified` in the service's
  `SubjectResolver`; `IdentityWorkspaceMembership` calls `GET /v1/workspaces/{id}` with the caller's own token and
  remembers a yes for 60 s; anything but 200 is "not a member").
- **Custodian on the facts route** (AC06 follow-up): filing-service forwards the custodian token (AC05: an actor, no grant,
  `ws` without `ws_roles`) when a custodian opens a managed taxpayer's case. `SlotFactsAccess` (`@DecidedInService`,
  `PermissionGuard`, every decision recorded, a lost custodian record is 503 `audit_unavailable`) decides `slots.read`
  on the taxpayer's slot in the workspace (`owner` = `taxpayerId`, `workspace` = the path id), so the catalogue's
  custodian bundle applies (accountant tier). Its `ws` is taken as identity signed it: the exchange issues it only to an
  owner of that workspace for a taxpayer in its custody, for 5 minutes, and identity's `GET /v1/workspaces/{id}` answers
  no exchanged token. Another workspace in the token: 403 `workspace_mismatch`; no `taxpayerId`, or another taxpayer:
  404; `GET .../slots` and `PUT` stay closed to it. Chosen over a filing service token: no machine client of
  filing-service is registered in identity, a service set with `slots.read` would read every workspace's slots, and
  in-request reads here forward the caller's token (as the membership check does). Tests: `SlotTest`, `SlotFactsAccessTest`.

## Rules

- **Reminders are limited (AX10).** One invoice is reminded of at most once in `taxfiller.billing.reminders.min-interval-hours`
  (24) and at most `max-per-period` (5) times in any rolling `period-days` (30), else 429 `reminder_rate_limited` with
  `nextAllowedAt` (an instant), `retryAfterSeconds` and `reason` (`interval` or `cap`); nothing is sent or recorded.
  Each reminder that passes is a row in `invoice_reminder` (V10: invoice and time, `source` `manual` or `automatic`; no
  person or text). `PaymentService.remind` takes the invoice row `for update` in the firm transaction, so the check and
  the record are one step and two requests at once send one reminder. Only a payable invoice can be reminded of (anything
  else stays 409 `transition_not_allowed`, checked before the limit). No sweep sends repeated reminders: the overdue
  sweep sends one `billing.invoice.overdue` notice when an invoice becomes overdue and is not counted; a sweep that
  reminded again would call `ReminderLimiter.admit` with source `automatic` and share the record.
- **Record pattern** (libs/records), as in compliance-service: envelope, `status{key,tone}`, `actions`, `ETag` /
  `If-Match` (428 missing, 409 `record_changed`), JSON Merge Patch (server fields ignored), `Idempotency-Key` on
  creates, history lines with field names only (a credit's or write-off's reason is the note).
- **Lines.** A line names an engagement (`engagementId`: without `unitPrice` the fee and `serviceKey` come from
  practice-service's `GET /v1/engagements/{id}` with the caller's token, `EngagementFees` / `HttpEngagementFees`; not
  readable 400 `not_found`, unreachable 503 `practice_unavailable`), extra work of the same group that is open and on no
  other draft (`extraWorkId`, matched by JSONB containment; description and amount filled when missing), or is written
  by hand (`description`, `unitPrice`). `jobId` names the filed job it bills. Quantity defaults to 1, `vatRate` to the
  configured default; `net`, `vat`, `total` per line and the invoice's totals are computed (`InvoiceMath`, half up to
  cents per line `[verify]`).
- **Money.** Decimal strings; the currency follows the issue date's year (`CurrencyCalendar` from
  `taxfiller.billing.currency-since`, written from the country's packs, CY06: BGN up to 2025, EUR from 2026 for BG; see "What an issued document holds"). Extra work's amount is in the
  currency of its work date's year.
- **Numbering.** `invoice_number_series` per firm: issuing (and each credit note) takes the next number by an upsert
  with the row locked in the transaction of the issue, so concurrent issues queue and a rolled-back issue gives its
  number back; a unique index refuses a second use. Drafts have no number, so deleting one leaves no gap.
- **Issue** sets `number`, `issueDate` (today, Europe/Sofia), `taxEventDate` (V50), both parties and `dueDate` (+ `payment-term-days`, 14)
  unless set, `issuedBy`; the extra work it carries becomes billed (`invoiceId`); `billing.firm_invoice.issued.v1` with
  `jobIds` and (AX12, insights-service's aging report) `dueDate`; no amounts. **Credit** (the rest, V50) sets `creditedBy` and `creditReason`, issues the credit note (`kind` `credit_note`, `creditOf`,
  the lines and totals negated, numbered and dated), puts its extra work back to open and publishes
  `billing.firm_invoice.credited.v1` with `creditNoteId`. A new invoice is then made by hand.
- **Tenancy.** The firm is the token's `ws` (only with `ws_roles`: a `ws` alone is a solo workspace and behaves like no `ws` on the firm routes and for flag targeting, `FirmClaims`, `SoloWorkspaceTest`; the AC08 client slots are per workspace, solo ones included, by design). Every transaction starts with `FirmScope.bind` (`FirmTransactions`);
  every table except `outbox_event` has forced RLS on `firm_id`. The `/{id}` loader reads in the caller's firm and the
  resource carries the client, so another firm's or a restricted client's record is 404; lists leave them out.
- **Numbering from the settings.** The series starts at the firm's `firstInvoiceNumber` (1 by default), read in the
  upsert of the first issue; a transaction-scoped advisory lock per firm keeps a change of that number and the first
  issue apart, and once a number was given the setting is fixed (422 `series_started`). The due date of an issue uses
  the firm's `paymentTermDays` (the configured 14 until the firm saves its own).
- **Payments** (`payment`, decimal, the invoice's currency) are recorded by a member or reported by the provider; each
  grows the invoice's `paid` (`InvoiceSettlement`): below the total an issued invoice becomes `partial` (an overdue one
  stays `overdue`), at the total it becomes `paid` with `paidOn` and `billing.firm_invoice.paid.v1`. History lines name
  the field `paid`, never an amount. Every payment that leaves something open (the first part payment, each further one,
  also on an overdue invoice) publishes `billing.firm_invoice.partly_paid.v1` (AX12, ids only, like its siblings; the
  payment that reaches the total sends only `paid`). Payments are never taken back and a failed charge records none,
  so there is no reversing event. A webhook payment for an invoice that no longer takes payments (paid, credited) is
  kept and changes nothing else, for the firm to refund.
- **Payment provider** (`PaymentProvider`, `PaymentProviders`): opens hosted checkouts (no card data ever reaches the
  service), checks its webhook signature and reads its notices. Only `FakePaymentProvider` (`fake`, no money moves,
  pages under `taxfiller.billing.payments.fake-checkout-url`) exists until a real provider is chosen. Checkouts
  (`checkout_session`) remember the provider's reference.
- **Webhook order** (nothing of the body is read before the signature passes): size (413 above 64 KiB) → provider
  (404) → hex HMAC-SHA256 under `BILLING_PAYMENT_WEBHOOK_SECRET` over `X-Timestamp`, `.` and the raw body, time within
  5 minutes (401 `invalid_signature`; an empty secret refuses everything) → the notice read by the adapter (400) → the
  checkout it names, read with no firm bound through the select-only RLS policy on `app.checkout_id` (404) →
  `firm.billing` for that firm (404) → in the firm's transaction: the provider event id once (`provider_event`),
  `payment.succeeded` records the payment (`provider`, `card`, `system`) and settles the invoice; other types are taken
  and ignored. Public path `/v1/webhooks/payments/*`, outside the flag gate.
- **Portal.** A contact's list is decided per client group in the service (`@DecidedInService("portal.read")`; a member
  is 403); one invoice and the checkout are decided before the handler on the invoice's client group. Drafts and
  entities the access does not name are 404. Envelopes carry no actions and link to `/v1/portal/invoices/{id}`.
- **Overdue sweep** (`OverdueSweepService`, hourly, `taxfiller.billing.sweep.*`): with no firm bound it reads through
  the select-only policy on `app.overdue_sweep` the unpaid issued or partial invoices (debit notes too, never credit notes) whose due date
  plus the firm's `overdueDays` lies before today (Europe/Sofia), then in each firm's transaction moves each to `overdue`
  once (`system`), publishes `billing.firm_invoice.overdue.v1` with `days` and `pauseWork` (the firm's `pauseOnOverdue`)
  and asks `notify.requested` `billing.invoice.overdue` for the client's portal contacts (those whose access covers the
  invoice's entity) and `billing.invoice.overdue_lead` for the member who issued it unless deactivated. billing keeps no
  copy of the client's lead, so the issuer stands in.
- **Pause on overdue.** work-service keeps the holds (`billing_hold`) from the overdue event with `pauseWork`, marks jobs
  created meanwhile `billingHold` and clears the mark when `paid` or `credited` releases the client's last hold.
- **Access projection.** `practice.client.access_changed.v1` → `client_access`, `practice.portal.access_changed.v1` →
  `portal_access` (the portal's invoices, reminder and overdue recipients), `identity.member.joined.v1` /
  `.deactivated.v1` → `member_status` (`member_inactive` at once).
- **Events** through the outbox (relay every 2 s, stream `BILLING`, `billing.>`): ids and codes only, never a line
  text, a name or an amount (the design's rule; consumers read amounts over HTTP, e.g. insights-service's money
  reports through `GET /v1/invoice-totals`, total and paid so far). The issued event also names `dueDate`; `partly_paid` (AX12) is sent for each part payment. work-service consumes
  `issued` (filed jobs to `invoiced`) and `overdue`, `paid`, `credited` (the pause). `notify.requested` (stream `NOTIFY`)
  and access decision records (`audit.decision.v1`) use the same outbox. Search feed (AX12): `InvoiceSearch` publishes
  `search.doc.upserted.v1` (`invoice`, label = the issued number, state = status) when an invoice is issued, credited
  (the credit note too), paid, partly paid or overdue; a draft has no number and is never announced (nor removed, as
  only drafts are deleted). Nothing but number and state leaves; test `SearchFeedTest`.
- **Flag** `firm.billing` (default off, targeting key = firm id): off, every `/v1` route is 404 (`BillingFlagGate`,
  before the access check; the webhook checks the checkout's firm itself). `BILLING_FLAGS_ENABLED=firm.billing` turns it
  on until the service reads admin-service's snapshot.

## Paid plans and the right of withdrawal (V14, flag `billing.withdrawal`)

The first part of platform billing: a person's paid plan purchase with the consumer's withdrawal rights (ЗЗП чл. 50,
52а, 55, 57 `[verify]`; terms of service 7.3, 7.4 and Annex 1; legal review TOS1). Built before the first paid plan; no
money is taken unless `plans.payment-provider` names a provider (V31, "Paying for a plan" below). Code: `PlanPurchaseController`, `PlanCatalogueController`,
`PlanPerformanceController`, `PlanRefundController` (V37, V40) -> `PlanPurchaseService` (+ `PlanPurchaseRules`), `PlanRefundService`, `PlanRefundQueryService` (V40) -> `JdbcPlanPurchaseRepository`; `WithdrawalMath`
(pure); `PlanCatalogue` (`ConfiguredPlanCatalogue`, checked at start-up by `PlanCatalogueLoader`); `RefundProvider`
(`ManualRefundProvider`); `OutboxPlanEventRecorder`; `PlanPurchaseConfig` (terms, catalogue, beans,
`PlanWithdrawalFlagGate`). Table `plan_purchase` (V7, V8; V9 the read-only policy `plan_purchase_refund_queue`).

- **Whose.** The account: the token `sub` is the holder (authorised on it, `account.manage` on `self`, in person, so a
  delegate's token is 403); `purchased_by` / `withdrawn_by` keep `act.sub`, else `sub`, for the audit trail. Forced RLS on
  `holder_id` through `app.firm_id` bound to the account id (as the slot tables bind a workspace id); another account's
  purchase is 404. These routes are outside `firm.billing` (`FlagConfig` leaves `PlanPurchaseConfig.ROUTES`,
  `/v1/plan-purchases/**`, `/v1/plans`, the V37 `/v1/internal/accounts/*/plan-purchases/**` and
  `/v1/admin/accounts/*/plan-purchases/**`, and the V40 `/v1/admin/plan-refunds`, out); their own gate is
  `billing.withdrawal` (default off, targeting key = the account: the path's `accountId` on the V37 and V40 account
  routes, else the token `sub`, which on `/v1/admin/plan-refunds` is the staff member).
- **Catalogue** (V31, `GET /v1/plans`, same permission): the plans of `taxfiller.billing.plans.catalogue` whose
  `currency` is the currency of this year (`currency-since`, Sofia calendar), each `{key, price: Money, termDays,
termsVersion}`; empty while no plan is configured (none is: the owner prices them). Every plan is checked at start-up
  (key, price above 0 with at most 2 places, a `currency-since` currency, term 1-3660 days, terms version): a bad one
  stops the service. Read through the `PlanCatalogue` interface, wired in `PlanPurchaseConfig`.
- **Buying** (`POST /v1/plan-purchases`, `Idempotency-Key`): `{planKey, termsVersion?, expressRequest?: {textVersion},
withdrawalAcknowledgement?: {textVersion}}`. The plan, its price, currency and term come from the catalogue, never
  from the caller (a plan not on offer now: 400 `unknown_plan`). `termsVersion` (V31) is the version of the plan's
  terms the person was shown: another one than the plan's is 409 `plan_terms_changed`; the plan's version is stored
  with the purchase (`termsVersion` in the answer). The two consents go together (one alone: 400 `required` on the other) and name a version
  the service knows (`plans.withdrawal.request-versions`, `acknowledgement-versions`; else 400 `unknown_version`); each is
  recorded with that version and the time the service received it. **Without them (the default, law-neutral)** the
  service starts only when the withdrawal period ends (`serviceStartsAt` = `withdrawalEndsAt`) and a withdrawal refunds
  the whole price; with them the service starts at once. Answers 201 with the purchase; a retry answers the first one.
- **What a plan is** (V42). `type` `term`: performed in full only when its term ends. `one_return`: performed when the
  return of the `taxYear` and `country` named in the purchase is prepared (needed to buy it; 400 `required`, with a term plan
  `not_allowed`). A row from before V42 has no type and reads as `term`; an old `performed_at` mark on it stays recorded and
  ends nothing. `GET /v1/plans` serves `type`, `renews` (false), `priceIncludesVat` (true), `texts` by language and the
  `trader`; `GET /v1/plans/{key}/terms/{version}` the plan's own terms at the version sold now. A plan lacking any of it stops
  the service at start-up (`PlanCatalogueLoader`).
- **Stored confirmation** (V42, `PlanConfirmationWriter`, table `plan_confirmation`): written with the purchase in both
  languages and never changed: trader, content, final price with VAT, term, right of withdrawal with the model form, the exact
  words of the two consents (`plans/consent-texts.yaml`, the client's `plans.consent.*`) and the plan's terms.
  `GET /v1/plan-purchases/{id}/confirmation?language=`. Events and mails carry no amount, so the mail says what was sold, by whom
  and how to withdraw, and links to this document for the price `[verify]` that mail and stored document together are a
  durable medium (ЗЗП чл. 49, ал. 8).
- **Ending the contract** (V42, `PlanEndingService`): `POST /v1/plan-purchases/{id}/termination`, no body, no reason, apart from a
  withdrawal: status `ended`, `ending` {endedAt, refund, refundStatus}, once (row lock), event `billing.plan.ended.v1`. The
  refund rule is `PlanEndMath`, its only place `[assumption]` until the owner decides: the unused calendar days of the term, half
  up to cents (the day it ends on is not used); a one-return plan the whole price until its return is prepared, then 0;
  never less than an open withdrawal; 0 while unpaid (a late payment goes back in full).
- **Before a deletion** (V42): `GET /v1/plan-purchases/closing-check`: what may be withdrawn from or ended, what each pays back,
  and refunds still waiting.
- **Deleted account** (V42, `PlanErasureService`, `user.deleted`, durable `billing-user-deleted`, whatever the flag): running
  contracts are ended by the system (their refund is then owed), purchases no money moved for are deleted, the others keep plan,
  amounts, dates, versions and payment references `[verify]` (ЗСч чл. 12; how long is an owner decision, nothing deletes them yet);
  ids of who acted and the stored confirmation go, the statement's name too unless it alone says whom to pay by hand.
  `user.erasure_completed` once no refund waits (table `plan_holder_erasure`); identity must list `billing-service` in
  `ERASURE_EXPECTED_SERVICES`. Firm records that name a member or contact by id are the firm's and stay.
- **Export** (V49): `GET /v1/users/me/export` (`account.export`, in person, no-store, behind no flag): every purchase.
- **Period** `[verify]`: ends at the end of the `period-days`th (14) day after the day the contract was made, in the
  calendar of `plans.withdrawal.zone` (Europe/Sofia); `withdrawalEndsAt` is that instant (exclusive). `canWithdraw` in
  every answer: active and within the period now.
- **Withdrawing** (`POST /v1/plan-purchases/{id}/withdrawal`, `{statementVersion, consumerName}`, a version of
  `plans.withdrawal.statement-versions`; the name is needed (400 `required` or `invalid`): letters, spaces, dots,
  apostrophes and hyphens, at most 120, stored in `withdrawal_consumer_name` (V13), ЗЗП чл. 52а, ал. 3): within the period the purchase becomes `withdrawn` with the statement version,
  the time received, who sent it and the refund; after it 409 `withdrawal_period_over`. A second statement answers the
  first (the row is locked `for update`, so two at once give one record and one event). Refund `[verify]`: the whole
  price without an early start; with one, the price less price x served time / the plan's term (the term stored with
  the purchase), half up to cents, never below 0 (ЗЗП чл. 55, ал. 5 read as time served; the owner may choose another
  measure).
- **Full performance** (V31, ЗЗП чл. 57, т. 1 `[verify]`, engineering reading, not legal advice): with the express
  request and the acknowledgement, the right of withdrawal ends once the service is performed in full (V42: by the plan's
  type, above). A service call's mark (`PlanPurchaseService.markPerformed`; `performed_at`, `performed_by` = the calling
  client) is for one-return plans; on a plan for a term it is 409 `plan_ends_with_term`, on a withdrawn or ended purchase
  409 `plan_withdrawn` / `plan_ended`. After that a
  withdrawal is 409 `withdrawal_right_ended` (the period check comes first: after the period it stays
  `withdrawal_period_over`), `canWithdraw` is false and `performedAt` is in the answer. Without both consents full
  performance never ends the right. **Route** (V37): `POST /v1/internal/accounts/{accountId}/plan-purchases/{id}/performance`,
  `@ServiceCall(scope = Scopes.PLAN_PERFORMANCE_WRITE)` (`plan-performance:write`, aud billing-service; client
  `taxfiller-filing-service`, call map `filing-plan-performance`); a person's or staff token and another scope are 403, a
  token for another service 401. Answers `PlanPerformance` `{id, performedAt, withdrawalRightEnded}` (no price); again
  answers the first mark; another account's purchase 404. **Prepared return** (V40):
  `POST /v1/internal/accounts/{accountId}/plan-purchases/performance` `{taxYear, country (A-Z{2}), preparedAt}`, same
  scope, token rules and gate (call map `filing-prepared-return`): filing-service says the account's return was prepared
  (on the move to `prepared`, its flag `billing.plan_performance`) and `PlanPurchaseService.markCovering` marks every
  active one-return purchase of the account for that very `taxYear` and `country` (`PlanPurchaseRules.covers`, V42;
  `concludedAt <= preparedAt`), each as `markPerformed` does (first mark stands). Answers `PlanPerformanceList`
  `{items}` (no price; empty is the normal case); a withdrawn purchase is never marked (also re-checked under the row
  lock); another account's purchases are never read (RLS on the path's account); a bad body is 400.
- **Refund paid back** (V31): a refund above 0 goes to the `RefundProvider` port in the withdrawal's transaction;
  `ManualRefundProvider` (the only adapter; a real one is OP14) calls nothing and answers `owed`. `withdrawal.refundStatus`
  is `owed`, `paid` (with `refundPaidAt`) or `failed`; absent when the refund is 0. `PlanRefundService.markPaid` records
  a refund paid by hand with its reference (letters, digits, `.-_`) and who recorded it; again answers the first;
  nothing owed is 409 `no_refund_owed`. **Staff route** (V37): `POST /v1/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment`
  `{reference}`, `plans.refunds` on `platform` (ADMIN, second factor, the admin client; decision record in the outbox);
  `refund_settled_by` = `act.sub`, else `sub`. A bad reference is 400 `invalid`, another account's purchase 404.
  A V7 row with a refund and no status reads as `owed`. **Staff reads** (V40, `PlanRefundQueryService`, same
  permission and decision records): `GET /v1/admin/accounts/{accountId}/plan-purchases` (that account bound for RLS,
  newest first) and `GET /v1/admin/plan-refunds` (every account's refunds `owed` or `failed`, oldest withdrawal first;
  no account bound, `app.refund_queue = 'on'` for the transaction opens only the read-only policy
  `plan_purchase_refund_queue` on those rows), both `StaffPlanPurchasePage` (ids, plan key, amounts with currency,
  dates, statuses, the reference recorded), offset cursor, `limit` 1-100 (else 400). Used by the admin panel's Refunds
  section.
- **Lists** (`GET /v1/plan-purchases`): the account's purchases, newest first, at most 100.
- **Events** (outbox, stream BILLING; account events, no firm; ids, versions and times, never the price or the refund; the one name is `consumerName` below):
  `billing.plan.purchased.v1` (`accountId`, `actorId`, `purchaseId`, `planKey`, `concludedAt`, `withdrawalEndsAt`,
  `serviceStartsAt`, `earlyStart`, and with it `earlyStartRequestVersion`, `earlyStartRequestedAt`,
  `acknowledgementVersion`, `acknowledgedAt`) and `billing.plan.withdrawn.v1` (`accountId`, `actorId`, `purchaseId`,
  `planKey`, `concludedAt`, `statementVersion`, `consumerName`, `receivedAt`, `refundDue`; the name and the contract are there
  because the receipt must repeat the statement, ЗЗП чл. 52а, ал. 5). They are the hook for the confirmations on a durable medium:
  notification-service is to consume them and e-mail the account (address from identity-service at send time, as N12
  does) - not built; see the README, "Paid plans and withdrawal", for what the templates need.
- **Paying for a plan** (V31, `PlanPaymentService`, off while `plans.payment-provider` is empty, the default): a new
  purchase carries `payment: {status: due}`; `GET /v1/plans` says `takesPayment`. `POST /v1/plan-purchases/{id}/checkout`
  (same permission) answers the provider's hosted page (`CheckoutLink`; an open checkout is handed out again within
  `checkout-reuse`; not active or not due: 409 `payment_not_due`; no provider: 404) with the return address
  `plans.return-url` (`?payment=paid|cancelled` is added by the provider). Table `plan_checkout` (V11, holder RLS, the
  webhook finds a checkout through the select-only policy on `app.checkout_id`). The provider's signed
  `payment.succeeded` reaches `PaymentWebhookService`, which hands a checkout that is not a firm's to
  `PlanCheckoutNotices`: in the holder's transaction the event is taken once, currency and amount must match (400
  `wrong_currency` / `wrong_amount`), the purchase becomes `paid` with `paidAt` (`payment_status`, `payment_ref`,
  `paid_at`; flag off for the holder: 404). A second payment of a purchase already paid is refunded through the provider
  at once (key `plan-duplicate:<checkoutId>`); a payment that arrives after a withdrawal is refunded in full.
- **Refund through the provider** (V31, `ProviderRefundProvider`, the `RefundProvider` now wired): a withdrawal of a
  paid purchase refunds through the provider that took the payment (key `plan-refund:<purchaseId>`): `paid` with the
  provider's reference and `settled_by` `provider:<name>`, `failed` when the provider refuses, `owed` when it is
  unreachable or the purchase was not paid through a provider. A purchase withdrawn while its payment is `due` refunds
  0.00. The call runs inside the withdrawal's transaction (fine for the in-process sandbox; an outbox is the follow-up
  for a real provider). The right of withdrawal still ends on full performance after an early start (ЗЗП чл. 57, т. 1
  `[verify]`).
- Not built: the notification consumer and templates, a real provider (OP14), prices (none are shipped; the only
  plan is the fictional `testplan` of `dev-stack --e2e`).
- Tests: `WithdrawalMathTest` (period end in Sofia time, refunds), `PlanPurchaseTest` (default and early start with
  versions and times, consents together and known, idempotent retry, full and partial refund, taken once, the period's
  last second, unknown statement version, other accounts and RLS, delegates refused), `PlanPurchaseFlagOffTest`,
  `EventContractTest` (both events against the catalogue); V31 payments: `PlanPaymentTest` (due, checkout reused, paid
  by the sandbox's signed notice, full and early-start refunds paid through the sandbox, unpaid withdrawal 0.00 then the
  late payment refunded, wrong amount or provider, repeat, refused refund, the sandbox page paying and cancelling),
  `SandboxPaymentProviderTest` (refunds); V31: `PlanCheckoutTest` (catalogue by currency, price from
  the catalogue, terms version, full performance by term and by mark with and without early start, refund port and
  manual payment, delegates refused), `PlanCatalogueEmptyTest`, `PlanCatalogueLoaderTest` (start-up checks, currency
  by Sofia year), `WithdrawalMathTest` (performance, right ended, half-up cents); V37: `PlanServiceRoutesTest` (the
  performance mark with and without early start, once, wrong token, scope and audience refused, withdrawn 409, other
  account 404; the refund recorded paid by ADMIN once with a decision record, person, SUPPORT and service tokens 403,
  nothing owed 409, bad reference 400), `PlanPurchaseFlagOffTest` (both routes 404 with the flag off); V40:
  `PlanServiceRoutesTest` (a prepared return marks the covering purchase once and never another account's, no purchase
  is an empty answer, withdrawn, later and served-out purchases are not marked, token rules, bad body 400),
  `PlanPurchaseFlagOffTest` (the V40 routes 404 with the flag off), `PlanRefundListTest` (the staff lists: fields are
  ids, money, dates and statuses only, a paid refund leaves the waiting list, every account's owed refunds oldest first
  and no active purchase, one account's list holds no other account's purchase, paging and limits, only ADMIN with
  decision records, and the policy shows waiting refunds only with no account bound and never writes).

## Deletion of a firm or a client group (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md))

identity-service asks (`identity.firm.erasure_requested.v1`), then announces (`identity.firm.deleted.v1`,
`identity.firm.client_deleted.v1`); this service answers, deletes and confirms through libs/records `erasure`
(`config/FirmErasureConfig`, durables `billing-identity-firm-erasure-requested`, `-deleted`, `-client-deleted`). No flag here: the
request is behind identity's `firm.data_erasure`.

- **Every table has a rule** in `repository/BillingErasure.kt`: deleted, goes with its parent, or stays and why. A new table needs
  one, and a firm's table needs `select guard_erased_scope('<table>'[, 'client_id']);` in its migration (from `V16`); without
  them `FirmErasureTest` fails.
- **After the mark** (`scope_erasure`) the database refuses rows of that firm or client group (SQLSTATE `TFERA`): the
  consumer drops the event, a request gets 404. Never set `app.erasure` anywhere else to get around it.
- **Against it** (`BillingErasurePolicy`): `refund_owed` and `payment_in_progress` while money moves; against a client group also
  `retention_running` until 10 years after the year of its newest issued invoice (`taxfiller.billing.erasure.invoice-years`, `[verify]`).
- Statement matches that name several client groups stay without the deleted one. A person's plans are not the firm's and stay with
  their account (V42). The client slots of the firm's workspace go; `refuse_erased_workspace` guards them.


## Platform billing (design, a later module)

The platform's own checkout for taxpayers and accountant plans; not built, not in billing.yaml (except the plan
purchases, the plan catalogue and withdrawal above).

- Product catalogue and prices per season, in EUR; checkout sessions; webhook handling; payment state per case.
- Accountant plans: subscription with a number of client cases included.
- Invoices compliant with Bulgarian accounting rules (numbering, VAT fields, company ЕИК for accountants); credit notes
  for refunds (the same invoice rules as firm invoicing).
- The single question other services ask: "is this case paid for?"
- Model: `product(id, kind, season, price_eur, vat_rate)`, `order(id, payer_id, case_id?, product_id, status, psp_ref)`,
  `entitlement(case_id, source, granted_at)`, `subscription(accountant_id, plan, period, cases_included, cases_used)`,
  `invoice(id, number, order_id, pdf_key, issued_at)`.
- Rules: charge **after** the result is known (the checkout appears at the review step); never store card data (the
  PSP's hosted fields or payment sheet); webhooks verified by signature, processed idempotently by PSP event id, the
  only source of truth for "paid"; in-app purchase rules checked with store policy before submission, web checkout as
  fallback; full refund if no filing pack was generated; prices are data, A/B price tests need product sign-off.
- API (planned): `GET /products?season=`, `POST /checkout` `{caseId, productId}`, `POST /webhooks/payments/{provider}`,
  `GET /entitlements/{caseId}` → `paid | covered_by_accountant_plan | unpaid`, `GET /invoices?payer=`. Events:
  `payment.succeeded`, `payment.refunded`, `entitlement.granted`.
- Tests: webhook replay and out-of-order delivery; PSP sandbox end-to-end in staging; entitlement gate contract test
  with submission-service.

## Tests

`InvoiceTotalsTest` (paid so far after one, two and the last part payment), `InvoiceTest` (lines and totals, currency, VAT rates, engagement fees, retries, permissions, other firm and
restricted clients, edits and deletes of drafts, issue with numbers, dates, lock and event, credit notes, numbering with
no gaps under concurrent issues, lists), `ExtraWorkTest` (currency, lists, write-off and take-back, one draft at a time,
billed on issue and open again on credit, system-only moves), `IsolationAndEventsTest` (RLS on every table, member
events, portal contacts, relay without texts or amounts), `HttpEngagementFeesTest`, `FlagOffTest`, `ServedContractTest`,
`ArchitectureTest`; `PaymentTest` (partial and paid, overdue stays overdue, retries, checks, system-only moves,
permissions, restricted clients, paging, reminders), `ReminderLimitTest` and `ReminderPolicyTest` (AX10: the interval, the cap and the
next-allowed time on a moved clock, two at once send one, per invoice, other firm 404), `PortalAndWebhookTest` (a contact's invoices by client group and
entity, members refused, checkout and reuse, signed notices once, other event types, refused calls),
`OverdueAndSettingsTest` (the sweep once with event and notices, overdue days and pause, deactivated issuer, settings
defaults and changes, the first number), `SavedMethodTest` (activation, hints and replacement, permissions, an idempotent charge settled by its notice, a failed charge with history and notice, unusable methods, refused notices), `DirectDebitTest` (scheduling with pre-notification, collection on the day, failure back to open, partial payments, removal and revoked mandates, the notice days setting), `SavedMethodFlagOffTest` (404s and no sweep with only `firm.billing`), `SandboxPaymentFlowTest` (OP14: success, decline
at once, the customer's step finished or not, failure later, replayed, old and badly signed notices, other firms and
contacts without the right, an unreachable provider, a declined collection), `SandboxPaymentProviderTest`,
`HmacWebhookSignatureTest`, `InvoiceLifecycleIntegrationTest` (TP04a: exact cent sums, races on one version for payments and credits, per-firm gap-free numbering with credit notes, other firm and role refusals). Against the local PostgreSQL `billing` database, each JVM in a throwaway
schema; practice-service is a fake (`FakeEngagementFees`), the provider the fake with a made-up secret; made-up texts and
random UUIDs only.
