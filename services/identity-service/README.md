# identity-service

Accounts, sign-up with mail verification, OIDC sign-in and token issuing (Kotlin, Spring Boot, Spring
Authorization Server, PostgreSQL). Port 8081. Contract and rules: [SKILL.md](SKILL.md).

## Build, run, test

```bash
.\gradlew.bat :services:identity-service:build     # compile, ktlint, detekt, tests
.\gradlew.bat :services:identity-service:test
.\gradlew.bat :services:identity-service:bootRun   # needs `pnpm infra:up` (PostgreSQL, Mailpit)
node scripts/smoke-identity.mjs                    # live register-and-verify check
```

Tests need PostgreSQL at `localhost:5432`. Image: `services/identity-service/Dockerfile` (build context is
the repository root). Database migrations: `src/main/resources/db/migration`.

## Configuration

`src/main/resources/application.yml`, overridable by environment: `IDENTITY_DB_URL`, `IDENTITY_DB_USER`,
`IDENTITY_DB_PASSWORD`, `IDENTITY_ISSUER`, `PUBLIC_BASE_URL`, `BFF_CLIENT_SECRET`, `MAIL_HOST`, `MAIL_PORT`,
`IDENTITY_COOKIE_NAME`, `IDENTITY_COOKIE_SECURE` (optional: the session cookie is Secure whenever `IDENTITY_ISSUER` is https; set
this only to override; a `__Host-` cookie name needs TLS). `taxfiller.identity.password-reset.*` (token minutes, per-address and per-IP limits, window; defaults 30, 3, 10, 60). Defaults are development-only. Headers, CORS and cookie rules: see
"Web hardening" in [SKILL.md](SKILL.md).

## Quality gates

ArchUnit freeze store in `src/test/resources/archunit_store`; no detekt baseline needed.
Uses [libs/security](../../libs/security/README.md), [libs/web](../../libs/web/README.md),
[libs/common](../../libs/common/README.md).
