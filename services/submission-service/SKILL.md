---
name: svc-submission-service
description: Contract and rules for the submission service — rendering form 2001 as PDF, building the guided filing pack for the NRA portal, and recording filings. Use when changing form output, filing channels, or post-filing tracking.
---

# submission-service

**Stack:** Kotlin, Spring Boot, PostgreSQL, object storage; the PDF is printed by the country adapter (jurisdictions/bg, libs/pdf on Apache PDFBox).

**Builds alone:** `.\gradlew.bat :services:submission-service:check`; it depends on `libs/*` only, never on another service, and CI runs it only when it or a lib it uses changes.

Read `skills/tax-law/bg/nra-filing-channels` first: there is no known public
NRA API for third-party submission, so this service prepares and records;
a human files.

**Status: first slice built** (phase M, M01 to M04): prepare-and-render, as in
[openapi/submission.yaml](../../contracts/openapi/submission.yaml). A complete case at a reviewed version becomes an
immutable snapshot and a PDF laid out from [computation/README.md](../../contracts/computation/README.md). Filing with
the NRA stays out of scope; the gates, pack and filing routes further down are the later full shape.

Routes served: `POST /v1/preparations` (201, or 200 for an existing case and version or the same `Idempotency-Key`),
`GET /v1/preparations?caseId=`, `GET /v1/preparations/{id}`, `GET /v1/preparations/{id}/form.pdf` (`Cache-Control: private, no-store`,
authorized on every request), `/actuator/health/**`. Not built: publishing `case.prepared` (there is no outbox yet; a TODO
in `PreparationService`), payment and approval gates, filing channels.

How it works: `PreconditionService` asks filing-service (`/cases/{id}`, `/missing`, `/computation`) with the caller's own
token. Failures: 404 `case_not_found`, 409 `case_changed` (version differs), 409 `case_not_complete` (missing list not empty),
422 `computation_has_errors` (ERROR issues in `errors`), 502 `upstream_unavailable` (nothing stored). The row in `preparation`
(Flyway V1; V3 adds the nullable `rule_pack_checksum`, the `packChecksum` of the computation, served as `rulePackChecksum`, PV17) holds the snapshot as JSONB with its SHA-256, unique per (case, version), and a trigger refuses update, delete and
truncate. The PDF is rendered from the snapshot on every download after the hash is checked (409 `render_failed` if it does
not match or rendering fails). **Printing (CY15):** `JurisdictionFormRenderer` asks libs/jurisdiction's `JurisdictionRegistry`
(`JurisdictionConfig`, ServiceLoader; `jurisdictions/bg` is `runtimeOnly`, ArchUnit `assertDependsOnlyOnJurisdictionApi`) for
the `FormPrinter` of (country, tax year) and prints the snapshot with it; the country is `taxfiller.submission.default-country`
(`SUBMISSION_DEFAULT_COUNTRY`, BG) until preparations record their own, `SUBMISSION_COUNTRIES` limits the adapters. The
printer names the personal details it needs (`DetailSources`); `DeclarationSource` reads exactly those from filing with the
caller's token. The title, footer, page label, document information and file name come from the pack's `messages.yaml`
(`pdf`): `BundledPackSource` reads the current pack of the jurisdiction (`pack.yaml`, `messages.yaml`, `history/manifest.json`,
copied from tax-engine's resources at build, until the pack registry of CY07 serves bundles). The layout (form 2001, the sheets
and blocks below) lives in jurisdictions/bg (`BgFormPrinter`, package `print`); the fonts, page writer and money layout in
libs/pdf. An unsupported year or a pack without the texts is 409 `render_failed`. Delegates need `filing:prepare` here and `case:read` for
filing-service, which sees the same token. **Authorization (PV06):** `filing.prepare` decided by the shared decision
function: on the case with the owner filing-service reports (`Case.taxpayerId`; missing: 404) and on each preparation
(owner `taxpayer_sub`, never locked). No relationship: 404 (`case_not_found` / `preparation_not_found`); a delegate outside
its grant: 403 `permission_missing` or `grant_year_mismatch` (before PV06: 404), a revoked grant 403 `grant_expired` (PV11:
`RevokedGrantsConfig` wires libs/messaging's `RevokedGrantCache` and `RevokedGrantFollower`, an ordered consumer per instance
on `identity.grant.revoked.v1` that replays 10 minutes; off with `consumer-enabled=false`). The export declares `account.export`.

