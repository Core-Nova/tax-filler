# identity-service

Accounts, sign-up with mail verification, OIDC sign-in and token issuing (Kotlin, Spring Boot, Spring
Authorization Server, PostgreSQL). Port 8081. Contract and rules: [SKILL.md](SKILL.md).

## Run on macOS, Linux or Windows

Port **8081**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `identity`, NATS). Every command runs from
the repository root; write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| Goal                                | Command                                                                                                                                               |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run it with everything else (way A) | `pnpm dev:stack`, or `pnpm dev:stack -- --only identity` for this service alone                                                                       |
| Run it from Gradle                  | `./gradlew :services:identity-service:bootRun`                                                                                                        |
| Tests, ktlint, detekt, ArchUnit     | `./gradlew :services:identity-service:check` (needs `pnpm infra:up`)                                                                                  |
| Container image (way B)             | `docker build -f services/identity-service/Dockerfile -t taxfiller/identity-service:dev .`; on Windows `pnpm vm docker-build-all.sh identity-service` |
| Kubernetes (way C)                  | part of `pnpm k8s:up`; see the [root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host)                                                  |

Set-up of the tools and the data stores: [root README, Getting started](../../README.md#getting-started).

## Build, run, test

```bash
.\gradlew.bat :services:identity-service:build     # compile, ktlint, detekt, tests
.\gradlew.bat :services:identity-service:test
.\gradlew.bat :services:identity-service:bootRun   # needs `pnpm infra:up` (PostgreSQL, Mailpit)
node scripts/smoke-identity.mjs                    # live register-and-verify check
```

Health at `/actuator/health`, the Prometheus scrape at `/actuator/prometheus` (GET, no token, not routed by Kong or the
ingress; see "Web hardening" in [SKILL.md](SKILL.md)). Tests need PostgreSQL at `localhost:5432`. Image: `services/identity-service/Dockerfile` (build context is
the repository root). Database migrations: `src/main/resources/db/migration`.

## Configuration

`src/main/resources/application.yml`, overridable by environment: `IDENTITY_DB_URL`, `IDENTITY_DB_USER`,
`IDENTITY_DB_PASSWORD`, `IDENTITY_ISSUER`, `PUBLIC_BASE_URL`, `BFF_CLIENT_SECRET`,
`NOTIFICATION_SERVICE_CLIENT_SECRET` (machine client of notification-service; blank, or the development value behind https, stops the start), `FILING_SERVICE_CLIENT_SECRET` (machine client of filing-service, scope `deadlines:read`, P06; same rule), `DOCUMENT_SERVICE_CLIENT_SECRET` (machine client of document-service, scope `flags:read`; optional: blank means no client, the development value is refused behind https), `MAIL_HOST`, `MAIL_PORT`,
`IDENTITY_COOKIE_NAME`, `IDENTITY_COOKIE_SECURE` (optional: the session cookie is Secure whenever `IDENTITY_ISSUER` is https; set
this only to override; a `__Host-` cookie name needs TLS). `taxfiller.identity.password-reset.*` (token minutes, per-address and per-IP limits, window; defaults 30, 3, 10, 60). `IDENTITY_SIGNING_KEK` (base64 of 32 bytes, encrypts the persisted token signing keys; the same on
every replica; refused behind https when left at the development value). `taxfiller.identity.signing.*` (rotation-period 30d,
activation-delay 1h, retire-after 2h, check-interval 5m, cache-ttl 60s) and `taxfiller.identity.sessions.purge-interval` (1h).
`taxfiller.identity.delegation.*` (PV10: invitation-days 7, max-grant-months 15, exchange-token-minutes 5, expiry-interval 5m,
expiry-enabled, zone Europe/Sofia, accept-path `/accountant/invitations/accept`); see "Delegation" in [SKILL.md](SKILL.md).
Sign in with Google (off by default): `GOOGLE_ISSUER`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `IDENTITY_FLAGS_ENABLED`
(`identity.google_sign_in`), `TAXFILLER_ENVIRONMENT`; see "Sign in with Google" in [SKILL.md](SKILL.md).
Consents (D15) and legal documents (V05): the versions in force come from `docs/legal/versions.yaml`, packaged into the jar with
the Markdown and served at `GET /v1/legal/{document}`; see "Consents" and "Legal documents" in [SKILL.md](SKILL.md).
Signing keys and sessions are in PostgreSQL (V6, V7), so restarts and replicas share them; rotation runbook and the
open KEK-rotation point: "Signing keys" in [SKILL.md](SKILL.md). Defaults are development-only. Headers, CORS and cookie rules: see
"Web hardening" in [SKILL.md](SKILL.md).
Inactivity purge (V17, flag `privacy.inactivity_purge`, off): `IDENTITY_INACTIVE_ACCOUNT_PERIOD_DAYS` and
`IDENTITY_INACTIVE_ACCOUNT_WARNING_DAYS` (proposals [730] and [30], not decided), `IDENTITY_INACTIVE_ACCOUNT_ENABLED` (the
timer); see "Inactivity purge" in [SKILL.md](SKILL.md).
Accounts never confirmed (V49, flag `privacy.unconfirmed_purge`, off): `IDENTITY_UNCONFIRMED_ACCOUNT_PERIOD_DAYS` (proposal
[30], not decided), `IDENTITY_UNCONFIRMED_ACCOUNT_ENABLED` (the timer); see "Accounts never confirmed" in [SKILL.md](SKILL.md).

## Quality gates

ArchUnit freeze store in `src/test/resources/archunit_store` (empty: no known violations); no detekt baseline needed.
Code layout (controller, service, repository, entity, dto, model, mapper, event, config; only `IdentityApplication` in
the package root): "Code layout" in [SKILL.md](SKILL.md).
Uses [libs/security](../../libs/security/README.md), [libs/web](../../libs/web/README.md),
[libs/common](../../libs/common/README.md).
