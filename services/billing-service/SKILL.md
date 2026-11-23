---
name: svc-billing-service
description: Contract and rules for billing — plans, checkout, payment webhooks, invoices and accountant subscriptions. Use when changing pricing, payment providers or the paid/unpaid gate before filing.
---

# billing-service

**Stack:** Kotlin, Spring Boot, PostgreSQL. Payment provider behind an interface
(card payments through a PSP that supports Bulgarian cards and Apple/Google Pay).
Starts as a module.

**Builds alone (once created):** `.\gradlew.bat :services:billing-service:check`; `libs/*` only, never another service; CI picks it up from `settings.gradle.kts` without a workflow edit.

## Responsibilities

- Product catalogue and prices per season, in EUR.
- Checkout sessions; webhook handling; payment state per case.
- Accountant plans: subscription with a number of client cases included.
- Invoices compliant with Bulgarian accounting rules (numbering, VAT fields,
  company ЕИК for accountants); credit notes for refunds.
- The single question other services ask: "is this case paid for?"

## Model

```
product(id, kind, season, price_eur, vat_rate)     -- kind: self_filing | accountant_seat | ...
order(id, payer_id, case_id?, product_id, status, psp_ref)
entitlement(case_id, source, granted_at)           -- source: order | accountant_plan | promo
subscription(accountant_id, plan, period, cases_included, cases_used)
invoice(id, number, order_id, pdf_key, issued_at)
```

## Rules

- Charge **after** the result is known: the checkout appears at the review step,
  never before the user sees their computed return.
- Never store card data; use the PSP's hosted fields or payment sheet.
- Webhooks are verified by signature, processed idempotently by PSP event id,
  and are the only source of truth for "paid".
- In-app purchase rules: the iOS and Android apps sell a service performed
  outside the app (tax preparation), which is the basis for using an external
  PSP; confirm with store policy before submission and keep the web checkout as
  fallback.
- Refund policy is explicit: full refund if the user has not generated a
  filing pack.
- Prices are data. A/B price tests need product sign-off and must be consistent
  per user.

## API

- `GET /products?season=`
- `POST /checkout` `{caseId, productId}` → PSP session
- `POST /webhooks/payments/{provider}` (public route via gateway)
- `GET /entitlements/{caseId}` → `paid | covered_by_accountant_plan | unpaid`
- `GET /invoices?payer=`

## Events

Publishes `payment.succeeded`, `payment.refunded`, `entitlement.granted`.

## Tests

- Webhook replay and out-of-order delivery.
- PSP sandbox end-to-end in staging on every release.
- Invoice numbering has no gaps under concurrency.
- Entitlement gate contract test with submission-service.
