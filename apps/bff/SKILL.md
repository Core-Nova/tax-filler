---
name: app-bff
description: Contract and rules for the backend-for-frontend — the only API the client calls; aggregates services, holds the web session, performs accountant token exchange. Use when adding a client-facing endpoint or changing how screens get their data.
---

# apps/bff

**Stack:** TypeScript, Node.js, Fastify, zod schemas, OpenAPI-generated clients
for each downstream service, Redis for web sessions. Shares a workspace with
`apps/client` so request/response types are one source.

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

Resource-ish, but shaped per screen. Version in the path (`/api/v1`).

```
GET  /api/admin/me · /api/admin/auth/login|callback|logout  → admin panel sign-in (own client, cookie tf_admin; admin origin only)
ANY  /api/admin/flags* → admin-service (ADMIN) · /api/admin/users* → identity admin API (SUPPORT, ADMIN; roles PUT ADMIN)
GET  /api/v1/flags                       → client feature flags evaluated for the caller (anonymous allowed)
GET  /api/v1/home                        → cases, next step, alerts
GET  /api/v1/cases/{id}/interview        → next question(s) + progress
PUT  /api/v1/cases/{id}/answers/{key}
POST /api/v1/cases/{id}/documents        → {documentId, uploadUrl}
GET  /api/v1/cases/{id}/documents         → required + documents, merged with filing-service state (done, typed by hand)
GET  /api/v1/cases/{id}/documents/{docId}/review  → fields + page image URLs
POST /api/v1/cases/{id}/documents/{docId}/confirm
GET  /api/v1/cases/{id}/review           → computed return, rows with provenance
POST /api/v1/cases/{id}/checkout
POST /api/v1/cases/{id}/approve
GET  /api/v1/cases/{id}/filing-guide     → portal-ordered steps
POST /api/v1/cases/{id}/filing-receipt
GET  /api/v1/accountant/clients          → work queue
POST /api/v1/accountant/clients/{clientId}/enter   → sets acting context
POST /api/v1/network/invitations · POST /api/v1/network/grants · DELETE …/grants/{id}
POST /api/v1/estimate                    → anonymous
```

## Conventions

- Errors: RFC 9457 problem details with a stable `code`; the client maps codes
  to localized text. Never leak downstream messages.
- Idempotency: `Idempotency-Key` header honoured on POSTs that create things.
- Concurrency: pass `If-Match` through to filing-service; surface `412` as a
  "someone else changed this" state the UI can resolve.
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
