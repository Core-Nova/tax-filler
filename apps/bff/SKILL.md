---
name: app-bff
description: Contract and rules for the backend-for-frontend — the only API the client calls; aggregates services, holds the web session, performs accountant token exchange. Use when adding a client-facing endpoint or changing how screens get their data.
---

# apps/bff

**Stack:** TypeScript, Node.js, Fastify, zod schemas, OpenAPI-generated clients
for each downstream service, Redis for web sessions. Shares a workspace with
`apps/client` so request/response types are one source.

**Builds alone:** `pnpm --filter @taxfiller/bff typecheck` and `pnpm --filter @taxfiller/bff test`; it uses only the `workspace:*` packages it declares, and CI runs it when it, one of those packages or the root lint and lock files change.

## Contracts

- [openapi/bff.yaml](../../contracts/openapi/bff.yaml): the client-facing API, built routes, error codes, concurrency
- [openapi/bff-firm.yaml](../../contracts/openapi/bff-firm.yaml): the firm workspace (`/api/firm/v1`, built) and the
  client portal (`/api/portal/v1`, not built yet)
- [questions/README.md](../../contracts/questions/README.md): the interview step the BFF relays
- [documents/README.md](../../contracts/documents/README.md): the documents page end to end

## Responsibilities

- Expose screen-shaped endpoints under `/api`.
- Aggregate downstream calls in parallel; map errors to a small, stable set.
- Web: run the OIDC code flow, keep tokens server-side, issue an HTTP-only,
  Secure, SameSite=Lax session cookie; CSRF token on state-changing requests.
- Mobile: accept bearer tokens issued directly to the app (G10, section "Phone app: bearer tokens").
- Accountant context: exchange the accountant's token for an acting token for
  the selected client and use it downstream (see identity-service skill).
- Upload orchestration: obtain pre-signed URLs; never proxy file bytes.

## Does not do

- Store business data. No database.
- Make authorization decisions beyond "is there a valid session". Downstream
  services decide; the BFF passes the right token.
- Contain tax logic or copy that depends on tax rules.

## Endpoint style

Resource-ish, but shaped per screen. Version in the path (`/api/v1`). The lists
below are what the code serves today. The full contract is
[openapi/bff.yaml](../../contracts/openapi/bff.yaml).

```
GET  /api/admin/me · /api/admin/auth/login|callback|logout  → admin panel sign-in (own client, cookie tf_admin; admin origin only)
/api/admin/flags* → admin-service (ADMIN) · /api/admin/users* → identity admin API (SUPPORT, ADMIN; roles PUT ADMIN)
/api/admin/usage/* → admin-service (ADMIN, ANALYST)
/api/admin/accountants[?status=] (SUPPORT, ADMIN) · POST /api/admin/accountants/{userId}/approve|reject|suspend (ADMIN) → identity (N01)
/api/admin/break-glass: POST (SUPPORT), GET mine|active, POST {id}/open|end, GET {id}/cases[/{caseId}[/answers|/documents]] (SUPPORT) · GET pending, POST {id}/approve|reject (ADMIN) → identity, reads → filing with the break-glass token (PV13b)
GET|POST /api/v1/accountant/profile → identity /v1/users/me/accountant-profile (owner in person, N01)
GET /api/v1/plans · GET|POST /api/v1/plan-purchases · POST /api/v1/plan-purchases/{id}/checkout · POST /api/v1/plan-purchases/{id}/withdrawal → billing /v1/plans, /v1/plan-purchases[/{id}/checkout|withdrawal] (owner in person, V14, V31; flag `billing.withdrawal`, off: 404; `services/plans.ts`, test `test/plans.test.ts`)
GET /api/v1/me/tier · POST /api/v1/me/tier/upgrade|downgrade → identity /v1/users/me/tier[/upgrade|/downgrade] (owner in person, AC02)
GET|POST /api/v1/accountant/profile/acceptances · GET|POST /api/firm/v1/firm/acceptances → identity acceptances of the accountant documents (V46, below)
GET  /api/admin/system/versions → every service's public GET /version in parallel, with a drift flag (ADMIN; PV22)
GET  /api/admin/templates, GET /api/admin/templates/{name}/{locale}, POST .../test-send (ADMIN) → notification-service /v1/admin/templates*, with the admin's own token (X18; the test goes to the admin's own address, no address field)
GET  /api/admin/audit?staffId&permission&cursor&limit (ADMIN) → audit-service /v1/audit/admin, staff actions newest first (X18)
/api/admin/packs: GET, POST releases|uploads, POST {packId}/status, POST changes/{changeId}/approve|reject (ADMIN) → tax-engine /v1/admin/packs (CY07)
GET  /api/admin/plan-refunds · GET /api/admin/accounts/{accountId}/plan-purchases · POST .../plan-purchases/{id}/refund-payment {reference} (ADMIN: holders of `plans.refunds`) → billing /v1/admin/... with the admin's own token (V40)
GET  /version                    → this BFF's {service, version, commit, builtAt}, no session
GET  /metrics                    → Prometheus text, no session, outside /api, not routed by the ingress or Kong (OP01; section "Metrics")
POST /api/analytics/view {route} → Umami POST /api/send, server-side; 204 always (also when off), 400 for a non-template, 429 over the limit (OP03; section "Product analytics")

/api/firm/v1/today|triage|planner|reports/{name}|search|onboarding|clients/{id}/overview|clients/{id}/rail|me|firm → composed (section "Firm workspace")
/api/firm/v1/{records}[/{id}[/transitions|/history]|/bulk] → owning firm service (record pattern, AX13)
/api/firm/v1/accounting-profiles|accounting-settings|vat/... → accounting-service, tax-engine for names and dates (section "Accounting and VAT months")
/api/firm/v1/payroll/...     → accounting-service, tax-engine for names and dates (section "Payroll")
/api/firm/v1/corporate/... → accounting-service for the years, tax-engine for the layout and the checks (section "Company tax")
/api/firm/v1/books/... → accounting-service, document-service for a statement, tax-engine for tax categories (section "Books of client companies")
/api/firm/v1/billing-settings → billing /v1/settings (GET, PUT strict partial; AF40 pause on overdue, debit notice days)

GET  /api/v1/health · GET /api/v1/flags      → flags for the caller (anonymous allowed)
POST /api/v1/auth/login|callback|logout      → web sign-in (OIDC code flow)
POST /api/v1/auth/register · /api/v1/auth/verify-email · /api/v1/auth/password-reset/requests|confirm   (anonymous)
GET  /api/v1/me
GET  /api/v1/bootstrap                       → me, flags, firm member (firm me) and portal contact in one call (GQ06, `services/bootstrap.ts`, test `test/bootstrap.test.ts`); each part `ok | none | unavailable`, one failing part never fails the answer; 401 without a session
POST /api/v1/cases · GET /api/v1/cases · GET /api/v1/cases/{id}
GET  /api/v1/cases/{id}/interview            → next question(s) + progress; ?view=block for desktop pages
PUT  /api/v1/cases/{id}/answers/{key}        → save one answer; ?view=block for desktop pages
GET  /api/v1/cases/{id}/documents            → documents, merged with filing-service state
GET  /api/v1/cases/{id}/documents/required
PUT  /api/v1/cases/{id}/documents/{docId}/placement      → where the person puts a scanned document (TX21, filing-service)
GET  /api/v1/document-types · /api/firm/v1/document-types → the registry of document types (TX21, `services/documentTypes.ts`, `routes/documentTypes.ts`): kept in memory per country and version, ETag, `private, no-cache`; document-service's flag `documents.type_registry` decides, off: 404
POST /api/v1/cases/{id}/documents            → {documentId, uploadUrl}
GET  /api/v1/cases/{id}/documents/{docId}
POST /api/v1/cases/{id}/documents/{docId}/complete
DELETE /api/v1/cases/{id}/documents/{docId}
                                             → filing-service removes the values first (If-Match), then document-service; 200 {case} or 204 (J08)
GET  /api/v1/cases/{id}/documents/fields/{docType}       → fields, required flags and choice options of a type (J08)
GET  /api/v1/cases/{id}/documents/{docId}/values         → stored values of one document, no-store (J08)
GET  /api/v1/cases/{id}/documents/{docId}/pages/{n}.png   → page image, n is zero-based
GET  /api/v1/cases/{id}/proposals/{docId}    → extracted fields to check
POST /api/v1/cases/{id}/proposals/{docId}/confirm
POST /api/v1/cases/{id}/documents/{docId}/manual          → fields typed by hand
GET  /api/v1/cases/{id}/details              → filing details relayed; ?reveal=egn (owner only), no-store
PUT  /api/v1/cases/{id}/details              → save (If-Match); 400 relays errors[{field, code}], never values
GET  /api/v1/cases/{id}/missing              → what is still needed, each with a target {screen, key}
GET  /api/v1/cases/{id}/review               → result, cards, warnings (ack), verify, notIncluded (saved handoff outcome, J20), canPrepare, preparation
POST /api/v1/cases/{id}/prepare              → {acknowledged[]} + If-Match: transitions and submission, in order
POST /api/v1/cases/{id}/send-to-client       → If-Match: filing transition to awaiting_client_approval (PV11, accountant acting)
POST /api/v1/cases/{id}/approve              → If-Match: filing transition to approved (PV11, the client in person)
POST /api/v1/cases/{id}/send-back            → {note?} + If-Match: filing transition back to in_progress (PV11, in person)
GET  /api/v1/cases/{id}/preparations/{preparationId}/form.pdf   → streamed PDF; ?inline=1
```

Texts from packs (`LocalText`, CY19: language tag → text in the pack's languages) pass through as they arrive, the
client resolves them by its language: `services/finish.ts` `localTextOf` keeps every language whose text is a string
(outcome titles), `services/penalties.ts` the same for deadline titles; the BFF's own card titles are `bg` and `en`
LocalTexts. No BFF route picks a language.

The finish routes live in `routes/finish.ts` (controller), `services/finish.ts` and `services/prepare.ts`
(orchestration), `services/reviewBuilder.ts` and `services/editTargets.ts` (grouping, no arithmetic),
`clients/finishFiling.ts` and `clients/submission.ts` (upstream, behind interfaces). They need
`SUBMISSION_URL` (default `http://localhost:8089`). Rules: the review calls filing `/cases/{id}`,
`/computation`, `/missing` and submission `GET /v1/preparations?caseId=` (when submission is down the review
still opens, with no preparation); the three filing reads must agree on one version, else 409
`case_changed`. Prepare checks ERROR issues first (422 `computation_has_errors`), then the WARNING codes
(409 `warnings_not_acknowledged` with `codes`), and skips a transition the case already went through; the
idempotency key is `prepare-<caseId>-<version>`. The PDF route checks the preparation's `caseId` first
(404 `preparation_not_found`). No body, PDF byte or personal value is logged.

Client approval (PV11) lives in `routes/approval.ts` and `services/approval.ts`: each step is one filing transition
with the caller's token (the acting token while an accountant acts for a client, since the routes are under
`/api/v1/cases/`), the version from `If-Match` (missing or malformed: 400 `validation_failed`, nothing called) and, for
the send-back, the optional note (at most 500 characters, never logged). filing-service decides who may: an accountant
asking to approve or send back gets 403 `owner_in_person_required`, relayed. The answer is the case (`Case`, with
`statusNote` after a send-back). Prepare leaves a case `awaiting_client_approval` or `approved` in its status. Tests:
`test/finishApproval.test.ts`.
`Case` also carries `preparedBy`, `preparedAt` and `approvedAt` (N07) when filing-service sends them (`toCase`).

Document requests (N12) live in `routes/documentRequests.ts`, `services/documentRequests.ts`,
`clients/documentRequests.ts` and `schemas/documentRequests.ts` (dep `documentRequests` in `buildApp`):
`GET|POST /api/v1/cases/{id}/document-requests`, `POST .../{requestId}/items/{itemId}/dismiss`, `POST
.../{requestId}/cancel`, each one filing call with the caller's token (the acting token while acting, since they are
case routes). The body is checked with zod first (1 to 20 kinds, note at most 200 characters, reason code only; else 400
`validation_failed`, nothing called); refusals (`delegate_required`, `not_requester`, `owner_in_person_required`, ...)
are relayed; answers are `no-store`; notes are never logged. Tests: `test/documentRequests.test.ts`.

Deleting a draft return (V49): `DELETE /api/v1/cases/{id}` (`routes/caseDeletion.ts`, `services/caseDeletion.ts`,
`clients/caseDeletion.ts`, dep `caseDeletion`) passes `If-Match` to filing-service with the person's own token and answers
204; an acting session is refused by the acting hook (`ownerInPersonOnly` with the method DELETE, 403
`owner_in_person_required`). filing's 404, 403 and 409 codes are relayed, 503 `audit_unavailable` stays 503; the flag
`privacy.draft_delete` is filing's. Test `test/caseDeletion.test.ts`.

History, compare and restore (PV19) live in `routes/caseHistory.ts`, `services/caseHistory.ts`, `clients/caseHistory.ts`
and `schemas/caseHistory.ts` (dep `caseHistory` in `buildApp`): `GET /api/v1/cases/{id}/history`, `GET
.../versions/{from}/compare/{to}` (whole versions from 0, else 404 `version_not_found` without a call) and `POST
.../restore` (`{version}` only, else 400; `If-Match` passed on), each one filing call with the caller's token (acting
token while acting). Refusals (`nothing_to_restore`, `history_incomplete`, `case_changed`, `case_locked`, ...) are
relayed; answers are `no-store`; comparisons carry answers and amounts and are never logged. Tests:
`test/caseHistory.test.ts`.

Corrective returns (PV20) live in `routes/corrections.ts`, `services/corrections.ts`, `clients/corrections.ts` (dep
`corrections` in `buildApp`): `POST /api/v1/cases/{id}/corrections` (201, the new corrective case through `toCase`)
and `GET /api/v1/cases/{id}/correction` (the correction state with the rule pack's deadline phase, relayed), each one
filing call with the caller's token (acting token while acting), `no-store`. Refusals (`case_not_filed`,
`correction_already_open`, `not_latest_return`, 403 reasons) are relayed. `POST /api/v1/cases/{id}/mark-filed` ("I
have filed it", `If-Match` required) is one more step of the approval routes (target `filed`; `computation_missing`
and `owner_in_person_required` relayed). `Case` carries `kind`, `originalCaseId`, `originalVersion` (corrections only)
and `filedAt`; the home's case of the latest year skips an abandoned correction. Tests: `test/corrections.test.ts`,
`test/finishApproval.test.ts`.