**Submitting is in person (PV11, checked).** This service has no submit or "mark as filed" endpoint: only preparations,
which a delegate with `filing:prepare` may create (`filing.prepare`). The permission catalogue keeps `filing.submit`
in person (an accountant's delegated token gets `owner_in_person_required`), and filing-service's status machine
requires `filing.submit` for the moves into `filing` and `filed` (no endpoint reaches them yet). When `POST /filings` or a
receipt route is built it must declare `@Requires("filing.submit", ...)` and, like approval, read the case status
(`approved`, at the version being filed) from filing-service. A preparation of a case `awaiting_client_approval` or
`approved` is allowed (same version, the status stays as it is; the BFF does not move it to `prepared`).

## Filing routes and attachments (FX08, FX12)

- **Routes offered.** Every `Preparation` carries `channels`, `electronicOnly` and `electronicOnlyReason`, decided by
  the country adapter's `FilingChannelRules` (libs/jurisdiction; BG: `BgFilingChannels`), asked through the jurisdiction
  registry by `client/RegistryChannelOfferSource` with the stored computation (CY16: the service keeps no copy of the rule).
  A jurisdiction no adapter serves gets `[electronic]` with no reason (never paper or post the law may forbid). A self-insured person (Part I item 9, `partI.selfInsured`; also any
  computation with a form 2004 attachment or an equalisation, so an old snapshot is never offered paper by mistake) gets
  `channels: [electronic]`, `electronicOnly: true`, reason `self_insured_electronic_only`: the form 2001 instructions
  allow them to file electronically only (чл. 53, ал. 7 ЗДДФЛ). Everyone else gets `[electronic, paper, post]`. A client shows
  exactly these routes; when the filing routes of the later design below are built, `POST /filings` must refuse a channel that
  is not in the preparation's `channels` (the rule lives in the country adapter's `FilingChannelRules`, asked through `ChannelOfferSource`). The PDF says so on its first page.
- **Attachments of Part III.** The PDF lists `attachments` of the computation (rows 14.1, 15, 16) in its header. Form 2004 prints
  as the section of its `att2004.*` rows. Forms 2005 and 2006 are **not** reproduced in the official layout: each gets a marked
  helper sheet ("not the official form") with the relief the return claims, the steps to get, sign and attach the official form,
  and the form's items in its order (`AttachmentPages`, `DeclarationSheet`): Part I the declarant (т. 1 to 4), one Part II
  table per child (role т. 1 to 6, child т. 6.1 to 6.8, other parent т. 7; form 2006 only the children with a disability, with
  the ТЕЛК/НЕЛК decision), then the statements the person ticks when signing (the other parent will not claim) and the
  signature line. **Pre-filled (DX10):** when Part III lists form 2005 or 2006, `DeclarationSource` reads filing-service
  `GET /v1/cases/{id}/details/children` with the caller's own token at each download; the data are used only when their
  `caseVersion` is the preparation's own, never stored in the snapshot and never logged. A number masked for a delegate, a
  value not given, data of another version (note "changed after the preparation") or filing not answering (the PDF is still
  served) give blank lines.
- **Appendix 10 spouse and home address (DX20).** The `app.10` section of the form rows is followed by two blocks
  (`Appendix10Parties`): Part V т. 3 and т. 6 (the signer of the loan, the spouse's names, ЕГН/ЛНЧ and its code т. 6.5) when
  the computation lists Appendix 10 and a `mortgage_interest` relief with a positive `claimed` or `allowed` (whatever L7B
  says: the spouse is asked for anyway), and Part VIII т. 3.1 to 3.5 (region, municipality, settlement, postcode, street)
  likewise for `home_repair` (`PartiesNeeded`). `DeclarationSource.reliefParties` reads filing-service
  `GET /v1/cases/{id}/details?reveal=egn` with the caller's token at each download (`FilingClient.reliefParties`; a 403 for
  anyone but the owner in person falls back to the plain, masked read), only when a block is needed; the data are used
  only when the `case.version` of the answer is the preparation's own, never stored in the snapshot, never logged. A
  masked number, a value not given, data of another version (note "changed after the preparation") or filing not
  answering (note, the PDF is still served) give blank lines. The code of the number (1 ЕГН, 3 ЛНЧ) is told by checksum
  (`PersonalNumbers`), since the details do not carry it.
- Part I items 9 and 10 (checkboxes) are not printed from the engine's rows: item 9 is `partI.selfInsured`; item 10 is not asked
  yet (filing-service must collect it).

## Contracts

- [openapi/submission.yaml](../../contracts/openapi/submission.yaml): the first slice, built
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

## Corrective returns (PV20)

