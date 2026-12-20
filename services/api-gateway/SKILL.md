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

- TLS (1.2+) and HSTS are ingress-nginx's; Kong sits behind it and adds the other security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` on every response, and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on `/api` (JSON only; identity pages keep their own).
- Route by path, matched on a boundary. Only two upstreams are public (plus the webhook and unsubscribe routes below):
  - `/api` → bff
  - `/login`, `/oauth2`, `/logout`, `/userinfo`, `/connect`, `/.well-known` → identity-service (OIDC endpoints). There is no `/auth` route: sign-in is OIDC (`/oauth2/authorize`, `/oauth2/token`, `/oauth2/jwks`). `/authz/check`, `/users`, `/admin`, `/delegations`, `/v1/internal/...` (services only, tested in `scripts/kong-config.test.mjs`) and the rest of identity are internal and answer 404 at the edge.
  - Provider webhooks (POST only, no token, no CORS; the service verifies the provider's HMAC): `/webhooks/mail/<token>` → conversation-service (the inbound and raw mail; `delivery-events` is not a token: route `deny-webhook-mail-delivery-events` wins by `regex_priority` and answers 404 itself, because Kong 3.8's router has no look-ahead, OP16), `/webhooks/mail-delivery` → conversation-service `/v1/inbound/delivery-events` (delivery reports, AX08; route `webhook-mail-delivery`, exact path, 64 KB), `/webhooks/payments/<provider>` → billing-service, `/webhooks/esign/<proposal id>` → practice-service, `/webhooks/text-events` → notification-service (STOP texts from the vendor's relay, AF21; route `webhook-text-events`, exact path only, the e-mail events webhook stays unrouted). The route rewrites the path onto the service's own (`request-transformer`, the only rewriting at the edge). Limits: 1 MB (mail), 64 KB (others), 600 a minute per IP, fail open (the signature protects). Other `/webhooks` paths are 404.
  - One-click unsubscribe from e-mail (U11, GET and POST, no token, no CORS, no rewrite): `/v1/email/unsubscribe/<token>` → notification-service (route `email-unsubscribe`; the signed token is the proof, checked by the service, which answers 404 while the flag `notifications.email_unsubscribe` is off). 4 KB, 600 a minute per IP, fail open. Other `/v1` paths are 404.
  - `/api/firm/v1/events` and `/api/portal/v1/events` (SSE; the portal one AF15) are their own service entity (`bff-events`, read timeout one hour) with `response_buffering: false`; ingress-nginx has its own Ingress for it (`proxy-buffering: off`, timeouts of an hour). Same plugins and limits as the `/api` routes.
- Bearer requests to `/api` (an `Authorization: Bearer` header) are verified with identity's public keys: signature by `kid`
  (RS256 only, so `alg=none` and HS256 fail), `exp`, and `aud=taxfiller-api`; 401 before the BFF. Claims pass through
  unchanged. Cookie requests to `/api` (web) pass through: the BFF owns the session. Keys are copied into `kong.yml`
  (`pnpm gateway:keys`); rotation steps are in the README.
- Rate limiting (router + limiter are functions of this component, not services), counters in Redis.
- `X-Request-Id` is kept if the caller sends one, else generated, and echoed; W3C `traceparent` and `tracestate` pass through untouched (no plugin touches them).
- CORS for the web origin only: one `https://<env host>` per environment, generated into the overlays from the base file (`scripts/k8s-gen-overlays.mjs`); preflights are answered by the gateway and never reach the BFF; identity routes have no CORS. Kong answers the single configured origin whoever asks; the browser refuses the mismatch.
- Request size limit: 1 MB on `/api` (413 from the gateway), 64 KB on the identity routes. There is no bigger exception: upload init is metadata only, and
  File bytes never pass through the gateway — uploads go straight to object
  storage with a pre-signed URL.

## Rate-limit policy (starting values)

In force today: bearer `/api` 300 / minute per token `sub` (read before `jwt`; forged tokens get 401 before anything is counted; the key header `X-Tf-Rate-Subject` is overwritten on the way in and removed before the upstream), cookie `/api` 300 / minute per IP, `/login` 5 / minute and 20 / hour per IP. The other rows are the target (they need claims or paths the gateway does not know yet: accountant role, upload init, anonymous estimate, the account identifier in the login body).

| Scope                             | Key                       | Limit                               |
| --------------------------------- | ------------------------- | ----------------------------------- |
| Anonymous estimate endpoints      | IP                        | 30 / minute                         |
| Login, password reset, OTP verify | IP and account identifier | 5 / minute, 20 / hour               |
| Authenticated API                 | user id                   | 300 / minute                        |
| Accountant API                    | user id                   | 900 / minute (they work many cases) |
| Upload init                       | user id                   | 60 / hour                           |
| Global safety valve               | route                     | sized from load tests               |

Return `429` with `Retry-After` (Kong's rate-limiting plugin does, tested). Limits live in `kong.yml`; change them by pull
request, never by hand on a running node.

## Does not do

- Authorization decisions about which taxpayer a caller may access. Services do that.
- Response shaping, aggregation or caching of personal data.
- Session handling: the BFF owns the web session cookie.

## Failure modes to design for

- Redis down → fail **open** for `/api` (`fault_tolerant: true`), **closed** for `/login` (`false`: the request is refused with 500).
- Kong OSS cannot fetch a JWKS itself: the keys are static config. A key missing from the block (rotation not
  rolled out) refuses its tokens with 401; roll the new key out when identity publishes it, 1 h before it signs.
- Season peak (end of March, end of April): autoscale on connections; keep-alive
  to upstreams; shed anonymous estimate traffic first.

## Tests

- `pnpm gateway:check` (offline, in `pnpm lint`): `kong.yml` parses, only the two upstreams and the known paths exist,
  bearer and cookie routes, limit scopes and fail modes, security headers, size limits, CORS (one origin, per overlay), no secrets, key block writer, compose entry.
- `pnpm gateway:e2e` (`KONG_E2E=1`, Linux host): real Kong in compose; only public paths reach an upstream (others 404),
  expired, wrong-audience, wrong-key, unknown-`kid`, `alg=none`, HS256 and tampered tokens get 401, cookie requests pass
  through, `/login` 5 a minute and `/api` 300 a minute give 429 (`Retry-After` on `/login`), a bearer subject at its limit does not block another subject, security headers, `X-Request-Id` and `traceparent` pass-through, 413 on oversized bodies, CORS preflight.
- The e2e also checks the three webhook rewrites whose services the stub upstream serves (the text-events route is checked offline, and that its neighbours are 404), POST only, the size limits, and that the event stream delivers frames one by one (stub upstream streams a frame a second) for bearer and cookie callers. `scripts/vm-sse-check.sh` is the in-cluster version.
- k6 scripts for the hot paths are in [perf/](../../perf/README.md) (peak journeys, token refresh, firm search); run by hand, not in CI.
- Not covered yet: k6 limits per scope, the staging port scan, Redis-down behaviour, HSTS (ingress-nginx's).
- Compression: Kong OSS has none and the BFF sends none; ingress-nginx compresses JSON and text (gzip, brotli) for every environment, event streams excluded (`deploy/platform/ingress-nginx`, A-GZIP). Do not add a Kong plugin for it.