Plans on offer, paid plans and withdrawal (V14, V31) live in `routes/plans.ts`, `services/plans.ts`, `clients/plans.ts`,
`schemas/plans.ts` and `models/plans.ts` (types are billing's generated ones; dep `plans` in `buildApp`):
`GET /api/v1/plans` (the catalogue: `key`, decimal `price`, `termDays`, `termsVersion`; empty while none is configured;
`takesPayment`, V31), `GET|POST /api/v1/plan-purchases` (a purchase carries `payment: {status: due|paid, paidAt?}` while
billing takes plan payments), `POST /api/v1/plan-purchases/{id}/checkout` (V31: the provider's hosted page `{amount,
checkoutUrl}`; card data never passes the BFF; billing's 409 `payment_not_due`, 404 and 503 `provider_unavailable` are
relayed) and `POST /api/v1/plan-purchases/{id}/withdrawal` (`{statementVersion, consumerName}`: the name in the statement,
letters, spaces, dots, apostrophes and hyphens up to 120, never logged), each one billing call with the
person's own token. The flag
`billing.withdrawal` is read per person at every call (off: 404 `not_found`, billing not asked); the routes are not case
routes, so the token is never an acting one, and a session that is acting for a client is refused anyway (403
`owner_in_person_required`, as billing refuses a delegated token; the acting hook answers it before the flag is read
and before billing, see `ownerInPersonOnly` in `models/delegation.ts`). The purchase body is checked first (both consent texts
or neither, no unknown field; else 400 `validation_failed`); the optional `termsVersion` (the plan's terms the person was
shown) and a UUID `Idempotency-Key` are passed on. Billing's refusals keep status and code: purchase 400 `unknown_plan`,
`unknown_version`, `required`, 409 `plan_terms_changed`; withdrawal 409 `withdrawal_period_over`, `withdrawal_right_ended`,
400 `unknown_version`, 404. The answers, prices and refund included (`PlanPurchase.termsVersion`, `performedAt`,
`withdrawal.refundStatus`, `refundPaidAt`), are billing's own (decimal strings, never recomputed here); `no-store`. Tests: `test/plans.test.ts`.

V42 adds, under the same flag and in-person rule: `GET /api/v1/plans/{key}/terms/{version}`, `GET
/api/v1/plan-purchases/{id}/confirmation`, `POST .../{id}/termination`, `GET /api/v1/plan-purchases/closing-check`, and
`taxYear`/`country` on a purchase. `GET /api/v1/auth/login?confirmation=<uuid>` returns to `/account?confirmation=<uuid>`
after sign-in (nothing but a UUID is taken).

Planned (phase M/N), not built, so the BFF does not serve them yet:

```
GET  /api/v1/home · POST /api/v1/cases/{id}/checkout
POST /api/v1/cases/{id}/approve · GET /api/v1/cases/{id}/filing-guide · POST /api/v1/cases/{id}/filing-receipt
GET  /api/v1/accountant/clients · POST /api/v1/accountant/clients/{clientId}/enter
POST /api/v1/network/invitations · POST /api/v1/network/grants · DELETE /api/v1/network/grants/{id}
POST /api/v1/estimate  (body may carry country; absent means BG at tax-engine)
GET  /api/v1/jurisdictions → tax-engine /v1/jurisdictions with the caller's token (CY17)
GET  /api/v1/jurisdictions/{country}/{year}/obligation-questions · POST .../obligations → tax-engine, the same (TX20)
GET  /api/v1/jurisdictions/{country}/{year}/advance-tax/layout · POST .../advance-tax → tax-engine advance-tax/layout, advance-tax/compute (TX23)
POST /api/v1/cases {country?, taxYear?} → filing; a missing one is the registry's default (CY09, CY17)
```

Home `returns` (G16): one `{ caseId, status, reason: { code, count? } }` per own return (corrections left out), from the
case list Home already reads (`services/homeReturns.ts`). `status` is the case status. Reason codes: `questions_open`,
`documents_missing` and `details_missing` (with `count`), `ready_to_review` (these four only for the latest return that is
`in_progress`, from the interview and `missing` Home reads), `sent_back` (a `statusNote`), and by status alone
`in_progress`, `review_pending`, `prepared_waiting`, `awaiting_approval`, `approved_to_file`, `filed`, `abandoned`. Codes only,
no text, no amounts. Not derivable today: "submitted outside the app" and a return waiting for the accountant (filing-service
has no such state). REST only. Tests: `test/home.test.ts`.

**Jurisdictions (CY17).** `GET /api/v1/jurisdictions` passes tax-engine's pack registry on unchanged, kept per caller (`sub`)
for `JURISDICTIONS_TTL_SECONDS` (30; 0 = off, `services/jurisdictions.ts`); a failed read is never kept and is 503
`engine_unavailable` (or 502 `upstream_error`). `POST /api/v1/cases` takes optional `country` (two letters, sent in capitals) and
`taxYear` (2020 to 2100) and sends only what the person named: the default is filing-service's, from the registry, so the BFF
never invents a year. Filing's 400 `jurisdiction_not_supported` / `tax_year_not_supported`, 409 `jurisdiction_not_open` and
503 `engine_unavailable` keep status and code. Every case the BFF serves (create, read, list) carries `jurisdiction` and the
BFF adds the pack's `languages` from the cached registry list when filing does not (best effort: a registry failure or a
case without a `jurisdiction` leaves the body as it came, and a case never fails because of it). The BFF never branches on a
country.

**My obligations (TX20).** `GET /api/v1/jurisdictions/{country}/{year}/obligation-questions` and `POST .../obligations` are
relays of tax-engine's routes of the same name with the person's own token (`services/obligations.ts`, `clients/obligations.ts`,
`routes/obligations.ts`). The answers are personal: the BFF checks only their shape (`schemas/obligations.ts`), stores and logs
nothing, and the answer is `no-store`. The POST is a pure calculation, so a failed call is repeated (`callJson` with
`retry: true`). The flag `portal.obligations` is tax-engine's to read; off, both are its 404 `not_found`. Tests:
`test/obligations.test.ts`.

**Advance tax of a person (TX23).** `GET .../{year}/advance-tax/layout` and `POST .../{year}/advance-tax` relay tax-engine's
`advance-tax/layout` and `advance-tax/compute` in the same way (`services`, `clients`, `routes` and `schemas` `advanceTax.ts`): only the
shape is checked, an unknown field is 400 so a payer's name cannot slip through, nothing is stored or logged, `no-store`. The flag
`portal.advance_tax` is tax-engine's to read. Tests: `test/advanceTax.test.ts`.

**Country wording (CY18).** `GET /api/v1/jurisdictions/{country}/{year}/ui` passes tax-engine's `GET /v1/{country}/{year}/ui` on
unchanged (`services/packUi.ts`, `clients/packUi.ts`): the `ui` messages of the pack (tax authority, personal number, form
numbers) by language, then key, asked with the caller's own token and not kept. A country or year that is not
`^[A-Z]{2}$` / four digits is 404 `jurisdiction_not_found` before the engine is asked; the engine's refusals keep status and code.

**Accountant documents (V46).** The accountant terms and the data processing addendum are accepted at the version the
person was shown: `acceptances: [{document, version}]` passes with the accountant profile submission and the tier upgrade,
and the two acceptance routes above relay identity's answer and codes (`terms_not_accepted`, `outdated_version`,
`unknown_document`, `partner_only`, `accountant_profile_not_found`). While the session acts for a client, all of these
routes are 403 `owner_in_person_required` before any call (`ownerInPersonOnly`, `models/delegation.ts`). No BFF route
creates a firm: that is identity's `POST /v1/firms`, called directly. Test `test/legalAcceptance.test.ts`.

**Powers of attorney, a private person's contract, the firm's details (V45, V44, V47).** Portal:
`/api/portal/v1/poas/{id}/approve|withdraw|copy` (flag `portal.journey`) and `/api/portal/v1/proposals/{id}/accept` (with
the information hash and the two early-start statements), `/contract`, `/withdrawal`. Firm: `/api/firm/v1/settings/legal-details`,
`/api/firm/v1/poas/{id}/text`, `/api/firm/v1/proposals/{id}/consumer-contract[/settlement]`; the public page body carries
`privacyUrl` and `privacyText`, and the public read passes `trader`, the privacy information and `vatRate`. A client never
learns of the firm's own AML hold: `services/firmHold.ts` turns `clearance_required` into `transition_not_allowed` on the
portal's write routes and drops the `practice.proposal.start_held` notice; `compliance.aml.clearance_ended.v1` is in no
stream. Tests `test/journey.test.ts`, `test/portalProposals.test.ts`, `test/firmConsumer.test.ts`.

## Token refresh

identity-service revokes a session when a rotated refresh token is presented again, so the BFF
renews an access token (within 60 s of expiry) exactly once per session, through
`SessionRefresher` (`src/sessionRefresh.ts`), used by `app.ts` (user sessions) and
`services/adminSession.ts` (admin sessions); never call `oidc.refresh` anywhere else.

- In process: one in-flight promise per session id; concurrent requests await it.
- Across replicas: a Redis lock per session (`SET NX PX 10 s`, compare-and-delete release; prod wiring
  in `server.ts`). The holder re-reads the session from the store first (someone may have refreshed
  already), renews, saves the new tokens and releases. Others poll the store (100 ms, cap 5 s) and use
  the stored session once its token is fresh; after the cap they try the lock once, else answer 503
  `session_refresh_busy` (the session stays).
- Only the lock holder decides a session is dead (it deletes the entry); waiters then read nothing and
  answer 401. Callers must continue with the session the refresher returns, not the one they read.
- Without Redis (tests, dev) only the in-process part runs. No token is logged.

## Phone app: bearer tokens (G10)

Decision (2026-12-17): the phone app signs in **directly at identity** as the public client `taxfiller-mobile`
(authorization code with PKCE S256 in the system browser, `taxfiller://auth/callback`), keeps the refresh token in the
platform keystore and calls this BFF with `Authorization: Bearer <access token>`. The BFF does not broker the phone's
sign-in: it has no session for it, so nothing in Redis, no cookie and no CSRF token; renewing and revoking are the app's
(identity rotates the refresh token and ends the session on reuse, D10). Brokering was rejected because the BFF would
then have to hand the phone a long-lived secret of its own (a session id in the keystore), which is the same exposure as
the refresh token with one more component to steal it from and no standard revocation.

- `bearerPolicy.ts`, used by the authentication hook in `app.ts`: a verified token is taken only when its `azp` is in
  `BEARER_CLIENT_IDS` (config, comma-separated, default `taxfiller-mobile`) and it has no `act`. The web app's tokens
  (`taxfiller-bff`) never leave the session store, the admin panel's belong to the admin API, an acting token is the
  BFF's own per session; all of them, and a token without `azp`, are 401 `invalid_token` as a bearer.
  `HttpOidcClient.verifyAccessToken` reports `clientId` (`azp`, `''` when absent) and `delegated` (`act` present).
- Everything else is the same as for a cookie session (issuer, audience, signature, expiry; downstream services decide
  on the same token), except CSRF, which does not apply without a cookie, and the routes marked "cookie sessions only"
  (acting for a client, the custodian switch: 409 `session_required`); the phone cannot act for a client yet.
- `POST /api/v1/auth/logout` is not the phone's sign-out: the app revokes its refresh token at identity
  (`/oauth2/revoke`), which removes the session.
- Tests: `test/bearerPolicy.test.ts` (policy, hook, `azp`/`act` read from a real signed token).

## Conventions

- zod 4: take ids, instants, whole numbers without a limit, addresses and maps of checked keys from `schemas/formats.ts`, not
  from zod's own `uuid`, `datetime`, `int`, `url` and `record`, which are stricter (the map: looser on `__proto__`) than what
  the BFF accepts. `test/schemas` pins what each exported schema accepts, refuses and changes (one valid sample per schema,
  snapshots written with zod 3.25.76): a new schema gets a sample there, and a changed snapshot is a changed contract.
- Security headers on every answer (`src/securityHeaders.ts`, P10): nosniff, `X-Frame-Options: DENY`, CSP `default-src 'none';
frame-ancestors 'none'` (PDFs and images: `frame-ancestors` only), no-referrer, Permissions-Policy, COOP same-origin,
  COEP require-corp, CORP same-site, HSTS when `COOKIE_SECURE`. Checked by `pnpm security:zap` (docs/security/scanning.md).
- Errors: RFC 9457 problem details with a stable `code`; the client maps codes
  to localized text. Never leak downstream messages.
- Idempotency: planned, not built. The BFF does not read an `Idempotency-Key` header yet.
  `POST /api/v1/cases` is naturally idempotent (one case per taxpayer and year).
- Concurrency: pass `If-Match: "<case version>"` through to filing-service. The case `version`
  is in the body; there is no ETag header. A stale version gets 409 `case_changed`, not 412;
  the UI reloads the step and says that someone else changed the return.
- Downstream calls (F10): every call goes through `src/clients/downstream.ts` (`downstreamFetch`; never a bare
  `fetch` in a client). Deadline of one call with its retries: 4 s default (a client may pass its own,
  `DOWNSTREAM_SERVICE_TIMEOUTS_MS` wins), response headers within 1 s. Retries (3 tries, exponential backoff with full
  jitter, 100 ms to 1 s) only for GET, HEAD, PUT, DELETE or a POST with an `Idempotency-Key`, and only for network
  errors, a connect timeout and 429/502/503/504; `Retry-After` is honoured up to 2 s (longer: the answer is returned),
  other 4xx and 500 never retried. A retry budget per service (5 at start, 0.1 earned per request) stops retries from
  amplifying an outage. A slow non-critical call (e.g. notifications count) still degrades to a partial response.
  No answer is 504 `upstream_timeout` (timeout) or 502 (`upstream_error` taxpayer routes, `upstream_unavailable` admin and
  firm routes), mapped by `upstreamFailure` in `routes/problem.ts` and the error handler.
- Trace: the incoming `traceparent` (or a new one) and `tracestate` and `X-Request-Id` go on every downstream
  attempt (new span id each; `src/traceContext.ts`, async context set in an `onRequest` hook); the caller's
  `Authorization` is passed as before. OpenTelemetry (C20, `src/telemetry.ts`): only when
  `OTEL_EXPORTER_OTLP_ENDPOINT` (or `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`) is set, `server.ts` starts a tracer that
  exports over OTLP/HTTP; each request gets a server span (route template, never the raw URL) and each downstream
  attempt a client span whose id is the one sent in `traceparent`. Spans carry no query string, header, body, user id
  or error message ([docs/engineering/tracing.md](../../docs/engineering/tracing.md)); tests: `test/telemetry.test.ts`. Log request id, route, status, duration, and for a retry only service,
  method, attempt and reason — never bodies, tokens or addresses. The request log keeps the path and drops the query
  (`src/logging/requestLog.ts`): it carries sign-in codes and what a person searched for.
- Backward compatibility: old mobile app versions live for months. Additive
  changes only within a version; the BFF absorbs downstream changes.

## Error reports (OP01)

Unexpected errors (the error handler's 500 and a crash through `uncaughtExceptionMonitor`) go to the self-hosted GlitchTip
([ADR 0005](../../docs/adr/0005-error-tracking.md), [deploy/platform/glitchtip](../../deploy/platform/glitchtip/README.md));
never 4xx, validation problems or 502/504 of a downstream service. Two switches: `ERROR_TRACKING_DSN` (empty by default:
`buildErrorReporter` in `src/errorReporting.ts` returns `NO_ERROR_REPORTER` and nothing is initialised) and the flag
`ops.error_reporting` (off), read through the flag client at every report. `services/errorReporting.ts` builds the event
field by field (route template, method, request id, error class, message, stack frames below `apps/bff/`; no URL, header,
cookie, body, user or breadcrumb), `services/errorScrubber.ts` masks message, tags and extras with the log patterns
(`deploy/platform/monitoring/log-patterns.json`, same semantics as `scripts/log-pii-patterns.mjs`) plus its own rules and
drops the event if anything still matches or scrubbing throws; `clients/errorTracker.ts` posts it to the store endpoint
(2 s timeout, dropped on failure; no `@sentry/node`, see the ADR). `report` never throws or rejects, and the error handler
does not wait for it. Tests: `test/errorReporting.test.ts`.

## Product analytics (OP03)

`POST /api/analytics/view` counts one opened screen by its **route template** in the self-hosted Umami
([deploy/platform/umami](../../deploy/platform/umami/README.md)). Signed in or out, no CSRF token (`ANONYMOUS_POSTS`).
The body is exactly `{route}`; `models/pageView.ts` `isRouteTemplate` accepts `/` and segments that are lower-case words
or placeholders (`[id]`, `[...rest]`, `:id`), at most 120 characters, no query, fragment, trailing `/` or route group: the
same rule as admin-service's `RouteTemplateFilter` (change both together). Anything else is 400 and nothing is sent.
Sent only when `UMAMI_URL` and a UUID `UMAMI_WEBSITE_ID` are set (`productAnalytics.ts`, else no sender at all), no
`DNT: 1` / `Sec-GPC: 1`, and the flag `ops.product_analytics` is on (read through the flag client per view); otherwise 204.
`clients/umami.ts` (every Umami API assumption, marked [verify]) posts website id, the app's host name, the template and a
fixed screen size, with a fixed User-Agent per device class (`phone`/`desktop` from the request's User-Agent, which is not
passed on); plain `fetch`, so no trace header, request id, cookie, token, address, referrer or language goes out. Limited
per session, user or address (`analytics-view` in the shared limiter); a failing flag client, limiter or Umami ends as 204
and nothing is logged (`bff_analytics_views_total{outcome=sent|failed|rate_limited}`). Tests: `test/analytics.test.ts`.

## Metrics (OP01)

`GET /metrics` (`routes/metrics.ts`) serves the Prometheus text of `metrics.ts` (client `@prometheus-io/client`; `prom-client`
is deprecated in its favour): the default process and Node.js metrics, `http_server_requests_seconds{method, uri, status}`
(the Micrometer name, so the shared RED alerts apply; SLO buckets 0.05 to 5 s) and `bff_downstream_requests_seconds{downstream,
outcome}` (one attempt of a call through `clients/downstream.ts`). `uri` is the Fastify route template
(`request.routeOptions.url`), `NOT_FOUND` when none matched, never the raw URL. `metricLabels.ts` mirrors libs/web
`MetricTagGuard`: an id-like literal segment becomes `{}`, any label value that looks like an e-mail address, a UUID or six
or more digits `redacted`; no user, firm, case or token is ever a label. `bff_analytics_views_total{outcome}` counts the
page views of OP03 (section "Product analytics"). The route has no session and lives outside `/api`;
the ingress and Kong route no `/metrics` (`scripts/kong-e2e.test.mjs`, `test/metrics.test.ts` read the route lists) and
`allow-scrape-bff` admits Prometheus alone. A failing collector is swallowed; a failed render answers 503 on the scrape only.
Tests: `test/metrics.test.ts`, `test/metricLabels.test.ts`.

## Client version (PV16)

`clientVersion.ts` (onRequest hook, registered when the flag service exists) compares `X-Client-Version`
with the minimum of `X-Client-Platform` (`ios`, `android`, `web`), read through the flag client from the
variant flags `client.min_version_<platform>` (server-side only, `client: false`; default `0.0.0`). Older is
**426** problem `client_update_required`. No header, an unparsable version or an unknown platform passes;
`/api/v1/health`, `/flags` and `/version` are exempt. The CORS preflight allows both headers. To raise a
minimum, override the flag in admin-service with one of the registry's `variants` (add the next version to
`flags/registry.yaml` first).

## Meetings on Today and the fee-change letter (AX12, AF36)

- **Today** (`FirmScreenService.today`): insights-service's `meetings` (today's meetings of the member: `meetingId`,
  `clientId?`, `start`, `end?`, `status`) become a `meetings` section next to the counts, each with `statusLabel` from the
  copy catalogue in the caller's language. No client name is added (the app names the client from its directory). The
  section is part of the insights call, so a slow insights-service names `meetings` in `partial`; an older one sends none
  and the section is empty. Planner items of kind `meeting` keep `startsAt`/`endsAt` and get `stateLabel` as before.
