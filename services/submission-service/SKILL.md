---
name: svc-submission-service
description: Contract and rules for the submission service — rendering form 2001 as PDF, building the guided filing pack for the NRA portal, and recording filings. Use when changing form output, filing channels, or post-filing tracking.
---

# submission-service

**Stack:** Kotlin, Spring Boot, Apache PDFBox, PostgreSQL, object storage.

Read `skills/tax-law/bg-nra-filing-channels` first: there is no known public
NRA API for third-party submission, so this service prepares and records;
a human files.

**Status: design only.** The first slice is prepare-and-render, as in
[openapi/submission.yaml](../../contracts/openapi/submission.yaml) (`/preparations`): a complete
case at a reviewed version becomes an immutable snapshot and a PDF, laid out from
[computation/README.md](../../contracts/computation/README.md). Filing with the NRA stays out of
scope. The gates, pack and filing routes below are the later full shape.

## Contracts

- [openapi/submission.yaml](../../contracts/openapi/submission.yaml): **design only**, the service is not built
- [computation/README.md](../../contracts/computation/README.md): the computation it prepares from

## Responsibilities

- Render an approved computation into the official form layout (PDF, per
  tax-year form model) for the user's records and for paper filing.
- Build the **filing pack**: the same values ordered exactly as the NRA portal's
  screens and rows for that year, so they can be copied in one pass.
- Record the filing: channel, who filed, NRA incoming number and date.
- Track post-filing state as reported by the user: payment made, refund received.
- Keep the filed snapshot immutable.

## Port and adapters

```
interface FilingChannel { prepare(computation): Pack; record(receipt): Filing }
adapters: GuidedPortalChannel (launch) · AccountantPortalChannel (launch)
          PrintAndSignChannel (launch) · DirectApiChannel (not built; needs an NRA API)
```

## Preconditions enforced before any pack is produced

1. Case status is `approved` and the approval references this computation.
2. The approver is the taxpayer (token had no `act` claim).
3. Payment state from billing-service is `paid` or `covered_by_accountant_plan`.
4. tax-engine `validate` returned no errors for this computation.

For `AccountantPortalChannel` additionally: the accountant has asserted that an
NRA authorisation for this client exists (stored with date), and the delegation
includes `filing:prepare`.

## API

The first slice is the `/preparations` API in the contract. The routes below come later.

- `POST /filings` `{caseId, computationId, channel}` → pack id
- `GET /filings/{id}/pack` → portal-ordered values (JSON for the guide UI)
- `GET /filings/{id}/form.pdf`
- `POST /filings/{id}/receipt` `{incomingNumber, filedAt}`
- `POST /filings/{id}/outcome` `{kind: paid|refunded|nra_query, at}`

## Events

Publishes `filing.pack_generated`, `filing.recorded`, `filing.outcome_reported`.
Consumes `case.approved`.

## Rules

- This service never calculates or alters a value. It lays out what tax-engine
  computed. A layout bug must be impossible to confuse with a tax bug.
- Never ask for, transmit or store a user's ПИК or КЕП.
- The incoming number is validated for format only and labelled "as reported".
- Payment instructions (NRA account, payment code, reference) come from the
  tax-year rule pack parameters, not from code.
- Rendered PDFs carry a visible "prepared with …, not an NRA receipt" footer.

## Tests

- Visual regression of every rendered form page against approved baselines per
  tax year (pixel diff with a small tolerance).
- Round-trip: render a golden case to PDF, read it back through
  document-service's form 2001 template, compare to the computation. This also
  exercises the scanner.
- Portal-order test: the pack's row order matches a recorded snapshot of the
  portal's structure for the year; refreshed manually each January.
- Precondition tests: each of the four gates blocks independently.
