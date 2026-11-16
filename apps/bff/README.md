# bff

Backend-for-frontend (TypeScript, Fastify, zod, Redis sessions): the only API the client calls. It signs
users in through identity-service, keeps the web session in a cookie plus Redis, and forwards calls to
filing-service and document-service. Port 8080. Contract and rules: [SKILL.md](SKILL.md).

## Run, test

```bash
pnpm --filter @taxfiller/bff dev          # tsx watch src/server.ts
pnpm --filter @taxfiller/bff start        # tsx src/server.ts
pnpm --filter @taxfiller/bff test         # vitest run
pnpm --filter @taxfiller/bff typecheck    # tsc --noEmit
pnpm --filter @taxfiller/bff depcruise    # layer rules: routes -> services -> clients
```

Needs `pnpm infra:up` (Redis) and identity-service on :8081. Image: `apps/bff/Dockerfile`
(build context is the repository root).

## Configuration

Environment variables, parsed with zod in `src/config.ts` (defaults are for local development):

| Variable                                     | Default                             | Meaning                                                                                 |
| -------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------- |
| `PORT`, `HOST`                               | `8080`, `0.0.0.0`                   | Listen address                                                                          |
| `IDENTITY_ISSUER`                            | `http://localhost:8081`             | Token issuer as seen by the browser                                                     |
| `IDENTITY_INTERNAL_URL`                      | `http://localhost:8081`             | Where this process reaches identity-service                                             |
| `CLIENT_ID`, `CLIENT_SECRET`                 | `taxfiller-bff`, dev secret         | OIDC client of the BFF                                                                  |
| `PUBLIC_URL`, `APP_URL`                      | `:8080`, `:8082`                    | Own public address, web app address                                                     |
| `FILING_URL`, `DOCUMENT_URL`                 | `:8084`, `:8085`                    | Upstream services                                                                       |
| `ADMIN_URL`                                  | `http://localhost:8087`             | admin-service, the feature flag snapshot                                                |
| `FLAGS_SERVICE_TOKEN`                        | none                                | Service token with scope `flags:read`; without it only the registry defaults are served |
| `FLAGS_ENVIRONMENT`, `FLAGS_REFRESH_SECONDS` | `dev`, `30`                         | Flag environment and refresh period                                                     |
| `FLAGS_REGISTRY_PATH`                        | `flags/registry.yaml` in the repo   | Registry file when it is elsewhere                                                      |
| `REDIS_URL`                                  | `redis://:dev-redis@localhost:6379` | Session store                                                                           |
| `AUDIENCE`                                   | `taxfiller-api`                     | Expected token audience                                                                 |
| `COOKIE_SECURE`                              | `false`                             | `true` behind TLS (cookie gets the `__Host-` prefix)                                    |
| `SESSION_IDLE_MINUTES`, `SESSION_MAX_HOURS`  | `30`, `12`                          | Session lifetime                                                                        |
| `LOG_LEVEL`                                  | `info`                              | Log level                                                                               |

## Feature flags

`GET /api/v1/flags` returns `{ flags: { "<key>": value }, revision }` for the flags marked `client: true`
in [flags/registry.yaml](../../flags/README.md), evaluated for the signed-in user (token subject and
roles) or, when nobody is signed in, the values everyone gets. The BFF reads the flags through
OpenFeature ([packages/flags](../../packages/flags/README.md)), refreshes admin-service's snapshot every
30 seconds and falls back to its last snapshot and then the registry defaults. Code: `src/routes/flags.ts`,
`src/services/flags.ts`.

## Layers

Target layout `routes/`, `services/`, `clients/`, `schemas/`, `models/`, `config/`; the rules are in
`.dependency-cruiser.cjs` and bite as files move out of the flat `src/`. See the
[code guidelines](../../docs/engineering/code-guidelines.md).