- **Today ordered by penalty risk** (AF42, `services/todayRisk.ts`): `my-jobs` is read with a page of 50 and a second part reads
  work-service's `GET /v1/deadlines?limit=100`; each deadline carries `riskScore` (computed by work-service from the pack's fine, only with its
  flag `firm.penalty_risk`, so no new flag here). A job takes the highest score among its deadlines; `my-jobs` is ordered by it, highest first,
  and cut to 10. A job with no score (no deadline, a fine the pack does not know shown as "not set", flag off, deadline beyond the first 100,
  or the deadlines read failing) counts as 0 and keeps work-service's order after the scored ones. The helper section `job-risk` and its
  `partial` name are removed from the answer; `my-jobs.count` is now the page read (up to 50), not at most 10. No amount is made up or hard-coded.
- **Fee-change letter** (practice-service, flag `firm.proposals`, `routes/firmFeeLetter.ts`): `GET /api/firm/v1/proposals/{id}/fee-letter`,
  `POST /api/firm/v1/proposals/{id}/fee-change` (`If-Match`, `{percent}` decimal text); portal (`routes/portalProposals.ts`):
  `GET /api/portal/v1/proposals/{id}/fee-letter` and `GET /api/portal/v1/fee-letters?client=` (the contact's own client
  groups only). The service decides permission, flag and the notice period (400 `notice_period` on `lines[i].from`);
  its answers come back unchanged. Money stays decimal text with its currency. Tests: `test/feeLetter.test.ts`.

## Tests

- Consumer contract tests (Q02, no Pact library and no broker: the contracts are the OpenAPI files in
  `contracts/openapi/`, and each service already proves it serves its own file). `test/contract/consumer/` records what
  the BFF relies on from each service and checks it against that service's file, read from disk at run time
  (`test/contract/serviceContract.ts` extends the `OpenApiContract` of `openapi.ts`):
  - **Requests.** `defineClientSuite` (`support.ts`) drives every public method of every service client in
    `src/clients` (and `HttpFilingClient`, `HttpDocumentClient`, `HttpOidcClient`) against a capturing `fetch` and checks
    the request: the operation exists (method and path template), query names and values, headers the operation does not
    list, content type, body against the request schema, the bearer token. The case tables name the operation each
    method must reach (`hits`), and a test compares the class's methods with the table, so a new method without a case
    fails; a method that makes no call says why (`noHop`). Clients that are not service hops (`errorTracker`, `umami`,
    `natsBus`, the stores) are out of scope.
  - **Answers.** The same call is fed the smallest (required properties only) and the fullest answer the contract
    allows, generated from its schema (`example.ts`), and must hand it back whole. `cannedAnswers.test.ts` checks the
    canned answers of the shared harnesses (`finishHarness`, `firmHarness`, `appHarness`, `documentsHarness`) against
    the contract; one that is meant to be malformed or opaque is marked in the table with the reason, and fails when it
    turns out valid. `minimalAnswers.test.ts` feeds the taxpayer routes (home, review, missing, details, prepare, approve)
    minimal and full upstream answers and requires an answer that `bff.yaml` lists, never a 500.
  - **Firm hops.** `FakeFirmUpstream` (`firmHarness.ts`) reports every call and explicit answer of every route test that
    uses it to `hops.ts`. Findings are listed in `hopBaseline.json` (reason each); an unlisted finding fails the test that
    caused it, and a listed one that its test file no longer produces fails too, so the list only shrinks. An answer
    with a field the contract does not name is a finding too: the service never sends it, so what reads it works in the tests
    only. The record routes relay the browser's body and `If-Match`/`Idempotency-Key`, so body schemas and missing required headers are not
    judged there. Running a single test with `-t` can report a listed entry of its file as gone: run the whole file.
  - **Fields the BFF reads.** `fieldReads.test.ts` lists where the BFF reads an answer property of the finish path and
    the sign-in token, and what the contract says (required, optional, undeclared); a property the contract does not
    promise needs a `handled` note and the test fails when it has become required. Value ranges the BFF narrows are pinned
    there as well (case statuses and currencies).
  - Known mismatches of the client suites would go in `clientBaseline.json` (same rule: reason each, may only shrink); it
    is empty today. The checker has tests of its own (`serviceContract.test.ts`).
    The client's expectations of the BFF are `test/contract/*Contract.test.ts` (the BFF's answers against `bff.yaml` and
    `bff-firm.yaml`).
- Session security tests: cookie flags, CSRF, session fixation, logout
  invalidation, idle and absolute timeouts (user and admin). `test/csrfRoutes.test.ts` walks the whole route
  table (every optional part wired) and fails when a POST, PUT, PATCH or DELETE route answers a live cookie
  session without `x-csrf-token` with anything but 403 `csrf_token_invalid`; the anonymous routes are an
  explicit list with reasons (a signed webhook would go there with its signature test). Review: P09,
  `docs/security/session-review-2026-12.md`.
- Acting-context tests: an accountant session can never reach a client without
  a successful exchange; switching clients drops the previous acting token.
- Resilience tests with downstream faults injected (timeouts, 5xx).
- Test levels (TP04d; counted by `scripts/test-inventory.mjs`): `app.inject` against the built app with in-memory fakes of
  the services is a **unit** test (no socket, no database). `test/integration/` holds the tests over real sockets: the built
  app listens on a port, the real OIDC and filing clients talk HTTP to fake identity and filing servers
  (`signInOverSockets.test.ts`: PKCE sign-in, cookie, CSRF, token renewal, logout, slow, failing and dropped upstream) and the
  SSE stream (`firmEventStream.test.ts`). `test/contract/` checks real answers of the built app, problem details
  included, against the response schemas of `contracts/openapi/bff.yaml` and `bff-firm.yaml` (`openapi.ts`: ajv over the
  YAML; taxpayer, admin, firm and portal). Known
  differences between a route and its contract are written as `it.fails` in `firmPortalContract.test.ts` (they turn into
  plain `it` when the contract is corrected). New route: add its success and problem answer to the matching contract test.

## Firm calendar (AF16)

`src/routes/calendar.ts`: `/api/firm/v1/calendar` (view: `from`, `to`, `scope`, `layers`) and `/calendar/meetings[/{id}[/cancel|/response]]`
pass to work-service with the member's token (it decides, and answers 404 while `firm.calendar` is off). The one anonymous
route is `POST /api/v1/calendar/rsvp`: the signed token from the mailed accept or decline link in the body, no session,
no CSRF token (listed in `ANONYMOUS_POSTS` and the CSRF test), no token upstream, rate limited per address (30 per 5
minutes). Tests: `test/firmCalendar.test.ts`.

## Legal texts (V08)

`GET /api/v1/legal` and `GET /api/v1/legal/{document}?lang=bg|en` (`routes/legal.ts`, `services/legal.ts`, `clients/legal.ts`):
public, no session, no token. Relays identity's V05 endpoints (`IDENTITY_INTERNAL_URL`), wraps the Markdown in JSON
(`document`, `language`, `version`, `effective`, `markdown`) and passes the ETag on. The service asks identity with the ETag it
holds, keeps the last good text per document and language (at most 64), answers 304 to a matching `If-None-Match`, and serves the
kept text when identity is down (502 only if it never had one). Test `test/legal.test.ts`.

## Help articles and support requests (OP08)

`routes/helpSupport.ts` (person) and `routes/adminHelpSupport.ts` (admin panel), `services/helpSupport.ts`,
`clients/helpSupport.ts`, `schemas/helpSupport.ts`; upstream admin-service (`ADMIN_URL`), always with the caller's own token.
`/api/v1/help/articles[/{slug}]` (signed in; `lang` defaults to the `Accept-Language` language) and
`/api/v1/support/requests[/{id}]` (GET, POST with CSRF) pass on; admin-service decides (owner = `sub`, in person) and answers 404
while the flag `support.help_center` is off. `/api/admin/help/articles*` need the area `help` and `/api/admin/support/requests*` the area
`support` in `services/adminAccess.ts` before the call (the staff roles holding `help.articles.write` and `support.inbox` in the
permission catalogue: ADMIN, and SUPPORT with ADMIN); the service
checks again. Only types and sizes are checked here. Messages are never logged. Test `test/helpSupport.test.ts`.

## Account and privacy routes (M13, M14)

`POST /api/v1/auth/logout` ends identity's session of that sign-in too (`AccountService.endSignIn`, by the `sid` the callback
keeps; tried a second time when identity does not answer or fails, a 4xx answer is final; the BFF session ends either way).
identity keeps single sign-on but refuses its browser session once that `sid` has ended, so the next "Sign in" on that browser
asks for the password (identity `SKILL.md`, `docs/security/session-review-2026-12.md`).

Accountant verification (N01): `routes/accountantProfile.ts` (deps `accountantProfile`) passes `GET|POST
/api/v1/accountant/profile` to identity with the person's own token (body `{displayName, registrationNumber?}`, strict,
trimmed, an empty number sent as null; nothing logged); `routes/adminAccountants.ts` (`admin.accountants`) serves the
queue (`users` area: SUPPORT, ADMIN) and the decisions (`users.roles` area: ADMIN; `reject` and `suspend` need a reason
from the closed list, else 400 `reason_required`). Client `clients/accountants.ts`, services `services/accountants.ts`,
test `test/accountants.test.ts`.

