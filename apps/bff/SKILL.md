---
name: app-bff
description: Contract and rules for the backend-for-frontend — the only API the client calls; aggregates services, holds the web session, performs accountant token exchange. Use when adding a client-facing endpoint or changing how screens get their data.
---

# apps/bff

**Stack:** TypeScript, Node.js, Fastify, zod schemas, OpenAPI-generated clients
for each downstream service, Redis for web sessions. Shares a workspace with
`apps/client` so request/response types are one source.

## Contracts

- [openapi/bff.yaml](../../contracts/openapi/bff.yaml): the client-facing API, built routes, error codes, concurrency
- [questions/README.md](../../contracts/questions/README.md): the interview step the BFF relays
- [documents/README.md](../../contracts/documents/README.md): the documents page end to end

## Responsibilities

- Expose screen-shaped endpoints under `/api`.
- Aggregate downstream calls in parallel; map errors to a small, stable set.
- Web: run the OIDC code flow, keep tokens server-side, issue an HTTP-only,
  Secure, SameSite=Lax session cookie; CSRF token on state-changing requests.
- Mobile: accept bearer tokens issued directly to the app.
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

GET  /api/v1/health · GET /api/v1/flags      → flags for the caller (anonymous allowed)
POST /api/v1/auth/login|callback|logout      → web sign-in (OIDC code flow)
POST /api/v1/auth/register · /api/v1/auth/verify-email   (anonymous)
GET  /api/v1/me
POST /api/v1/cases · GET /api/v1/cases · GET /api/v1/cases/{id}
GET  /api/v1/cases/{id}/interview            → next question(s) + progress; ?view=block for desktop pages
PUT  /api/v1/cases/{id}/answers/{key}        → save one answer; ?view=block for desktop pages
GET  /api/v1/cases/{id}/documents            → documents, merged with filing-service state
GET  /api/v1/cases/{id}/documents/required
POST /api/v1/cases/{id}/documents            → {documentId, uploadUrl}
GET  /api/v1/cases/{id}/documents/{docId}
POST /api/v1/cases/{id}/documents/{docId}/complete
DELETE /api/v1/cases/{id}/documents/{docId}
GET  /api/v1/cases/{id}/documents/{docId}/pages/{n}.png   → page image, n is zero-based
GET  /api/v1/cases/{id}/proposals/{docId}    → extracted fields to check
POST /api/v1/cases/{id}/proposals/{docId}/confirm
POST /api/v1/cases/{id}/documents/{docId}/manual          → fields typed by hand
```

Planned (phase M/N), not built, so the BFF does not serve them yet:

```
GET  /api/v1/home · GET /api/v1/cases/{id}/review · POST /api/v1/cases/{id}/checkout
POST /api/v1/cases/{id}/approve · GET /api/v1/cases/{id}/filing-guide · POST /api/v1/cases/{id}/filing-receipt
GET  /api/v1/accountant/clients · POST /api/v1/accountant/clients/{clientId}/enter
POST /api/v1/network/invitations · POST /api/v1/network/grants · DELETE /api/v1/network/grants/{id}
POST /api/v1/estimate
```

## Conventions

- Errors: RFC 9457 problem details with a stable `code`; the client maps codes
  to localized text. Never leak downstream messages.
- Idempotency: planned, not built. The BFF does not read an `Idempotency-Key` header yet.
  `POST /api/v1/cases` is naturally idempotent (one case per taxpayer and year).
- Concurrency: pass `If-Match: "<case version>"` through to filing-service. The case `version`
  is in the body; there is no ETag header. A stale version gets 409 `case_changed`, not 412;
  the UI reloads the step and says that someone else changed the return.
- Timeouts and budgets: 2 s default per downstream call; a slow non-critical
  call (e.g. notifications count) degrades to a partial response, not an error.
- Propagate `traceparent` and `X-Request-Id`; log request id, route, status,
  duration — never bodies.
- Backward compatibility: old mobile app versions live for months. Additive
  changes only within a version; the BFF absorbs downstream changes.

## Tests

- Consumer-driven contract tests (Pact): the client's expectations of the BFF,
  and the BFF's expectations of each service.
- Session security tests: cookie flags, CSRF, session fixation, logout
  invalidation.
- Acting-context tests: an accountant session can never reach a client without
  a successful exchange; switching clients drops the previous acting token.
- Resilience tests with downstream faults injected (timeouts, 5xx).
