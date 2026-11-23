---
name: svc-api-gateway
description: Contract and rules for the edge — Kong DB-less gateway doing routing, JWT verification and rate limiting. Use when adding a route, changing limits, or debugging 401/429 responses.
---

# api-gateway

**Stack:** Kong OSS in DB-less mode, one declarative `kong.yml` in git. Redis for
rate-limit counters. No custom code; if a plugin seems needed, the logic probably
belongs in the BFF.

**Builds alone (once created):** its own `kong.yml` and container image, no code from other folders; CI has no job for it until it has a build file.

## Responsibilities

- Terminate TLS (1.2+), HSTS, security headers.
- Route by path prefix. Only two upstreams are public:
  - `/api/*` → bff
  - `/auth/*` and `/.well-known/*` → identity-service (OIDC endpoints)
  - `/webhooks/payments/*` → billing-service (signature-verified there)
- Verify access-token signature and expiry against the identity service's JWKS;
  reject before the request reaches a service. Pass claims through unchanged.
- Rate limiting (router + limiter are functions of this component, not services).
- Inject `X-Request-Id` if absent; propagate W3C `traceparent`.
- CORS for the web origin only. Request size limit: 1 MB, except upload init.
  File bytes never pass through the gateway — uploads go straight to object
  storage with a pre-signed URL.

## Rate-limit policy (starting values)

| Scope | Key | Limit |
| --- | --- | --- |
| Anonymous estimate endpoints | IP | 30 / minute |
| Login, password reset, OTP verify | IP and account identifier | 5 / minute, 20 / hour |
| Authenticated API | user id | 300 / minute |
| Accountant API | user id | 900 / minute (they work many cases) |
| Upload init | user id | 60 / hour |
| Global safety valve | route | sized from load tests |

Return `429` with `Retry-After`. Limits live in `kong.yml`; change them by pull
request, never by hand on a running node.

## Does not do

- Authorization decisions about which taxpayer a caller may access. Services do that.
- Response shaping, aggregation or caching of personal data.
- Session handling: the BFF owns the web session cookie.

## Failure modes to design for

- Redis down → fail **open** for authenticated routes, **closed** for login routes.
- JWKS fetch fails → serve from cache; alarm if cache age exceeds key rotation overlap.
- Season peak (end of March, end of April): autoscale on connections; keep-alive
  to upstreams; shed anonymous estimate traffic first.

## Tests

- Contract test of `kong.yml` in CI: every route resolves, no service besides the
  three above is reachable from outside (assert with a port scan in the staging
  cluster).
- Rate-limit tests with k6: verify 429 and `Retry-After` per scope.
- Security: expired, wrong-audience and `alg=none` tokens are rejected at the edge.
