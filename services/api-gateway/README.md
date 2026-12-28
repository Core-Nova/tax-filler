# api-gateway

The edge: Kong OSS 3.8 in DB-less mode. There is no code here; the configuration is
[`deploy/k8s/base/apps/kong/kong.yml`](../../deploy/k8s/base/apps/kong/kong.yml) (the per-environment copies under
`deploy/k8s/overlays/*/apps/kong.yml` are generated from it: edit the base, then `pnpm k8s:gen`). Contract and rules: [SKILL.md](SKILL.md).

## What the configuration does

| Path                                                          | Upstream                                              | At the edge                                                                                                            |
| ------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `/api` with `Authorization: Bearer …`                         | bff                                                   | JWT checked (signature by `kid`, `exp`, `aud=taxfiller-api`), 300 requests a minute per token `sub`                    |
| `/api` otherwise (web, session cookie)                        | bff                                                   | passes through, the BFF checks the session; same limit                                                                 |
| `/login`                                                      | identity-service                                      | 5 requests a minute and 20 an hour per IP                                                                              |
| `/oauth2`, `/logout`, `/userinfo`, `/connect`, `/.well-known` | identity-service                                      | none (public OIDC endpoints)                                                                                           |
| `/api/firm/v1/events`, `/api/portal/v1/events` (SSE, AF15)    | bff                                                   | the `/api` checks and limits; response buffering off, one hour read timeout (own service entity `bff-events`)          |
| `POST /webhooks/mail/<token>`                                 | conversation-service (`/v1/inbound/<token>`)          | none: the service checks the provider's HMAC; 1 MB, 600 a minute per IP, open if Redis is down                         |
| `POST /webhooks/mail-delivery` (delivery reports, AX08)       | conversation-service (`/v1/inbound/delivery-events`)  | same, 64 KB; own signing secret; `POST /webhooks/mail/delivery-events` gets 404 from Kong itself (OP16)                |
| `POST /webhooks/payments/<provider>`                          | billing-service (`/v1/webhooks/payments/<provider>`)  | same, 64 KB                                                                                                            |
| `POST /webhooks/esign/<proposal id>`                          | practice-service (`/v1/proposals/<id>/sign-callback`) | same, 64 KB                                                                                                            |
| `POST /webhooks/text-events` (STOP texts, AF21)               | notification-service (`/v1/webhooks/text-events`)     | same, 64 KB; the service checks the HMAC over timestamp, a dot and the body, the five-minute window and repeats        |
| `GET`/`POST /v1/email/unsubscribe/<token>` (U11)              | notification-service (unchanged path)                 | none: the signed token is the proof, checked by the service; 4 KB, 600 a minute per IP, open if Redis is down, no CORS |
| anything else (also `/auth`, `/authz/check`, `/users`)        | none                                                  | 404 from the gateway                                                                                                   |

Paths match on a boundary (`/api` and `/api/...`, not `/apiary`). Counters live in Redis (`ratelimit:*`), per route and
scope: the token subject for bearer calls (a `pre-function` copies `sub` into the internal header `X-Tf-Rate-Subject`;
the limiter keys on it and the audience `post-function` removes it before the upstream), the client IP otherwise. A 429 carries `Retry-After`.
Redis down: `/api` stays open, `/login` is refused.