Account tier (AC02): `GET /api/v1/me` has `tier` read from the access token (`services/tierClaims.ts`: `accountant` only
when the token's own `tier` says so; an exchanged token, whose tier is in `act`, or a non-JWT reads `personal`), so it
changes at the next token refresh. `GET /api/v1/me/tier` reads it fresh from identity (`{tier, request, canDowngrade,
downgradeBlockedBy}`); `POST /api/v1/me/tier/upgrade` (the accountant profile body, as above) and `POST
/api/v1/me/tier/downgrade` (no body; identity's 409 `already_personal`, `downgrade_blocked_active_grants`,
`downgrade_blocked_firm_partner` passed on) need the CSRF header on a cookie session. Same route file, client and
service as N01; tests in `test/accountants.test.ts`.

Rule pack registry (CY07): `routes/adminPacks.ts` (deps `admin.packs`) over `services/adminPacks.ts` and
`clients/adminPacks.ts` (tax-engine, `TAX_ENGINE_URL`). The BFF checks the role (area `packs`: ADMIN) and the bodies
(`schemas/adminPacks.ts`), then calls with the admin's own token; tax-engine checks `admin.rulepacks.publish`, keeps the
four eyes (a second, different admin approves; the requester may withdraw) and writes the decision records. The upload
route takes a larger body (`UPLOAD_BODY_LIMIT`, a base64 zip of at most 768 KiB) and a 15 s timeout. Test
`test/adminPacks.test.ts`.

Paid-plan refunds (V40): `routes/adminRefunds.ts` (deps `admin.refunds`) over `services/adminRefunds.ts` and
`clients/adminRefunds.ts` (billing-service, `BILLING_URL`). The BFF checks the area `refunds` in `services/adminAccess.ts`
(the staff roles holding `plans.refunds`: ADMIN; SUPPORT and ANALYST get 403 `staff_role_required` before any call), the
ids (UUIDs), the page (`cursor`, `limit` 1-100, no other field) and the body (`schemas/adminRefunds.ts`: `reference` as
billing takes it, `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`, no other field; else 400 `validation_failed`), then calls with the
admin's own token; the POST needs the CSRF header like every admin write. billing checks `plans.refunds` again, records
the decision and keeps who recorded the payment (`act.sub`, else `sub`): the BFF records nothing itself. A recorded
payment answers 204 (the panel reads the lists again); billing's 4xx codes pass through (`no_refund_owed` 409,
`not_found` 404 also while `billing.withdrawal` is off), a 401 or 5xx (including `audit_unavailable`) is 502. Test
`test/adminRefunds.test.ts`.

Break-glass (PV13b): `routes/adminBreakGlass.ts` (deps `admin.breakGlass`) over `services/breakGlass.ts`. Roles are
checked from the catalogue bundles (`breakglass.request` SUPPORT, `breakglass.approve` ADMIN) before identity is called
with the staff member's own token; identity enforces four eyes, the windows and the second factor and writes the
decision records. Open exchanges the approved request for identity's 30-minute read-only token and keeps it in
`BreakGlassStore` (`clients/breakGlassStore.ts`, Redis `bffadmin:breakglass:<admin session id>`, expiring a minute after
the token) — never sent to the browser; the browser gets `{id, userId, ticket, reason, expiresAt}` for its banner. One
open session per admin session (409 `break_glass_already_open`). Reads (`cases`, `case`, `answers` = filing's pure-read
`GET /v1/cases/{id}/answers`, `documents`) go to filing with that token; no context is 404 `break_glass_not_open`, an expired one (or
a 401 from filing) is 410 `break_glass_expired` and is dropped. End drops the token first, then records the end at
identity (204 if identity says it had already run out). Test `test/breakGlass.test.ts` (stateful fake identity).

`routes/account.ts` (deps `account` in `buildApp`): `GET /api/v1/account/sessions`,
`DELETE /api/v1/account/sessions/:id` (also ends the BFF sessions of that identity session, matched on the `sid` the
callback keeps), `POST /api/v1/account/sessions/sign-out-everywhere` (also destroys every BFF session of the person, all
devices: the stores keep a per-person index, `SessionStore.sessionsOf`), `POST /api/v1/account/sessions/sign-out-others` (G17:
identity answers the ids that ended and their BFF sessions end at once; this one stays; answers `{ended: n}`),
`POST /api/v1/account/reauthentication` (G17: `{password}` passed on, never logged; makes this sign-in recent for 5 minutes,
which linking or unlinking Google, changing the password and asking for an e-mail change need),
`POST /api/v1/account/password` (G17a: strict `{newPassword}` 1 to 128 characters, passed on, never logged; identity's
`reauthentication_required`, `weak_password`, `no_password` pass through; the other devices' BFF sessions end, answers `{ended: n}`),
`POST /api/v1/account/email-change` (G17a: strict `{email}`, trimmed, at most 254; answers only `{status, expiresAt}`, the same
for a taken address; `same_email`, `too_many_requests` pass through; the address is never logged),
`POST /api/v1/account/email-change/confirm` (G17a: strict `{token}`, base64url up to 200 characters; ends the other devices'
BFF sessions, answers `{ended: n}`; `invalid_token`, `email_unavailable` pass through; test `test/accountChanges.test.ts`),
`GET /api/v1/account/email` (`{email}` from identity's `GET /v1/users/me`, nothing else of it, never logged; the withdrawal statement
shows it; test `test/accountEmail.test.ts`), `GET|PUT|DELETE /api/v1/account/phone`, `POST /api/v1/account/phone/code`, `POST /api/v1/account/phone/confirm` (AF21: the account's phone number
through identity's `/v1/users/me/phone*` with the caller's own token only; `PUT` takes strict `{number}` that must be E.164 (`+` and 7 to 15 digits)
and `confirm` strict `{code}` of exactly 6 digits, both refused with 400 before identity is called; answers are rebuilt from the known fields
(`number, verified, verifiedAt, codeExpiresAt`; `status, expiresAt, resendAfter`), anything else is a 502; identity's 404 (flag
`identity.phone_number` off), 403 `reauthentication_required` (the app asks for the password the way "Change e-mail" does), 429
`too_many_requests`/`too_many_attempts`, 400 `invalid_phone`/`same_phone`/`invalid_code` and 409 `no_pending_phone` pass through; the number and the code
are never logged; test `test/accountPhone.test.ts`),
`POST /api/v1/account/deletion` (`{password}`, or `{}` for an account without a password after
`POST /api/v1/account/deletion/reauthentication`, whose identity address is checked like the link address: issuer origin,
path `/login/google/confirm`; on 202 destroys every BFF session of the person; identity's codes `wrong_password`,
`reauthentication_required`, `too_many_attempts`, `owner_in_person_required` pass through) and
`GET /api/v1/account/export`. The export asks every service of `EXPORT_PARTS` (admin-service is the part `support`, V49) for `GET /v1/users/me/export` with the user's own
token, all at once, joins the answers (`services/accountExport.ts`, `accountExportShape.ts`) and sends one JSON
attachment `taxfiller-export-<date>.json`. All or nothing: any part failing is 502 `export_incomplete` with
`parts`, no file; a delegate is refused (403 `owner_in_person_required`); 3 per user and hour (429
`export_rate_limited`, `EXPORT_RATE_LIMIT`, `EXPORT_RATE_WINDOW_SECONDS`); `NOTIFICATION_URL` is the new
upstream. The export is audited by a log line with the user id; nothing of the file or the password is logged.
Test `test/account.test.ts`. Flow: [contracts/events/export.md](../../contracts/events/export.md).

**Sign-in methods (GS07).** `GET /api/v1/account/sign-in-methods`, `POST` and `DELETE`
`/api/v1/account/sign-in-methods/google` are passed on to identity's `/v1/users/me/sign-in-methods` with the user's
token (CSRF on the two changing ones); identity's codes (`not_allowed_for_staff`, `already_linked`, `not_linked`,
`last_sign_in_method`, 404 while Google is off) pass through. The `POST` answer is checked in `AccountService`: the
`url` must be on the origin of `IDENTITY_ISSUER` with the path `/login/google/link` (no credentials in it), else 502
`upstream_error` (no open redirect); only `url` and `expiresAt` are returned. The phone app sends an optional `AppReturn`
body (`{returnTo, state}`, `schemas/account.ts`) with this `POST` and with `POST /api/v1/account/deletion/reauthentication`;
the BFF checks its shape (400 `validation_failed`) and passes it on; identity decides whether the address is a registered
one of the app (400 `invalid_return_to`). Tests in `test/account.test.ts`.

**Consents (D15).** `GET` and `POST /api/v1/account/consents` are passed on to identity's `/v1/users/me/consents` with the
user's token (CSRF on the `POST`, body `{purpose, version, decision}` strict). The BFF adds `channel` from
`X-Client-Platform` (`ios`/`android`: `app`, anything else: `web`); the body cannot set it. `POST /api/v1/auth/register`
passes `acceptTerms` with the same channel and maps 400 `terms_not_accepted`. Consents are the owner's own, given in
person (V13): while the browser session acts for a client both routes answer 403 `owner_in_person_required` without
calling identity (the acting hook in `routes/delegation.ts`, paths in `ownerInPersonOnly`, `models/delegation.ts`),
because they carry the accountant's own token and identity would answer for the accountant. The app reads that 403 as
"hide the consents" and "no I agree, continue without". Tests in `test/consents.test.ts`.

`GET /api/v1/account/data-access?cursor=&limit=` (PV09, "who saw my data", dep `account.dataAccess`): relays
audit-service `GET /v1/audit/me` (`AUDIT_URL`, default `http://localhost:8090`) with the user's own token
(`services/dataAccess.ts`, `clients/dataAccess.ts`). Paging is validated here (`limit` 1 to 100, `cursor` up to 200
characters, nothing else; else 400 `validation_failed`); only the contract's fields are passed on, an item that does
not fit is dropped; audit-service's codes pass through, an outage is 502. Nothing is logged. Test
`test/dataAccess.test.ts`.

## Delegation and acting for a client (PV10)

`routes/delegation.ts` (dep `delegation` in `buildApp`: `DelegationService`, `ActingService`; client
`clients/delegation.ts` to `IDENTITY_INTERNAL_URL`). Client side: `GET /api/v1/delegations`,
`POST /api/v1/delegations/invitations`, `DELETE /api/v1/delegations/invitations/:id`, `DELETE /api/v1/delegations/:id`.
Accountant side: `POST /api/v1/delegations/invitations/accept` (`{code}` in the body), `GET /api/v1/clients` (active
grants held), `POST /api/v1/clients/:grantId/session` and `DELETE /api/v1/clients/:grantId/session`. All pass the
user's own token to identity-service, which decides; its codes pass through. An invitation's `countries` (AC05) are checked
for shape only; identity refuses a country it does not serve (`countries_invalid`), and the app names countries only while
`GET /api/v1/jurisdictions` lists two or more open ones (absent: `BG`). The custodian token exchange (AC05, identity flag
`identity.custodian_exchange`) is the client switch of the accountant workspace routes below (AC10).

Joining a firm: `POST /api/v1/firm-invitations/accept` (`{code}` in the body) passes to identity `POST /v1/invites/accept`
(`firm.join`; 404 `invitation_not_found`, 409 `already_member`). It is under `/api/v1`, not `/api/firm`, because the firm gate
needs `ws` and the person has none yet. On success a cookie session is renewed at once (`refreshNow` in `sessionRefresh.ts`:
the same single flight and lock as every refresh) so the new token carries `ws`; the answer is `{member, tokenRefreshed}`
(false for a bearer caller, who renews its own token, or when the renewal failed; the membership stands).

Joining a client portal: `POST /api/v1/portal-invitations/accept` (`{code}` in the body) passes to identity `POST
/v1/contact-invites/accept` (`firm.join`; 404 `invitation_not_found`, 409 `already_member`). The contact token is only issued
once practice-service has activated the access, so the route asks identity `GET /v1/users/me/firms` up to 8 times, a second
apart, then renews a cookie session as above. Answer `{firmId, ready, active, tokenRefreshed}`: `ready` false means accepted
but not open yet (renew later), `active` false that another firm is still the person's active one (switch with the route
below).

Workspace switcher (`services/workspaces.ts`, test `test/workspaces.test.ts`): `GET /api/v1/me/firms` (identity `GET
/v1/users/me/firms`, reduced to `{items: [{firmId, name, kind: firm|portal, active}]}`, deactivated memberships left out) and
`POST /api/v1/me/active-firm` (`{firmId}`, identity `POST /v1/users/me/active-firm`, 404 `firm_not_found`), after which a cookie
session is renewed (`sessionRenewer`) so the token carries `ws`/`ws_roles`; answer `{firmId, tokenRefreshed}`.

Portal home (AF51): `GET /api/portal/v1/home` ranks the to-dos in `services/portalHomeRank.ts` (overdue payment, approvals, powers of
attorney, requested uploads, proposals to sign, invitations, then other payments and meetings; earlier due date, then id) and answers
`todos`, `first`, `waiting`, `latest` (the firm's newest chat line, conversation-service, with the contact's token) and `partial`
(`pay`, `messages`) when a read failed. `filing` is in the contract but no service feeds it yet.

Portal access of a contact: `portal-access` is a firm record type (practice-service `/v1/portal-access`, the record routes
create, edit, transition `remove`/`reinvite`, delete) plus `POST /api/firm/v1/portal-access/{id}/invite` (practice `POST
/v1/portal-access/{id}/invite`, `If-Match`, no body). A 400 `validation_failed` is a contact without an address; 503
`identity_unavailable` (nothing sent) is passed on as 503, not turned into 502. The record carries the `invite` action only
for a member with `client.write` while the access is `invited`.

