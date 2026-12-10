---
name: svc-api-gateway
description: Contract and rules for the edge — Kong DB-less gateway doing routing, JWT verification and rate limiting. Use when adding a route, changing limits, or debugging 401/429 responses.
---

# api-gateway

**Stack:** Kong OSS 3.8 in DB-less mode, one declarative `kong.yml` in git (`deploy/k8s/base/apps/kong/`, overlays generated). Redis for
rate-limit counters. No plugin code beyond one short `post-function` (the audience check); anything more
belongs in the BFF. Configuration, key rotation, local run and tests: [README.md](README.md).

**Ships as:** the stock `kong` image plus the ConfigMap made from `kong.yml`; no code from other folders. CI runs `pnpm gateway:check` through `pnpm lint`.

## Responsibilities

- TLS (1.2+) and HSTS are ingress-nginx's; Kong sits behind it (E04 adds security headers).
- Route by path, matched on a boundary. Only two upstreams are public:
  - `/api` → bff
  - `/login`, `/oauth2`, `/logout`, `/userinfo`, `/connect`, `/.well-known` → identity-service (OIDC endpoints)
  - Not routed yet: `/webhooks/payments/*` → billing-service (signature-verified there) is planned with the payment provider; until then it is a 404 at the edge.
- Bearer requests to `/api` (an `Authorization: Bearer` header) are verified with identity's public keys: signature by `kid`
  (RS256 only, so `alg=none` and HS256 fail), `exp`, and `aud=taxfiller-api`; 401 before the BFF. Claims pass through
  unchanged. Cookie requests to `/api` (web) pass through: the BFF owns the session. Keys are copied into `kong.yml`
  (`pnpm gateway:keys`); rotation steps are in the README.
- Rate limiting (router + limiter are functions of this component, not services).
- Inject `X-Request-Id` if absent; propagate W3C `traceparent`.
- CORS for the web origin only. Request size limit: 1 MB, except upload init.
  File bytes never pass through the gateway — uploads go straight to object
  storage with a pre-signed URL.

## Rate-limit policy (starting values)

In force today (E03 to finish): `/api` 300 / minute and `/login` 5 / minute, both per IP and per route; the other rows are the target.

| Scope                             | Key                       | Limit                               |
| --------------------------------- | ------------------------- | ----------------------------------- |
| Anonymous estimate endpoints      | IP                        | 30 / minute                         |
| Login, password reset, OTP verify | IP and account identifier | 5 / minute, 20 / hour               |
| Authenticated API                 | user id                   | 300 / minute                        |
| Accountant API                    | user id                   | 900 / minute (they work many cases) |
| Upload init                       | user id                   | 60 / hour                           |
| Global safety valve               | route                     | sized from load tests               |

Return `429` with `Retry-After`. Limits live in `kong.yml`; change them by pull
request, never by hand on a running node.

## Does not do

- Authorization decisions about which taxpayer a caller may access. Services do that.
- Response shaping, aggregation or caching of personal data.
- Session handling: the BFF owns the web session cookie.

## Failure modes to design for

- Redis down → fail **open** for authenticated routes, **closed** for login routes.
- Kong OSS cannot fetch a JWKS itself: the keys are static config. A key missing from the block (rotation not
  rolled out) refuses its tokens with 401; roll the new key out when identity publishes it, 1 h before it signs.
- Season peak (end of March, end of April): autoscale on connections; keep-alive
  to upstreams; shed anonymous estimate traffic first.

## Tests

- `pnpm gateway:check` (offline, in `pnpm lint`): `kong.yml` parses, only the two upstreams and the known paths exist,
  bearer and cookie routes, limits, no secrets, key block writer, compose entry.
- `pnpm gateway:e2e` (`KONG_E2E=1`, Linux host): real Kong in compose; only public paths reach an upstream (others 404),
  expired, wrong-audience, wrong-key, unknown-`kid`, `alg=none`, HS256 and tampered tokens get 401, cookie requests pass
  through, `/login` 5 a minute and `/api` 300 a minute give 429 (`Retry-After` on `/login`).
- Not covered yet: k6 limits per scope, the staging port scan, Redis-down behaviour.