Also at the edge: every response carries `X-Request-Id` (the caller's if sent) and the security headers
(`nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; a JSON-only CSP on `/api`; HSTS is ingress-nginx's);
`traceparent` and `tracestate` pass through; bodies are limited to 1 MB on `/api` and 64 KB on identity (413); CORS allows
the web origin of the environment only (`origins` in `kong.yml`, rewritten per overlay by `pnpm k8s:gen` to `https://<env host>`).

## Signing keys (rotation)

The `jwt` plugin of Kong OSS verifies with keys held in the configuration, so the identity service's public keys are
copied into the block between `# BEGIN jwt keys` and `# END jwt keys` in `kong.yml`: one `jwt_secret` per `kid`, RS256.
The token's `kid` header picks the key. An empty block refuses every bearer token (fail closed).

```
pnpm gateway:keys --jwks-url http://localhost:8081/oauth2/jwks     # rewrites the block in the base kong.yml
pnpm k8s:gen                                                       # copies it into the overlays
```

Rotate in this order, because identity publishes a new key 1 h before it signs with it and keeps the old key in the
JWKS until its tokens have expired (identity-service SKILL.md, signing keys):

1. identity publishes the new key: run `gateway:keys`, merge, roll the gateway (the Deployment rolls itself, the
   ConfigMap name carries a hash). Both keys are now in the block.
2. After the new key signs and the old one has left the JWKS: run `gateway:keys` again, so the old key is dropped.

`pnpm gateway:keys --check` exits 1 when the block differs from the JWKS. Known gap: the overlays are generated from the
one base file, so every environment gets the same block; production needs its own keys (the generator has to take the
block from a per-environment file before the first production deployment).

The audience check is a `post-function` (Kong OSS has no audience option on `jwt`); it needs
`KONG_UNTRUSTED_LUA_SANDBOX_REQUIRES=cjson.safe`, set in the Deployment and in compose.

## Run it locally

With everything as containers: `pnpm stack:up -- --gateway`; Kong then finds the services in the container network. With the
services as processes: `pnpm infra:up`, then `pnpm gateway:up`. This starts the `kong` service of
`docker-compose.yml` (profile `gateway`, not part of `infra:up`) on `localhost:8000` with the same `kong.yml`. The names
in it resolve to the host running Docker (on a Mac to the Mac itself, `GATEWAY_HOST`): `bff.taxfiller.svc` to port 8080, `identity-service.taxfiller.svc` to port
8081, `redis.taxfiller-data.svc` to the compose Redis. Health check: `kong health`; ready state at `:8100/status/ready`
inside the container (the status port is not published). Fill the key block first (`pnpm gateway:keys`) or bearer
calls get 401.

### Without Docker

The BFF is the entry point: the apps call the BFF on `http://localhost:8080` and the services directly (way A in the
root README). Nothing is lost for development except the edge checks, which the BFF and every service repeat for
themselves (each service validates the token on its own, audience included). Do not rely on this mode for anything that
tests limits or the edge refusals; use the Docker mode or `pnpm gateway:e2e`.

## Tests

- `pnpm gateway:check` (part of `pnpm lint`; includes `scripts/kong-routes-smoke.test.mjs`, TP04h: every route against the contracts, the service folders and the public list): parses `kong.yml`, checks the upstream and path allow list, the bearer and
  cookie routes, the limit scopes, security headers, size limits, CORS, that no secret is in the file, the key block writer and the compose entry.
- `scripts/kong-config-parse.test.mjs` (also in `pnpm gateway:check`, OP16): runs `kong config parse` on `kong.yml` and every
  overlay copy in the pinned image of the Deployment (`kong:3.8.0`, same `KONG_*` settings), in the Docker Engine of the Linux
  host (`scripts/lib/linux-host.mjs`), so a path Kong's router refuses fails here and not at the next rollout. Skipped, with
  the reason, when no Linux host with Docker is reachable or the image is not there (`docker pull kong:3.8.0` on that host;
  `KONG_PARSE_SKIP=1` skips it on purpose). Route paths are evaluated by the Rust regex engine: no look-ahead or look-behind
  (`kong-config.test.mjs` refuses them); to keep one segment out of a regex route, add a route for it with a higher
  `regex_priority`, the same `methods` and only `request-termination` (as `deny-webhook-mail-delivery-events`).
- `scripts/vm-sse-check.sh` (`SSE_TOKEN=<member token> pnpm vm vm-sse-check.sh`): in the cluster, checks that the event stream reaches the client unbuffered through ingress-nginx (`taxfiller-events` Ingress) and Kong; needs a BFF image with the stream route deployed.
- `pnpm gateway:e2e` with `KONG_E2E=1` (needs the Linux host): `scripts/kong-e2e.test.mjs` starts stub upstreams and Kong
  with a freshly generated test key (`scripts/vm-kong-e2e.sh`) and checks over HTTP that only the public paths reach an
  upstream, a valid token passes with its claims untouched, expired, wrong-audience, wrong-key, unknown-`kid`,
  `alg=none`, HS256 and tampered tokens get 401, cookie requests pass through, and `/login` and `/api` limits give 429
  (with `Retry-After`), per-subject limits, security headers, request id and trace pass-through, 413 and CORS. Run it as `set KONG_E2E=1 && pnpm gateway:e2e` (PowerShell: `$env:KONG_E2E=1`).