Document hand-off (flag `documents.qr_handoff`, off: both routes 404 `not_found`): `POST /api/v1/cases/{id}/handoff` (the case
is read with the caller's token) makes a 256-bit code kept as a SHA-256 in Redis (`bff:handoff:`) for `HANDOFF_TTL_SECONDS`
(300) and answers `{code, expiresAt, link}`; `POST /api/v1/handoff/redeem` (`{code}` in the body) takes it once (GETDEL) and
answers `{caseId}`. Unknown, used, run out, or made by another person: 404 `handoff_not_found`. Rate limited per person.

Broker CSV import (K19, flag `documents.broker_csv`, checked by document-service and filing-service for the taxpayer; off: 404):
`POST /api/v1/cases/{id}/documents/broker-csv` takes the raw `text/csv` body (at most 2 MiB, 413 `file_too_large` before
calling), reads the case's tax year from filing-service with the caller's token and relays to document-service
`POST /v1/imports/broker-csv` (`routes/brokerImport.ts`, `clients/brokerImport.ts`, 30 s); a 422 `broker_csv_invalid` keeps its
`issues` (row, column, code only). `GET /api/v1/documents/broker-csv/template` (public) relays the header-only CSV.
`POST /api/v1/cases/{id}/proposals/confirm-many` (`{documentIds}` 1 to 500, `If-Match` passed on) relays to filing-service.
Tests: `test/brokerImport.test.ts`.

"Acting as": opening a client exchanges the accountant's access token at identity's token endpoint (RFC 8693, as the
`CLIENT_ID` client, `delegation_id` = grant) for a 5-minute token with `sub` = client, `act.sub` = accountant. It is
kept in Redis under its own key `bff:acting:<session id>` (idle TTL of the session; deleted with the session), never
inside the session JSON (the refresher alone writes that) and never sent to the browser. A preHandler registered after
authentication swaps it in as `req.auth.token` on `/api/v1/cases...` routes only (case, documents, finish, prepare);
every other route keeps the accountant's own token. 30 s before its end it is exchanged again; a refusal (grant revoked
or ended: 403 `grant_expired`, 404 `grant_not_found`) drops the context and answers the refusal, a passing failure
(502, 503 `audit_unavailable`) keeps it. `GET /api/v1/me` shows `acting` (grant, client id, ends; no token). Cookie
sessions only (a bearer caller gets 409 `session_required`). Logged: user id and grant id when acting starts; never a
token or code. Test `test/delegation.test.ts`. No client screens yet (AC/N phases).

## Accountant workspaces (AC10)

`routes/accountantWorkspaces.ts` -> `services/accountantWorkspaces.ts` (`AccountantWorkspaceService`) -> clients
`clients/accountantWorkspaces.ts` (identity `GET /v1/workspaces[/{id}]`, billing `GET /v1/workspaces/{id}/slots`) and the
shared `ActingService`; dep `accountantWorkspaces` in `buildApp`; test `test/accountantWorkspaces.test.ts`.

- **Relation to the firm switcher.** `GET /api/v1/me/firms` + `POST /api/v1/me/active-firm` stay as they are: they choose
  which firm the next token names (`ws`, `ws_roles`), which is what `/api/firm` needs. `/api/v1/workspaces` reads the
  accountant's workspaces (own `solo` first, then firms; identity AC03) and works inside one with the caller's own token;
  it never changes the token's `ws`. Only the client switch changes which token the case routes use. A firm workspace's
  clients come through the same routes once identity offers firm custody (AC05 left it for later).
- **Directory**: `GET /api/v1/workspaces` (`{items: [{id, kind, name, roles, active}]}`, unknown kinds dropped) and
  `GET /api/v1/workspaces/{id}` (a malformed id 404 `workspace_not_found` without a call; identity's 404 passes).
- **Slots**: `GET /api/v1/workspaces/{id}/slots?season=&taxpayerId=` (strict query) to billing with the caller's own token,
  narrowed to `{season, used, limit, held?}`; billing's 404 while `accountant.slots` is off, `workspace_not_found` and
  `tier_required` pass through.
- **Managed clients** (flag `accountant.workspace_clients`, `client: true`; off: every client route, the switch included,
  404 `not_found` whatever was sent): `GET` / `POST /api/v1/workspaces/{id}/clients` (`{displayName, email?}`),
  `POST .../clients/{taxpayerId}/invite` (`{email}`), `POST .../clients/{taxpayerId}/archive|unarchive` (no body or `{}`),
  `GET .../clients/{taxpayerId}/export`. The bodies are checked (400), then `IdentityManagedClients` (AC06) calls
  identity-service's `/v1/workspaces/{id}/clients...` with the caller's own token through `callJson` (F10 wrapper; POSTs
  are not repeated) and narrows each answer to bff.yaml's `ManagedClient` (no address ever); identity's refusals
  (`workspace_not_found`, `client_not_found`, `permission_missing`, `tier_required`, `client_claimed`) pass through, a
  malformed answer or no answer is 502. The export is still 501 `not_implemented`: "Download my data" cannot be reused with
  a custodian token (`account.export` is owner-only) and the parts of a managed client's export are an open decision.
- **Claim** (AC06, public like registration, in `ANONYMOUS_POSTS`): `POST /api/v1/auth/client-claims/accept`
  (`{code, email, password, acceptTerms}`, strict; channel from `X-Client-Platform`) -> identity
  `POST /v1/client-claims/accept` (`ClientClaimService`); 201 `{status: "claimed"}` (no ids), identity's 404 (also its flag
  off) is `claim_not_found`, `account_exists`, `weak_password`, `terms_not_accepted`, `validation_failed` pass, anything else 502. Nothing of the body is logged.
- **Switch**: `POST .../clients/{taxpayerId}/switch` (no body or `{}`, cookie session only: 409 `session_required`) runs
  the AC05 exchange (`taxpayer_id`, `workspace_id`; `exchangeCustodian` of `HttpIdentityDelegationClient`) and keeps the
  token as the session's acting context (`ActingContext.custody = {workspaceId}`, `grantId` empty), so the PV10 preHandler
  sends it on `/api/v1/cases...` and renews it near its end with the custodian exchange; a refused renewal ends acting.
  Refusals: `not_found` -> 404 `client_not_found`; `workspace_mismatch`, `tier_required`, `permission_missing` -> 403;
  `invalid_request` (identity's flag off) -> 501 `not_implemented`; `temporarily_unavailable` -> 503 `audit_unavailable`.
  `Acting` (in `GET /api/v1/me` and the answer) now has `kind` (`grant` | `custody`), `workspaceId` and a nullable `grantId`.
  A switch replaces any acting context (one per session). Logged: the user id only.
- **Switch back**: `POST /api/v1/workspaces/switch-back` (no flag) drops the acting context whatever it acts under, 204 also
  when not acting. `DELETE /api/v1/clients/{grantId}/session` still ends only that grant's context.
- No client screens: AC11.

## Client approval by link (AC07)

Flag `accountant.client_approval_link`. Code: `routes/approvalLinks.ts`, `services/approvalLinks.ts`,
`clients/approvalLinks.ts`, `schemas/approvalLinks.ts`; test `test/approvalLinks.test.ts`.

- **Accountant** (custody session, under `/api/v1/cases/` so the case calls use the custodian token):
  `POST /api/v1/cases/:id/approval-link` reads the case (must be `awaiting_client_approval`, else 409
  `case_not_awaiting_approval`) and the preparation of that version, then asks identity with the person's **own** token
  (`session.accessToken`) to mail the link. Not in custody: 409 `custody_required`. `GET /api/v1/cases/:id/approval-links`
  shows the links of the case. The link token never reaches the BFF or the app.
- **Client page** (no session, in `ANONYMOUS_POSTS`, rate limited per address by `APPROVAL_LINK_RATE_LIMIT` per
  `APPROVAL_LINK_RATE_WINDOW_SECONDS`): `open`, `code` and `verify` under `/api/v1/approval-links/` take the link token
  in the body. A right code sets the approval token in cookie `tf_apl` (HttpOnly, Secure, `SameSite=Strict`, path
  `/api/v1/approval-links`, as long as the token lives); it is never in a body. `GET case` and `POST decision` send it to
  filing in `X-Approval-Token`. After a decision, or a 410, the cookie is cleared. Problems carry only `retryAfterSeconds`
  and `attemptsLeft` besides the code. Nothing of the token, code, reason or address is logged.
- The link page needs a browser (cookie); the phone app's bearer mode has no cookie, so a mail link is opened on the web.

## Firm workspace (AX13 slice A)

`/api/firm/v1` per [bff-firm.yaml](../../contracts/openapi/bff-firm.yaml) (dep `firm` in `buildApp`): `routes/firm.ts`
(screens, `me`, `firm`), `routes/firmRecords.ts` (record routes), `routes/firmContext.ts` (gate, caller),
`services/firmScreens.ts` + `services/fanOut.ts` (composition), `services/firmAccount.ts`, `services/firmClaims.ts`,
`services/records.ts` (`RecordProxy`, labels), `clients/records.ts` (one HTTP client for every firm service, base URLs
`PRACTICE_URL` ... `INSIGHTS_URL`, identity and document from their existing variables).

- **Roles** (`GET /api/firm/v1/roles`, `services/firmRoles.ts`, `models/firmRoles.ts`; 2026-12-22): every firm role of
  `@taxfiller/authz` `FIRM_ROLES` with its permissions and the coverage (`all`, `some`, `none`) of each permission group,
  labels by `Accept-Language`, `canChange` from the token's roles. No service call. A firm permission no group names
  lands in `other` (test/firmRoles.test.ts fails until it is placed). The change itself is the member record route
  (`PATCH /api/firm/v1/members/{id}`), decided by identity-service.
- **Gate.** After authentication and CSRF (the global hook: cookie sessions send `X-CSRF-Token` on changes, bearer
  tokens do not), `/api/firm/` needs a token with `ws` and a firm role in `ws_roles`; none, or only `contact`, is 404
  `not_found`; no session is 401. The claims are read from the access token on every request (`firmClaimsOf`), so a
  refreshed token's new firm counts at once. The member's own token goes to every service (never an acting token).
- **Member id** is the token `sub`: the id the firm services store for assignees and preparers and insights' `today/{memberId}`.
  `assignee=me` in a list becomes it. `GET /me` adds the permissions the `ws_roles` hold outright (`@taxfiller/authz`)
  and the firm from identity `/v1/firms/current` (identity refusing is the answer; identity down is `partial: [firm]`).
- **Screens** (`today`, `triage`, `planner`, `reports/{name}`, `search`, `clients/{id}/overview`) read their parts in
  parallel, each with `FIRM_SCREEN_TIMEOUT_MS` (2 s). A part that throws, times out or answers 401 or 5xx puts its
  section names in `partial` (the service and status are logged, never a body or id); a secondary part's 403 or 404
  leaves its section out; the main read's client errors (the client of an overview, the inbox, the report, the
  planner, the search) are the answer, passed on unchanged. Sections: today `my-work`, `waiting-for-review`, `risk`,
  `my-time`, `invoices` (insights counts), `my-jobs`, `my-triage`; triage `new`, `assigned-to-me`, `snoozed`; planner
  `items`, `capacity` (ISO week to its Monday); reports `rows`, `totals`; overview `group`, `entities`, `people`, `facts`,
  `jobs`, `requests`, `invoices`. Search maps insights hit types to record types and answers `{items, partial?}`.