A case filing-service serves with `kind: corrective` gets `"corrective": true` in the preparation snapshot (only then,
so the snapshots and hashes of originals are unchanged), and the PDF says "Коригираща декларация (полето в началото на
първа страница) / Corrective return (the box at the top of the first page) [verify]" at the top of the first page: the
form marks a correction in that box (skills/tax-law/bg/form-2001-and-appendices, "Corrective returns"); the box label's
exact wording is `[verify]`. Tests: `PreparationApiTest`, `HttpFilingClientTest`, `JurisdictionPrintTest`, `XtCountryPrintTest` (CY21: an XT preparation
printed and offered its channels by the fictional test country's adapter, `testRuntimeOnly`, with the configuration only) here; the layout's
`Form2001PrintTest`, `PrintRegressionTest` and `VisualBaselineTest` in jurisdictions/bg.

## Preconditions enforced before any pack is produced

1. Case status is `approved` and the approval references this computation.
2. The approver is the taxpayer (token had no `act` claim).
3. Payment state from billing-service is `paid` or `covered_by_accountant_plan`.
4. tax-engine `validate` returned no errors for this computation.

For `AccountantPortalChannel` additionally: the accountant has asserted that an
NRA authorisation for this client exists (stored with date), and the delegation
includes `filing:prepare`.

## API

The first slice is the `/preparations` API in the contract (built). The routes below come later.

- `POST /filings` `{caseId, computationId, channel}` → pack id
- `GET /filings/{id}/pack` → portal-ordered values (JSON for the guide UI)
- `GET /filings/{id}/form.pdf`
- `POST /filings/{id}/receipt` `{incomingNumber, filedAt}`
- `POST /filings/{id}/outcome` `{kind: paid|refunded|nra_query, at}`

## Events

Publishes `filing.pack_generated`, `filing.recorded`, `filing.outcome_reported`.
Consumes `case.approved` (all planned); built: `user.deleted`, `case.deleted`, `case.health_data_erased` (below).

**Erasure (M14).** Consumes `user.deleted {userId}` (durable `submission-user-deleted` on stream
IDENTITY) and deletes every preparation whose `taxpayer_sub` is that user. Preparations stay immutable
otherwise: the trigger refuses every update and truncate, and a delete unless the transaction set
`submission.erase = 'on'` (`set_config(..., true)`, transaction-local), which only
`JdbcErasureRepository` does. Preparations this user made for a client (`prepared_by`) stay: they are
the client's. `erased_user(user_id, erased_at)` makes it idempotent; `user.erasure_completed {userId,
service: "submission-service"}` goes to the outbox (`libs/messaging` `JdbcOutboxStore`, relayed every
2 s to stream IDENTITY) the first time only. Needs `NATS_URL` (default `nats://localhost:4222`).

**Prepared copies of one return** (`CaseErasureService`, `CaseErasureListener`; two durables on stream FILING). On
`case.deleted` (`submission-case-deleted`; the draft purge) every copy of the case is deleted. On `case.health_data_erased`
(`submission-case-health-data-erased`; the person withdrew the health consent) the copies of versions below `preparedBefore`
are; without that field nothing is. filing-service sends the second only for the person's own return that was never filed,
so the copy of a filed return and of a workspace's case stays. A `taxpayerId` in the event narrows the deletion to that owner.
The PDF is rendered from the copy on each download (`PreparationFormService`) and is not stored, so it goes with it: both are
404 afterwards, and preparing the present version makes a new copy. The delete uses the same `submission.erase` permission.
`erased_case(case_id, before_version, erased_at)` (V4) keeps a preparation that read the return before the deletion from
storing it afterwards: `PreparationStore` and the erasure take the same transaction lock per case, and an erased version is
409 `case_changed`. Idempotent; acknowledged after commit; a malformed event is dropped; a database error retries. Logs: case
id and count. Test `CaseErasureTest`.

## Rules

- This service never calculates or alters a value. It lays out what tax-engine
  computed. A layout bug must be impossible to confuse with a tax bug.
- Never ask for, transmit or store a user's ПИК or КЕП.
- The incoming number is validated for format only and labelled "as reported".
- Payment instructions (NRA account, payment code, reference) come from the
  tax-year rule pack parameters, not from code.
- Rendered PDFs carry a visible "prepared, not filed" footer in Bulgarian and English on every page, and say they are not an NRA receipt
  (the wording is the pack's `pdf.footer`).
- Logs carry ids only: never snapshot content, PDF bytes, names or personal numbers (a test captures the logs).

## Tests

- Visual regression of every rendered form page against approved baselines per
  tax year (pixel diff with a small tolerance).
- Round-trip: render a golden case to PDF, read it back through
  document-service's form 2001 template, compare to the computation. This also
  exercises the scanner.
- Portal-order test: the pack's row order matches a recorded snapshot of the
  portal's structure for the year; refreshed manually each January.
- Precondition tests: each of the four gates blocks independently.

## Deployment

Base manifests in `deploy/k8s/base/apps/submission-service`; overlays are generated from `scripts/k8s-gen-overlays.mjs`.
The service reads `SUBMISSION_DB_*` and `FILING_URL` from its ConfigMap, `SUBMISSION_DB_PASSWORD` from `data-credentials`, and
the JWKS and issuer like filing-service. Network policy allows the BFF in and filing-service out only; it never calls
identity except for JWKS. Details in [README.md](README.md#deployment).

## Data export (M14)

`GET /v1/users/me/export` lists the caller's preparations, newest first, without the snapshot: ids, year, currency,
version, rule pack, status, time, channels and `pdfPath`; the BFF turns `pdfPath` into its own PDF link. Owner
in person only (403 `owner_in_person_required` for a delegate), `no-store`. Read-only repository
`PreparationExportRepository` (kept apart from `PreparationRepository`, whose method list is pinned by a test),
service `PreparationExportService`, controller `AccountExportController`; test `AccountExportTest`. Flow and
file: [contracts/events/export.md](../../contracts/events/export.md).
