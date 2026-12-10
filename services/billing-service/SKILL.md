---
name: svc-billing-service
description: Contract and rules for billing-service — the firm invoicing module (AX10; invoices of a firm to its client groups with lines from engagements' fees and extra work, VAT per line, Bulgarian numbering per firm, issue and lock, credit notes instead of edits, extra work and write-offs, the issued and credited events that work-service and others read; payments, the portal checkout, overdue and pause on overdue in slice B) and the platform billing module still to come (plans, checkout, payment webhooks, accountant subscriptions). Use when changing invoices, numbering, VAT, credit notes, extra work, payment providers or the paid/unpaid gate before filing.
---

# billing-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `billing`), NATS JetStream. Port 8096 (8088 is the admin app's
development server, 8095 insights-service's). Two modules: **firm invoicing** (built, AX10) and **platform billing**
(design, below). Both share the payment provider adapter and the Bulgarian invoice rules.

**Builds alone:** `.\gradlew.bat :services:billing-service:check`; `libs/*` only, never another service; CI picks it up
from `settings.gradle.kts` without a workflow edit.

Contract: [openapi/billing.yaml](../../contracts/openapi/billing.yaml) (firm invoicing; the spec, `ServedContractTest`
compares what springdoc sees with it, slice B's operations are pending there and in `KOTLIN_PENDING`). Events:
`billing.firm_invoice.*` and the identity and practice events it consumes in
[asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design: "Firm workspace architecture" tab; statuses and
fields from the demo [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html) (`LIFE.inv`, `EXTRA`).

**Legal status.** The invoice rules are engineering choices marked `[verify]`, not legal requirements, until checked
against ЗДДС (чл. 114 for the invoice's contents and numbering) and the accounting rules: the 10-digit sequential number
per firm with no gaps, one series for invoices and credit notes, credit notes with negative amounts, the VAT rates
(20 and 0, default 20, `taxfiller.billing.invoices.*`), rounding per line, the tax event date defaulting to the issue
date. skills/tax-law has no invoice topic yet; none of these names a legal basis in code.

## Firm invoicing (built, slice A)

| Record (`type`, table)               | Statuses and moves (action key)                                                                                                                                                                                                                                            | Write permission                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| invoice (`invoice`, `invoice`)       | draft → issued `issue` (a line needed, else 422 `no_lines`); issued (and partial, overdue in slice B) → credited `credit` (`invoice.credit`, `input.reason`). Not draft: locked `invoice_issued`, moves still go; only a draft is deleted (`not_draft`). Credit notes never move | `invoice.issue`                      |
| extra work (`extra_work`, `extra_work`) | open → written_off `writeoff` (optional `input.reason`) → open `reopen`, both `invoice.credit`; open → billed `bill` and back `unbill` by the system only (a member gets 403 `permission_missing`); billed locks with `invoice_issued`; only open work no draft carries is deleted (`not_open`, `on_invoice`) | `invoice.issue`                      |

Reads need `invoice.read` (partner, accountant, assistant, read-only); issue and credit are partner rights in the
catalogue (refusals answer `partner_only`). Reception and portal contacts have none here.

## Rules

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
- **Money.** Decimal strings; the currency follows the period's year (`Currency.forTaxYear`: BGN up to 2025, EUR from
  2026); an engagement fee or extra work in another currency is 400 `wrong_currency`. Extra work's amount is in the
  currency of its work date's year.
- **Numbering.** `invoice_number_series` per firm: issuing (and each credit note) takes the next number by an upsert
  with the row locked in the transaction of the issue, so concurrent issues queue and a rolled-back issue gives its
  number back; a unique index refuses a second use. Drafts have no number, so deleting one leaves no gap.
- **Issue** sets `number`, `issueDate` (today, Europe/Sofia), `taxEventDate` and `dueDate` (+ `payment-term-days`, 14)
  unless set, `issuedBy`; the extra work it carries becomes billed (`invoiceId`); `billing.firm_invoice.issued.v1` with
  `jobIds`. **Credit** sets `creditedBy` and `creditReason`, issues the credit note (`kind` `credit_note`, `creditOf`,
  the lines and totals negated, numbered and dated), puts its extra work back to open and publishes
  `billing.firm_invoice.credited.v1` with `creditNoteId`. A new invoice is then made by hand.
- **Tenancy.** The firm is the token's `ws`. Every transaction starts with `FirmScope.bind` (`FirmTransactions`);
  every table except `outbox_event` has forced RLS on `firm_id`. The `/{id}` loader reads in the caller's firm and the
  resource carries the client, so another firm's or a restricted client's record is 404; lists leave them out.
- **Access projection.** `practice.client.access_changed.v1` → `client_access`, `practice.portal.access_changed.v1` →
  `portal_access` (for the portal's invoices in slice B), `identity.member.joined.v1` / `.deactivated.v1` →
  `member_status` (`member_inactive` at once).
- **Events** through the outbox (relay every 2 s, stream `BILLING`, `billing.>`): ids and codes only, never a line
  text, a name or an amount (the design's rule; consumers read amounts from the API). work-service consumes
  `issued` and moves the filed jobs to `invoiced`. Access decision records (`audit.decision.v1`) use the same outbox.
- **Flag** `firm.billing` (default off, targeting key = firm id): off, every `/v1` route is 404 (`BillingFlagGate`,
  before the access check). `BILLING_FLAGS_ENABLED=firm.billing` turns it on until the service reads admin-service's
  snapshot.

## Slice B (design, pending in the contract)

Payments recorded by hand and from a `PaymentProvider` webhook (fake provider, HMAC like conversation-service's inbound;
no card data ever reaches the service), `partial` / `paid` and `billing.firm_invoice.paid.v1`, reminders, the portal's
invoices and checkout (`portal.read`, `portal.pay`, a checkout URL from the provider), the overdue sweep
(`billing.firm_invoice.overdue.v1`, `notify.requested`) and the firm setting "pause on overdue" that work-service
honours through an event.

## Platform billing (design, a later module)

The platform's own checkout for taxpayers and accountant plans; not built, not in billing.yaml.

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

`InvoiceTest` (lines and totals, currency by period, VAT rates, engagement fees, retries, permissions, other firm and
restricted clients, edits and deletes of drafts, issue with numbers, dates, lock and event, credit notes, numbering with
no gaps under concurrent issues, lists), `ExtraWorkTest` (currency, lists, write-off and take-back, one draft at a time,
billed on issue and open again on credit, system-only moves), `IsolationAndEventsTest` (RLS on every table, member
events, portal contacts, relay without texts or amounts), `HttpEngagementFeesTest`, `FlagOffTest`, `ServedContractTest`,
`ArchitectureTest`. Against the local PostgreSQL `billing` database, each JVM in a throwaway schema; practice-service is
a fake (`FakeEngagementFees`); made-up texts and random UUIDs only.