- **Onboarding board** (`GET /api/firm/v1/onboarding`, `FirmScreenService.onboarding`, lists in `services/firmOnboarding.ts`):
  one page (100) each of `leads` (the main read: practice's 404 while `firm.crm` is off, or 403, is the answer),
  `prospects` (client groups `status=prospect`), `meetings`, `aml-files`, `proposals`, `intake-forms`, as labelled
  envelopes. The app joins them by client id into the stages. Tests: `firmScreens.test.ts` ("onboarding board").
- **Client rail** (AF50, `GET /api/firm/v1/clients/{id}/rail`, `services/firmRail.ts`, `FirmScreenService.clientRail`): one fan-out
  (2 s per call) for the at-a-glance rail beside every client tab: practice (client, assignment, engagements), compliance
  (AML file: status, rating = risk), billing (invoices) and work (jobs). The client read decides (404/403 unchanged); a failed
  part is named in `partial` (`assignment`, `aml`, `fee`, `owed`, `next`) and its fields are absent. Fee and money owed are
  decimal strings added in whole cents (BigInt) in the first currency met, never converted; `next` is the four open jobs
  (not `filed`/`invoiced`) by due date. Ids and keys only: the client names members from its directory. Tests: `firmScreens.test.ts` ("client rail").
- **Records.** Every `RecordType` goes to its owner (`RECORD_OWNERS`) under `/v1/<type>`; only the contract's list
  filters are passed; `If-Match` (`"7"`, `7`, `W/"7"`) and `Idempotency-Key` (UUID) are checked for shape and passed on,
  bodies as JSON or `application/merge-patch+json`. The answer keeps its status and body: problems unchanged
  (`record_changed` with `currentVersion`, `record_locked` with `lockReason`, deny reasons), 503 `audit_unavailable`
  stays; a service's 401 or 5xx is 502 `upstream_error`, no answer 502 `upstream_unavailable`. `ETag` is the service's,
  else the envelope `version`; a 201 gets `Location: /api/firm/v1/<type>/<id>`. Labels (`bg`, `en` by `Accept-Language`)
  come from `models/recordCopy.ts`, which covers every status of every service's state machine.
  E-mail copy (AX08 follow-up): `mail.status.*` (draft, scheduled, `send_check` "Check sending", sent, opened, replied, bounced) and
  `mail.action.*` (send, resend, `confirm_sent` "It was sent", `confirm_not_sent` "It was not sent"). `mail` is not yet a
  `RecordType` of `/api/firm/v1/{records}` (bff-firm.yaml), so no route serves e-mail records; the labels are ready for when it is.
  conversation-service's 409 `send_needs_check`, `send_in_progress`, `send_accepted` pass through like any problem. Test: `test/records.test.ts`.
- **Contract test.** `test/firmContract.test.ts` reads bff-firm.yaml and fails when a firm operation is not served or a
  served firm or portal route is not in the contract (nothing is pending since slice B). Other tests:
  `test/firmScreens.test.ts`, `test/firmRecords.test.ts`, `test/firmEvents.test.ts`, `test/portal.test.ts` (harness
  `test/firmHarness.ts`).

## Firm templates library (AF38)

`routes/firmTemplates.ts`, `schemas/firmTemplates.ts`, `services/firmTemplates.ts`: `/api/firm/v1/template-library`
(list, create, `fields`, `uses`, `seed`, `preview`, `{id}`, versions, archive, restore, render) and
`/api/firm/v1/jobs/{jobId}/templates/{templateId}/render|apply|draft-mail`, all passed to work-service with the
member's token (it decides; 404 while `firm.templates` is off). The prefix is not `/templates` because that is the
generic record route of conversation-service's message templates. `draft-mail` renders in work-service, reads the
job for its client, and creates a draft in conversation-service (`POST /v1/mail`); `400 not_a_message` for other kinds.
Test: `test/firmTemplates.test.ts`.

## Absence cover (AF05)

Flag `firm.absence_cover` is read by work-service and conversation-service, not by the BFF: it passes on what they answer.
`GET /api/firm/v1/hand-back` (`routes/handBack.ts`, `services/handBack.ts`) calls work-service's and conversation-service's
`GET /v1/hand-back` with the member's token and joins the two: `{summary: {from, to, coverId, taskIds, tasksDone,
tasksOpen, triageItemIds, threadIds, itemsDone, itemsOpen} | null, partial: ['work' | 'conversation']}`. A 404 (service or
flag off) is "nothing"; a failure or timeout is named in `partial` and counted as zero. `GET /api/portal/v1/away` is
conversation-service's `GET /v1/away` for the contact's own client (`chooseClient`, 404 for a client without access;
`{away: false}` while the flag is off). Ids and dates only: no name is looked up (no service has member names yet).
The record lists pass `coveredFor` (an account id, validated as a uuid) to the owner of jobs, tasks and triage items: the
work the system routed to the caller while covering for that colleague (the app's "Covering" page).
Tests: `test/handBack.test.ts`, `test/portal.test.ts` (away), `test/firmStore.test.ts` (coveredFor).

## Firm inbox tools (AF37)

Passed through to conversation-service with the member's token, no state of its own: `POST /triage-items/{id}/{command}`
(assign, wait, snooze, done, file, priority, to-task; `If-Match`, the body is the command's input; the service decides
`not_a_member`, 404 for `wait` while `firm.inbox_tools` is off), `GET`/`PUT /inbox/settings` (404 while off), the
`overdue=true` list filter and the `waiting` and `overdue` lists of the `triage` screen (empty when the tools are off).
`GET /api/firm/v1/triage?client=<uuid>` (UUID or 400) gives every list of the screen for one client group: the BFF
passes `client` to conversation-service's `GET /v1/triage-items` and the counts are the service's. One thread is read
with the generic `GET /api/firm/v1/threads/{id}` (the member's own token, a bad id is 404 before any call, the service's
404 for a restricted client, another firm's or a deleted thread comes back unchanged); the inbox deep link `?thread=`
uses it. Tests `firmScreens`, `firmRecords`.
Comments on `conversation:triage-item:{id}` (existing `/comments`) are the internal notes; canned replies are the
`templates` list with `kind=snippet`. Tests `firmRecords`, `firmScreens`, `firmWork`.

## Time tracking (AF24)

`routes/timeTracking.ts`: `GET /api/firm/v1/timer`, `POST /timer/start|pause|resume|stop`, `DELETE /timer`, `GET /time-settings`, `PUT /time-settings/rounding`,
`/members/{memberId}`, `/services/{serviceKey}`, passed to work-service with the member's token (flag `firm.time_tracking` there; its 404 comes back as it
is). The BFF checks the shapes (uuids, rates 0 to 10 000, rounding mode, note at most 200 characters) and nothing else: who may do what, and that a
cost rate is only sent to `firm.manage`, is work-service's. No rate is kept or logged here. Test `firmTimeTracking.test.ts`.

## Report export and weekly hours (AF36)

`GET /api/firm/v1/reports/{name}/export` (`from`, `to`, `client`, `member`, `delimiter` semicolon or comma, `decimal` point or comma) calls
insights-service with `accept: text/csv`; `callJson` keeps a `text/csv` answer as bytes (`UpstreamResponse.file`, so the byte order mark
survives) and the route sends it with the service's `Content-Disposition` and `Cache-Control: no-store`. A refusal comes back as the
service said it (403, 404 while `firm.reports` is off). `GET /api/firm/v1/capacity/settings` and `PUT .../default`, `PUT .../members/{id}`
pass to work-service with the member's token (body `{weeklyHours}`, 0 to 80). Test `firmReportsCapacity`.

**Planner (AF36 rest).** `GET /api/firm/v1/planner/week?week=2026-W51` (`report.read`) and `POST /api/firm/v1/planner/moves` (`firm.manage`, strict body
`{kind: job|task, id, memberId}`) pass to work-service (`routes/planner.ts`) with the member's token; work-service applies the record rules and answers
404 while `firm.reports` is off. Not the same route as `GET /api/firm/v1/planner` (insights-service's due dates). Test `firmReportsCapacity`.

## Recurring work (AF08)

Job templates are the record type `job-templates` (owner work-service, status labels `active` / `paused` in
`models/recordCopy.ts`) of the generic record routes. `POST /api/firm/v1/job-templates/generate` (`routes/recurringWork.ts`,
optional `asOf` ISO day, else 400) passes to work-service with the member's token; the service decides (`firm.manage`) and
answers 404 while `firm.recurring_work` is off. Due dates come from the rule pack's compliance calendar in work-service;
nothing about them is decided here. Test `recurringWork.test.ts`.

## Ready-made services, one-off work and registrations (TX15, TX16, TX19)

`routes/firmCatalogue.ts`, `services/firmCatalogue.ts`, `services/calendarTitles.ts`, `schemas/firmCatalogue.ts`:
`/api/firm/v1/service-catalogue` and one service of it (practice-service, flag `firm.service_catalogue`), a client's
`service-suggestions`, `job-templates/{id}/start` and `jobs/{id}/document-request` (work-service). Every call carries the
member's token; the services decide and their 404 (flag off) and 409 codes come back unchanged.

- `POST /service-catalogue/add` makes the chosen services in practice-service, then the job templates in work-service. The
  first step's refusal is the answer. When only the second fails the answer is 200 with `templates.status` `failed` (send
  the same request again; both services skip what exists) or `off` (404 of work-service). No price is ever set.
- `POST /deadlines/generate` (flag `firm.deadline_generation`) passes work-service's result on. The names of the rules and
  of the facts a condition asks come from tax-engine's calendar of the year (`calendarTitles.ts`); a name the pack does not
  hold is null, and `partial` says when tax-engine did not answer. The client never gets a raw key as the only text.
- `PUT /deadlines/decisions` (TX31) passes on that an entry does not apply this year, or takes it back.
- `routes/firmRegistrations.ts` (flag `firm.registrations`): the kinds and the follow-up jobs. The registrations are the
  record type `registrations` (owner work-service) of the generic record routes, filter `kind`, and part of a client export.

The three flags are `client: true`: the client hides the entries while they are off, the service still decides per firm.
Test: `test/firmCatalogue.test.ts`.

## Workflows page (AF52)

`GET /api/firm/v1/workflows` (`routes/firmServices.ts`, `services/workflows.ts`, `services/recordKindsCache.ts`), for every
member: `kinds` is every record type with its owning service. The lifecycles come from the services: each service of
`LIFECYCLE_SERVICES` (`models/recordKinds.ts`; every owner in `RECORD_OWNERS`: practice, work, conversation, document, billing, compliance, identity; AF52f) is asked for `GET /v1/record-kinds` with the member's
token, in parallel with the rules, and its answer is kept a minute (`RecordKindsCache`, only answers, never failures).
Such a kind is `origin: service`: its statuses in lifecycle order (initial first, `terminal` where no move leaves) labelled
in the caller's language, and `transitions` (`key`, `from`, `to`, `automatic` for the moves only the service makes). A
service that does not answer (or a kind it does not name) leaves only its own kinds `origin: unavailable` with no
statuses; the page is never failed for it. There is no BFF-side status table any more (`LISTED_STATUSES` is gone; every kind comes from its service, e.g. invites open, expired, accepted, cancelled). `RECORD_KIND_TYPES` maps each record type to the wire `type` the service names (`files`: `file`, `members`: `member`, `invites`: `invite`, `absences`: `absence`). `workflows.test.ts` checks `LIFECYCLE_SERVICES` is the set of owners.
`automations` is work-service's `GET /v1/automations?limit=100` with the member's token, reduced to ids and codes (`id`,
`name`, `on`, `event`, `afterDays`, `command`). A 403 from work-service is `access: forbidden` (no `automation.manage`),
no answer is `unavailable`; both keep the kinds. A 404 passes through. Tests `firmServices.test.ts`, `workflows.test.ts`,
`contract/firmPortalContract.test.ts`.

## Accounting and VAT months (TX15, TX17, flag `firm.accounting`)

`routes/firmAccounting.ts` (profiles, settings, entries) and `routes/firmVat.ts` (months), bodies in
`schemas/firmAccounting.ts`, calls in `services/vatCalls.ts`. accounting-service (`ACCOUNTING_URL`) decides every call with
the member's own token and answers 404 while the flag is off for the firm; the flag is `client: true` only so the app can
hide its links.

- **Passed on**: `accounting-profiles` (list, create, read, edit, transitions, history, `/{id}/on?date=`),
  `accounting-settings`, `vat/entries`, `vat/periods` with `transitions`, `history`, `view`, `entries/bulk`, `postings`,
  `imports`, `snapshots` and the file of a close (a download, never stored here). `If-Match` and `Idempotency-Key` go along.
  `accounting-profiles/{id}/erasure` is not served. Statuses get labels from `models/recordCopy.ts`.
- **From the rule pack** (tax-engine): `vat/layout?year=` (names of columns, document types and cells, so no screen holds
  them) and `vat/due/{YYYY-MM}` (`vatDue.ts`: the last day; null, never a guess, when the rules do not answer).
- **`vat/months?entity=`** (`vatMonths.ts`): the months of one company with the last day, the result and what blocks each.
  accounting-service has no amounts in its list, so the `view` of each month on the page is read: at most 12, 4 at a time.
  A month whose view fails keeps its state with `result: null`.
- **`vat/months/{YYYY-MM}`**: the month across the firm in a fixed number of calls, not one per client: the months, the
  active profiles (a registered company without a month is `periodId: null`) and the names. State only: amounts and
  findings would be a computation per company. At most 1,000 of each are read, then `truncated`.
- **`vat/periods/{id}/imports/preview`** (`vatImportPreview.ts`): tax-engine reads the package, and the BFF compares it with the
  company's entries by the service's rule for the same document. Nothing is stored; the declarant's name is dropped. Past
  10,000 entries `comparedAll` is false. The import itself is decided by accounting-service again.
- **Limits**: 1 to 4 files, 12 MiB as sent (413), `VAT_IMPORT_RATE_LIMIT` per member (429), 30 s for calls that compute.
- File contents, partner names, numbers and amounts are never logged. Tests: `firmAccounting.test.ts`, `firmVatScreens.test.ts`
  (answers checked against bff-firm.yaml).

## Payroll (TX18, flag `firm.payroll`, needs `firm.accounting`)

`routes/firmPayroll.ts`, bodies in `schemas/firmPayroll.ts`. accounting-service decides every call with the member's own token
(`accounting.payroll.read|write|close`) and answers 404 while a flag is off; `client: true` only hides links.

- **Passed on** under `/api/firm/v1/payroll`: `people` (with `transitions`), `contracts` (with `amendments`), `absences`,
  `civil-payments`, each with `history`; `runs` with `transitions`, `history`, `view`, `inputs`, `compute`, `payslips`, `declarations`,
  `comparison` and `snapshots`. `If-Match` and `Idempotency-Key` go along. The erasure of a person is not served.
- **From the rule pack** (tax-engine): `payroll/layout?year=` (names of pay items, absences, kinds of insured, fields of the
  declarations, days off) and `payroll/due/{YYYY-MM}` (last days of the declarations and payments; empty, never a guess).
- **`payroll/months?entity=`** (`services/payrollMonths.ts`): one employer's months with the totals and what blocks each; the view
  of each month on the page is read, at most 12. A month whose view fails keeps its state with `state: null`.
- **`payroll/months/{YYYY-MM}`**: the month across the firm, state only; an employer without a month is `runId: null`.
- **Privacy**: every answer is `no-store`; payslips, declarations, names and numbers are never logged or kept.
- Tests: `firmPayroll.test.ts` (answers checked against bff-firm.yaml). `deadlineDays.ts` and `entityNames.ts` are shared with VAT.

## Company tax (TX19, flag `firm.corporate_tax`)

`routes/firmCorporate.ts`, calls in `services/vatCalls.ts`, tests `firmCorporate.test.ts`.

- **Passed on** to accounting-service, which decides and answers 404 while a flag is off: `corporate/years` (list, open, read,
  edit, delete, `transitions`, `history`, `view`, `compute`, `carry`, `snapshots`). `If-Match` and `Idempotency-Key` go along.
- **From tax-engine, stored nowhere**: `corporate/layout?year=` (codes, names, articles, explanations) and `POST
corporate/{advances,withholding,size}?year=`. They need `firm.read` only and no flag: rule data and plain computations over what
  the member typed. A body may name no person; `ref` is a number the screen gives.
- A stored result spells a severity in lower case (accounting-service), a check in upper case (tax-engine).

## Books of client companies (TX29, flag `firm.bookkeeping`)

`routes/firmBooks.ts`, query shapes in `schemas/firmBooks.ts`, calls in `services/bookCalls.ts`. accounting-service decides every
call with the member's own token and answers 404 while its flag is off; `client: true` only lets the app hide its links.

- **Passed on** (`/v1/books/...`): `accounts` (and `start`), `entries` (and `/{id}/reversal`), `bank-movements` (view, suggestions,
  matches, undo, transitions), `assets` (and `/{id}/plan`), `months` and `years` (view, snapshots, transitions, history),
  `posting-rules`, `proposals`, `trial-balance`, `ledger`, `open-items`, `year-figures`. A record inside an answer (a movement's
  or a month's view, the drafts of a proposal) gets its labels too. Reasons, checklist points and `notChecked` come in both
  languages from the service. A refusal keeps its own members (`lockReason`, `account`, `missing`).
- **`bank-statements`** (`bookStatements.ts`): hands a statement over. The file has to be of kind `bank_statements`, of the same
  company and **reviewed by a person** (`reviewed` or `booked`); document-service reads it, and its movements go to
  accounting-service 1,000 at a time, with a key per part made from the caller's, so a retry adds nothing twice. A place counts over
  the whole file. Codes of its own: `not_a_statement`, `statement_other_company`, `statement_not_reviewed`,
  `statement_accounts_differ`, `statement_empty`. Movements typed by a client are not taken: there is no such route.
- **`chart?entity=`** (`bookMonths.ts`): every page of the accounts in one answer, at most 1,000, then `truncated`.
- **`companies/{entityId}/months/{YYYY-MM}`**: the month with its checklist, the VAT and the payroll month of the same period, and
  how many drafts and movements wait. `payrollVisible: false` when payroll is refused or did not answer: then nothing is said
  about it. A number that could not be read is null, never 0.
- **`firm-months/{YYYY-MM}`**: every company with an active profile, started or not, in seven lists whatever the number of
  clients. State and counts only, no amounts.
- **`asset-categories?year=`** (`bookCategories.ts`): the tax categories and their highest rates from tax-engine's
  `corporate/layout`; `known: false` when the pack has none or did not answer.
- Nothing of the books is cached or logged. Tests: `firmBooks.test.ts`, `firmBookScreens.test.ts` (answers checked against
  bff-firm.yaml).

## Firm event stream (AX13 slice B)

`GET /api/firm/v1/events` (`routes/firmEvents.ts`, `services/firmEvents.ts` `FirmEventHub`, `services/eventAccess.ts`,
`models/firmEvents.ts`, `clients/natsBus.ts`).

- **Source.** Each replica reads the streams `WORK`, `PRACTICE`, `CONVERSATION`, `COMPLIANCE`, `BILLING`, `MEMBERS` with
  an ordered (ephemeral) JetStream consumer, new messages only, so every replica sees every event for its own open
  streams. `FIRM_EVENT_TYPES` maps a subject to `{type, idField}` (`work.job.status_changed.v1` → `job.changed`,
  `jobId`); other subjects are dropped. A stream that does not exist yet is retried every 30 s; the BFF starts without
  NATS.
- **Frame.** `id: <occurredAt ms>-<eventId>` and `data: {"type","id"}`: nothing else of the payload leaves the BFF.
  Heartbeat `:hb` every 25 s, `retry: 3000`, `X-Accel-Buffering: no`. The stream ends at the token's `exp` (at most 15
  minutes) and when `identity.member.deactivated.v1` names the member; the client reconnects and its session refreshes
  the token.
- **Who gets an event (decided).** Only open streams of the event's `firmId`. When the payload has a `clientId`, the
  hub asks practice-service, which owns client access, `GET /v1/clients/{clientId}` with the member's own token: 2xx
  sends, anything else (404 for a restricted client, a timeout, 5xx) does not (fail closed). Answers are cached per
  member and client for `FIRM_EVENT_ACCESS_TTL_SECONDS` and dropped on `practice.client.access_changed.v1`. Events
  without a client (members, absences, timesheets, engagements) go to the whole firm: they carry an id only and the
  client re-reads through the services, which decide. Chosen over a BFF-side copy of `client_access` because practice
  already answers it, with restricted clients and partner rights, and a stream asks once per client per minute.
- **Resume.** The last 200 events per firm (5 minutes) are kept in memory; `Last-Event-ID` replays the later ones, each
  checked again. Ids order by time, so a reconnect to another replica works too.

Live chat (AF15): `conversation.message.received.v1`, `.message.sent.v1` and `.chat.read.v1` of the chat channel also
become `chat.changed` with the thread id (`CHAT_EVENT_SUBJECTS`, `chatEventOf` in `models/firmEvents.ts`; the hub takes
`subjects` and `eventsOf`). `GET|POST /api/firm/v1/clients/{id}/chat[/read]` (`routes/firmChat.ts`) pass to
conversation's `/v1/chat/state|read?client=` with the member's token.

Document requests per job (AF09): `POST /api/firm/v1/requests/:id/remind` (work `POST /v1/requests/{id}/remind`, the nudge;
the requests themselves are the generic record routes), `GET /api/portal/v1/requests` (work `GET /v1/portal/requests` with the
contact's token, `?client=` narrows to one client group the contact holds; 404 while `firm.document_requests` is off), and
`PortalService.upload` reads that list first to put the line's `kind` and `period` in the document-service call (nothing
added when the list does not answer or lacks the line: the file then goes to sort). Tests: `test/portal.test.ts`,
`test/firmParts.test.ts`.

## Client portal (AX13 slice B)

`/api/portal/v1` (dep `portal` in `buildApp`): `routes/portal.ts`, `routes/portalContext.ts` (gate),
`services/portal.ts`, `clients/portalAccessStore.ts`, `models/portal.ts`.

- **Gate.** After authentication and CSRF: a token with `ws` and `contact` in `ws_roles` (else 404) and at least one
  active portal access in that firm (else 404). Accesses come from a projection of `practice.portal.access_changed.v1`
  (durable consumer `bff-portal-access` on `PRACTICE`, shared by the replicas, from the start of the stream) kept in
  Redis (`bff:portal:<firm>:<account>`; ids and right codes only; an older redelivery never overwrites a newer state).
  The BFF uses it only to know the contact's client groups; every permission is decided by the service.
- **Calls** go with the contact's own token. `home` → billing `GET /v1/portal/invoices` (a `pay` to-do per issued, part
  paid or overdue invoice; billing down is `partial: [pay]`); `entities` → practice `GET /v1/entities?client=` per client
  group (narrowed to the access's entities; a refusal passes on); `requests/{id}/items/{itemId}/upload` → document
  `POST /v1/files` (`source: portal`, shared, this year in Europe/Sofia, request and item ids) answered as `UploadTarget`;
  `approvals/{id}` → work `POST /v1/approvals/{id}/answer` (`comment` → `question`, `If-Match` passed on); `invoices`,
  `invoices/{id}`, `invoices/{id}/pay` → billing `/v1/portal/invoices...` (`pay` → `/checkout`); AF40 (`routes/portalPayments.ts`):
  `payment-methods` (GET, POST strict `{clientId, kind}` with a client group the contact has, else 404 before billing;
  no card data is ever accepted), `payment-methods/{id}` (DELETE), `invoices/{id}/charges` (POST strict
  `{paymentMethodId}`, `Idempotency-Key` required, else 400) and `invoices/{id}/attempts` → billing
  `/v1/portal/payment-methods...` and `/v1/portal/invoices/{id}/charges|attempts`; `messages` → conversation
  `/v1/messages` (the client group's chat); `documents` → document `GET /v1/files?client=`; `account` → the contact id.
  `client` (query) names the client group when the contact has several (else 400 `client_required`; not theirs: 404).
  `Idempotency-Key` is passed on when sent, else a new one is made.
- **Completing an upload.** `requests/{id}/items/{itemId}/upload/complete` (body `{fileId}`, after the PUT) reads the file
  from document-service with the contact's token and refuses with 404 unless it is a `portal` upload of this contact
  (`uploadedBy` = token `sub`) for this client group, request and item; then it calls `POST /v1/files/{id}/complete`
  and passes the answer on. document-service publishes `document.received`; work-service files it against the item.
- **Entity switcher (AF27).** `home` and `invoices` take `client` and `entity` and keep only the records of that client
  group and entity (`services/portalView.ts`, a view filter: an invoice without an entity is the group's and stays; the
  page keeps billing's cursor, so it may hold fewer than `limit`); `documents` passes `entity` to document-service's
  `GET /v1/files`. No new access rule: the services have already decided what the contact may read.
- **Branding (AF27, flag `firm.portal_branding` in practice-service).** `GET /api/portal/v1/branding` (the token's firm)
  and, without a session for the invitation landing, `GET /api/v1/portal-branding/{firmId}` (`routes/portalBranding.ts`,
  registered in `app.ts` outside the portal gate; bff.yaml) call practice-service's tokenless
  `GET /v1/public/branding/{firmId}` and answer `PortalBranding`: the colour pair only when well formed and the text
  colour is one practice-service picks, the logo as a PNG or JPEG `data:` address, never SVG; 404 passes on. The firm sets
  it at `GET|PUT /api/firm/v1/branding` and `PUT|DELETE /api/firm/v1/branding/logo` (`routes/firmBranding.ts`, strict
  zod bodies, PNG/JPEG base64 only; practice-service decides `firm.read`/`firm.manage` and refuses `low_contrast`).
  Tests: `test/portalBranding.test.ts`.
- **Live chat (AF15, flag `firm.live_chat` in conversation-service).** `routes/portalChat.ts`: `GET /chat` and
  `POST /chat/read` (`client` as above) → conversation `/v1/chat/state|read` (`services/chatState.ts`, 404 passes on), and
  `GET /events`: the portal's server-sent events, the same frames and resume as the firm stream from a second
  `FirmEventHub` (`server.ts`) on the chat subjects only. `PortalChatAccess` sends an event only when its `clientId` is
  one of the contact's client groups, read from the access projection when the stream opens; a changed access takes
  effect at the next reconnect (at most the token's 15 minutes). Kong and the Ingress route `/api/portal/v1/events`
  like the firm stream. Tests: `test/liveChat.test.ts`, `test/integration/firmEventStream.test.ts`.
- **Questionnaire (AF57, flag `portal.questionnaire`, read per caller through the flag client; off: 404 `not_found`
  before any call).** `routes/questionnaire.ts`, `services/questionnaire.ts`, `models/questionnaire.ts` (dep
  `questionnaire`, registered after the firm and portal gates). Portal, her own token only: `POST /return/start` (filing
  `POST /v1/cases/firm-client` with the token's firm and her client group; `case_exists` answers 200 with that case; no
  country: tax-engine's registry default), `GET /return/progress`, `GET /return/interview` (`at` dropped when not a key),
  `PUT /return/answers/{key}` (`If-Match`), `GET /return/review` (answers by section with the year's pack texts from
  tax-engine; untitled without the pack) and `POST /return/submit`; her case is found in filing's `GET /v1/cases` by
  `firmId` and `firmClientId` (none: 404 `questionnaire_not_started`). filing-service decides the lock: 409
  `answers_locked` with `reason` passes on unchanged, as do 403s and `grant_required`. Firm:
  `GET /api/firm/v1/clients/{id}/questionnaire` reads the client (practice decides), its portal accounts, a live firm
  grant one of them gave (identity `held`), then her case only with the member's token exchanged under that grant (404
  `questionnaire_not_found` otherwise). No answer value is logged (`cache-control: no-store`). Start first gives the
  firm her grant for the year (identity `POST /v1/delegations/firm`, scopes `case:read`, `documents:read`,
  `filing:prepare`; `not_a_contact` is 404). Tests: `test/questionnaire.test.ts`.
- **Journey (AF59, flag `portal.journey`), news consent (AF56) and the Notifications page (AF61, flag
  `portal.notices_page`).** `routes/journey.ts`, `services/journey.ts`, `models/journey.ts`, `services/portalNotices.ts`
  (dep `journey`, after the portal gate; flags read per caller through the flag client, off: 404 before any call).
  `GET /journey` composes her questionnaire progress (only while `portal.questionnaire` is on for her), the proposals
  and powers of attorney sent to her: steps `questionnaire`, `documents`, `signatures`, `return`, `payment`; documents,
  return and payment are `unavailable` until work-service's return documents and the AF60 summary exist. `first` and
  `waiting` come from `portalHomeRank` (`questionnaire` ranks after `sign`); `firmDoing` from her case's submit and lock.
  `GET /poas` and `POST /poas/{id}/sign` (her tick, typed name and the `contentHash` she read, plus the BFF's address
  hash) and `GET|PUT /news-consent` pass to practice-service (`portal.self_signup` is practice's own for the consent).
  `GET /notifications` joins notification-service's sent list with the catalogue texts of the `contact` and the `account` audience in
  her language (`partial: [catalogue]` without them); `GET /notifications/catalogue` gives both in one list. Tests: `test/journey.test.ts`.
- **The return (AF58, flag `portal.return_documents`; AF60, flag `portal.return_summary`).** `routes/returnPortal.ts`,
  `services/returnPortal.ts`, `models/returnDocs.ts` (dep `returns`, after the portal gate), her own token throughout.
  `GET /return/documents` is work-service's portal requests narrowed to the return's (`kind: return`) of the client
  group; `POST /requests/{id}/items/{itemId}/dont-have|later|reopen` pass to work-service with `If-Match`;
  `POST .../ask` checks the line is in her requests and writes a chat message with `about: work:request_item:<id>`.
  `GET /return` joins her firm case, work-service's job (`/v1/portal/returns`), filing's plain summary and, once filed,
  tax-engine's payment details (`pay`) or the refund; `POST /return/approve` is filing's transition to `approved` (in
  person, `If-Match`), `POST /return/question` answers a waiting approval `question` and writes the chat message,
  `POST /return/paid` is filing's paid note. The home and the journey show open lines as `request_item` and lines that
  come later as `document_later` (last rank); the journey's documents, return and payment steps come from these reads
  (`services/journeyReturn.ts`). Firm: `POST /api/firm/v1/requests/{id}/items/{itemId}/accept|reject|reopen`
  (`routes/firmRequestLines.ts`). Live updates (`models/firmEvents.ts`): `work.request.item_changed.v1` →
  `request.changed` (firm and portal streams), `practice.client.self_signed_up.v1` → `lead.changed`,
  `case.answers_changed` → `questionnaire.changed` with the case id (the event names no client group). Tests:
  `test/returnPortal.test.ts`.
- **Public page (AF56, bff.yaml).** `routes/publicPage.ts`, `services/publicPage.ts`, `models/publicPage.ts` (dep
  `publicPages`): `GET /api/v1/firms/{slug}` (practice's tokenless read field by field, 60 a minute per browser
  address, `public, max-age=60`), `POST /api/v1/firms/{slug}/sign-up` (anonymous and CSRF-exempt by pattern in
  `appHooks.ts`; identity `POST /v1/users` with the page as `origin`, the typed name, the news tick, `acceptTerms` and
  `X-Client-Ip`; the same 202 for every address; 5 per 10 minutes per browser address, 3 a day per typed address, over
  it the same 202 and nothing sent) and `POST /api/v1/firms/{slug}/join` (signed in; identity `POST /v1/firm-self-joins`).
  practice-service decides `portal.public_page` and `signUpOpen` (`portal.self_signup`) for the firm. Firm side
  (`routes/firmPublicPage.ts`): `GET|PUT /api/firm/v1/settings/public-page` and
  `POST /api/firm/v1/clients/{id}/individual-proposal` pass to practice-service. A tokenless call sends no
  `authorization` header (`clients/http.ts`). Tests: `test/publicPage.test.ts`, `test/journey.test.ts`.
- **Client address (`req.ip`).** `TRUST_PROXY` (`src/trustProxy.ts`, `config.ts`) is `false`, a hop count 1 to 5 or a list
  of proxy addresses and CIDR ranges; the cluster sets the pod network `10.42.0.0/16` (ingress-nginx and Kong), so the
  client is the right-most `X-Forwarded-For` address outside it and an address she writes in front is never chosen.
  `true` is refused with `NODE_ENV=production`. Every per-address limit and every `X-Client-Ip` to identity (sign-up,
  the firm page's sign-up, password reset) use `req.ip`. Tests: `test/trustProxy.test.ts`, `test/app.test.ts`,
  `test/publicPage.test.ts`; deploy/README.md says what to verify on a running cluster.
- **Not offered yet** (501 `not_implemented`): meetings, colleagues, changes.
  No service has a contact operation for them; the home's other to-do kinds wait for the same.

## A person's own notifications (O06)

**E-mail per category (U11).** `GET` and `PUT /api/v1/notifications/email-preferences` (person routes only, not under `/api/firm`) pass to
notification-service `/v1/email-preferences` with the caller's own token; the body is `{settings: [{category, enabled}]}` (1 to 8,
strict zod in `schemas/emailPreferences.ts`, a malformed one is 400 before the service). The service's 404 (flag
`notifications.email_unsubscribe` off, a server-side flag the client never sees) and its 400 `setting_locked`/`unknown_category` are relayed
unchanged. The one-click unsubscribe link of the `List-Unsubscribe` header is served by notification-service itself (`/v1/email/unsubscribe/{token}`, Kong route `email-unsubscribe`).
Tests: `test/notificationsAccount.test.ts`, `test/contract/emailPreferencesContract.test.ts`.

**Unsubscribe page (U11, `routes/emailUnsubscribe.ts`).** The app's page `/email/unsubscribe?token=` calls `POST /api/v1/email/unsubscribe/view`
(names the category, changes nothing; upstream `GET /v1/email/unsubscribe/{token}`) and `POST /api/v1/email/unsubscribe` (stops it; upstream
`POST`). Anonymous like `/calendar/rsvp`: no session, no CSRF token (`ANONYMOUS_POSTS`), no token upstream; the token travels in the body
(strict zod, `^[A-Za-z0-9_.-]{1,256}$`, so it is safe as a path segment), 30 tries per 5 minutes per address (429 with `Retry-After`). The
service's 400 `invalid_token` and 404 (flag off) are relayed, no answer is 502. Tests: `test/emailUnsubscribe.test.ts` (answers checked
against bff.yaml).

**Text settings (AF21).** `GET|PUT /api/v1/notifications/preferences/texts` (person routes only) pass to notification-service
`/v1/notifications/preferences/texts` with the caller's own token; the body is strict `{viberOptIn?, stopped?}` with at least one (zod in
`schemas/textPreferences.ts`; anything else, a number included, is 400 before the service). The service's 404, 409 `no_phone` and the 503
`address_unavailable` / `text_settings_unavailable` are relayed unchanged (`routes/problem.ts` `UNAVAILABLE_CODES`). The number never passes here:
notification-service asks identity for it with the same token. Test: `test/notificationsAccount.test.ts`.

`/api/v1/notifications/preferences` (GET, PUT), `/devices` (GET, POST), `/devices/{id}` (DELETE), `/inbox` (GET) and
`/inbox/{id}/read` (POST): the same pass-through as the firm's `/api/firm/v1/notifications/...` (`routes/notificationRoutes.ts`,
shared), but open to any signed-in person with no firm gate: the caller's own token goes to notification-service, which answers for
the caller only (`account.manage` on SELF). The inbox answer is relayed as it is, so an item's `audience` (`team`, `clients` or `all`, AF45: the firm Updates tab) and `path` reach the client unchanged (`test/firmServices.test.ts`). 401 without a session; writes need the CSRF token like every cookie-session write;
the body is checked here (`schemas/firm.ts`: `PreferencesBody` with quiet hours, the daily digest (`digest: {enabled, hour}`) and `reset: true` per switch, `DeviceBody`); a refusal
of the service (locked key, wrong channel, `invalid_device_token`) is relayed unchanged; no answer is 502. Wired as `deps.notifications`
(a `RecordProxy`). The token of a device is sent through and never stored or logged here. Tests: `notificationsAccount.test.ts`.

**Controls and firm defaults (AF20).** `/controls` (GET), `/controls/urgent-only` (PUT), `/controls/mutes` (PUT) and `/controls/mutes/{kind}/{sourceId}` (DELETE) exist under both bases; a mute names a client group or a conversation by uuid only (`MuteBody`, strict: no name, no text). `/api/firm/v1/notifications/firm-defaults` (GET `firm.read`, PUT `firm.manage`, firm path only; notification-service checks the permission and the firm is the token's `ws`). The flags `firm.notifications` and `notifications.digest` decide in the service, not here. Tests: `notificationControls.test.ts`.

## Document store routes (AF11)

`routes/firmStore.ts` (registered from `firmParts.ts`): `POST /api/firm/v1/files/visits` (the member's last-visit marker of a client and entity), `POST /files/{id}/restore` (`If-Match`), `GET|POST /files/{id}/versions`, `POST /files/{id}/versions/{n}/complete`, and the downloads `GET /files/{id}/content` and `/files/{id}/versions/{n}/content`. All are passed through to document-service with the member's token; the service decides, writes the decision record and its problems come back unchanged. A download is the one place the BFF passes bytes: `clients/http.ts` returns `application/pdf`, `image/jpeg` and `image/png` answers as a `file` (like the CSV of a report) and the route sends them as `attachment`, `Cache-Control: private, no-store`, `nosniff`. The file list takes the extra filters `period` (`YYYY-MM` or `YYYY`), `docStatus`, `source` and `new=true`. Tests: `firmStore.test.ts`. Papers with special data (TX21): `?show=special` is passed on for `GET /files/{id}`, `/content` and `/versions/{n}/content` (any other value is 400); document-service answers 428, 403 or 503 and the BFF relays it unchanged.

## Data protection routes (AF28)

`routes/dataProtection.ts`, `services/clientExport.ts`, `services/offboarding.ts`. `POST /api/firm/v1/clients/{id}/exports`
(`{purpose: export|handover}`) opens an export at document-service (which decides `client.offboard`, partners, and the
flag `firm.data_protection`: off 404), then reads the client group's records with the partner's own token from the list
routes that take `client` (practice: the client, entities, contacts, facts, assignments, engagements, proposals, poas,
intake forms, portal access, related people; work: jobs, tasks, deadlines, requests, meetings, NRA letters, approvals;
billing: invoices, payments, extra work; conversation: threads, the chat, firm e-mails, triage items), 100 a page up to
100 pages, one service at a time, and PUTs one part per service; a list whose module is off (404) is named in the
part's `unavailable`. All or nothing: a failure cancels the export (`DELETE`) and answers 502 `export_incomplete` with
`parts`, more than 10 000 records in one list 422 `export_too_large`; otherwise it asks for the build (202). Every read
is the service's own decision record with the client's id, so the export itself shows in the client's access log.
`GET /clients/{id}/exports`, `POST /client-exports/{id}/link` (a 15-minute signed link, recorded) and
`GET /clients/{id}/offboarding` (the checklist: the client from practice, its exports, open jobs and tasks from work,
portal access not removed from practice; a service that does not answer is in `partial`) complete it. The access-log
route passes `clientId` and (AF04) `actorId`, `permission`, `result` (`allow`/`deny`), `from` and `to` (ISO instants),
checked by the schema (`AccessLogQuery`) and answered by audit-service over the whole log; nothing else is passed on
(`firmServices.test.ts`). The BFF reads no flag and keeps nothing; logs carry ids and counts only. Tests:
`dataProtection.test.ts`.

Firm-wide export of every client's files (AF27, `routes/firmExports.ts`, flags `firm.files` and `firm.firm_export`, decided by document-service: off, 404): `POST /api/firm/v1/firm-exports` (start, 202; 409 `export_running` with the running one's `exportId`), `GET /firm-exports` (last 20), `GET /firm-exports/{id}` (progress: `clientsDone` of `clientsTotal`, `clientsLeftOut`, `failure`) and `POST /firm-exports/{id}/link` (15-minute signed link, recorded). Pure forwarding with the member's own token: document-service decides `client.offboard` (partners, else 403) and builds in the background; 403, 404 and 409 problem answers are relayed unchanged, no answer is 502 `upstream_unavailable`. The BFF reads no flag and keeps nothing. Tests: `firmExports.test.ts` (checked against document.yaml by the Q02 hop checks, no baseline entries).

Retention and deletion per entity (`services/entityRetention.ts`): `GET /clients/{id}/retention` (document-service's
settings, which decide flag and partner first, joined with the client's entities from practice, first 100; practice not
answering is `partial`), `PUT /clients/{id}/entities/{entityId}/retention` (zod-bounded `{closedOn, keepYears 0-100,
legalHold}` with the client id and `If-Match` passed on), `POST /clients/{id}/entities/{entityId}/erasures` (`{dryRun}`,
default true: always document-service's dry run first, then the entity's jobs and tasks from work with `entity`; the
dry run gains `openWork`, `open_work` in `blockers` and `partial: [work]`; a real run is 409 `open_work` while anything is
open, 503 `work_unavailable` when work does not answer, otherwise document-service's run) and `GET .../erasures`.
Tests: `entityRetention.test.ts`.

## Booking routes (AF17)

`routes/booking.ts`: firm `GET|PUT /api/firm/v1/booking/settings` and `PUT /booking/hours/{memberId}` (zod-bounded bodies, passed to work-service with the member's token), and portal `GET /api/portal/v1/booking/slots`, `GET|POST /booking/meetings`, `POST /booking/meetings/{id}/reschedule` and `/cancel`. The portal routes pick the client with `chooseClient` (`client` query or body field, mapped to `clientId`) and call work-service with the contact's own token; work-service answers 404 while `firm.booking` or `firm.calendar` is off. The older `/api/portal/v1/meetings` routes stay 501. Tests: `booking.test.ts`.

## Bank statement and bookkeeping bridges (AF41 firm slice, `routes/firmBridges.ts`)

- Four routes under `/api/firm/v1`, passed to document-service with the member's token (`bff-document`, no new call
  edge): `GET /files/{id}/statement`, `GET /files/{id}/statement/export?delimiter=`, `GET /bookkeeping/files-index?client=&entity=&year=&delimiter=`
  and `POST /bookkeeping/saft-readiness`. The service decides `client.read`, the flags `firm.bank_import` and
  `firm.bookkeeping_bridges` (404 while off) and writes the decision record; its problems come back unchanged.
- The BFF bounds the request (ids, `delimiter` comma or semicolon, year 2000 to 2100, a strict SAF-T body with decimal
  strings) and drops other query parameters. CSV answers are sent as attachments with `Cache-Control: private, no-store`;
  the `X-Export-Layout` header is not forwarded (the layout is in the file's header row). Nothing of a statement or of the
  facts is logged. Contract: `contracts/openapi/bff-firm.yaml`. Tests: `test/firmBridges.test.ts`.
- Journal import (AF41, `routes/firmJournal.ts`, `services/firmJournal.ts`, flag `firm.journal_import` decided by
  document-service: 404 while off): `GET`/`PUT /bookkeeping/account-mapping?client=&entity=` (the `ETag` goes back as it
  came; `If-Match` is optional on a first save and passed on as read, a 409 `record_changed` with `currentVersion` or 428
  comes back unchanged), `POST`/`GET /bookkeeping/journal-imports`, `GET`/`DELETE .../{importId}`, `GET .../lines`
  (limit up to 500) and `POST .../confirm`. The upload is the raw `text/csv` body: a `text/csv` content-type parser reads
  it as bytes (`RecordCall.raw`, sent as it came; the BFF never parses or logs it), at most 5 MiB (413 `file_too_large`
  before any call), another type is 415 `unsupported_content_type`; only this route has these two codes (route config
  `uploadRefusals`, read by the error handler in `appHooks.ts`): on every other route a body past 1 MiB or of a type no parser reads
  is the same status with `malformed_request`, as before AF41 (test `test/bodyErrors.test.ts`). The preview call has a 30 s
  deadline. 409 codes (`mapping_changed`, `mapping_incomplete` with `unmappedAccounts`, `already_confirmed`,
  `already_imported`, `import_confirmed`), 422 `journal_invalid` with `issues` and every 404 are the service's, unchanged.
  Tests: `test/firmJournal.test.ts`.
- The entity's size class and its date (`sizeClass`, `sizeClassAsOf`, practice `EntityData`, AF41) need no BFF code: the
  record routes pass an entity's `data` to practice-service and back as it is, refusals included
  (`test/firmRecords.test.ts`, "an entity size class").

## Invoices, notes and the firm's details (V50, `routes/firmParts.ts`)

`POST /api/firm/v1/invoices/{id}/credit-notes` and `/debit-notes` pass to billing-service with the member's token;
`If-Match` and `Idempotency-Key` are required, the body's shape is checked (`schemas/firm.ts`) and billing decides the
rest. `PUT /billing-settings` also takes `issuer`, `vatRegistered` and `noVatReason`. Issuing is the generic transition
(`input.recipient`, `input.taxEventDate`). Money owed in the client rail is total less `credited` less paid, and a credit
note is never a `pay` to-do. Refusals come back unchanged. Tests: `firmParts.test.ts`.

## Bank matches (AF41d, `routes/firmStatementMatching.ts`)

- Seven routes under `/api/firm/v1`, passed to billing-service with the member's token (no new call edge):
  `GET|PUT /statement-matching/settings` (`{ ownClientId: uuid|null }`), `GET /statement-imports?status=`,
  `POST /statement-imports/{id}/proposals`, `GET /statement-matches?document=&status=`, `POST /statement-matches/{id}/confirm`
  (optional `{ invoiceId }`, which an ambiguous match needs) and `POST /statement-matches/{id}/reject`. Billing decides
  the permission (`invoice.read`, `invoice.issue`, `firm.manage` for the settings) and its flag `billing.statement_matching`
  (404 while off); its problems (400 `validation_failed`/`not_candidate`, 409, 422 `overpayment`) come back unchanged.
- The BFF bounds ids, enums and strict bodies and drops other query parameters. `503 document_unavailable` is relayed with
  its code (added to the relayed 503 codes in `problem.ts`); other 5xx are 502. No reference, name or account is handled:
  billing never returns them. The flag is `client: true`. Contract: `contracts/openapi/bff-firm.yaml`.
  Tests: `test/firmStatementMatching.test.ts`.
- **Invoice reminder (AX10 follow-up).** `POST /api/firm/v1/invoices/:id/remind` (`routes/firmParts.ts`) passes billing's
  `POST /v1/invoices/{id}/remind` on through `passThrough`: 202 as it is, and billing's 429 `reminder_rate_limited` with its
  problem body unchanged (`nextAllowedAt`, `retryAfterSeconds`, `reason` = `interval` or `cap`; the limits are billing's
  configuration, so no number is written here or in the app). The relay keeps the body of any 4xx that has a string `code`,
  so nothing is stripped and no BFF rate-limit answer replaces it; no `Retry-After` header is added. Contract:
  `ReminderRateLimitedProblem` in `bff-firm.yaml`. Tests: `test/firmParts.test.ts` ("a refused invoice reminder").

## Deletion of a firm or a client group (V48, flag `firm.data_erasure`)

`routes/firmErasure.ts`, `schemas/firmErasure.ts`: `GET|POST /api/firm/v1/erasure-requests` and `POST
.../{id}/confirmation|cancellation` pass to identity `/v1/firms/current/erasure-requests*` with the member's token,
`no-store`; identity decides (flag, active partner, recent sign-in, second partner, waiting time) and its refusals come
back unchanged (`reauthentication_required`, `partner_only`, `erasure_pending`, `second_partner_required`,
`confirmation_too_early`, `erasure_state`, `erasure_not_found`). The recent sign-in is the account one (`POST
/api/v1/account/reauthentication`). A session acting for a client is 403 `owner_in_person_required`
(`ownerInPersonOnly`). No portal route or event stream carries any of it (test `test/firmErasure.test.ts`). Staff read
only: `routes/adminFirmErasures.ts`, `GET /api/admin/firm-erasures?status=` and `/{id}` (area `erasures`, the holders of
`admin.users.read`); test `test/adminFirmErasures.test.ts`.
