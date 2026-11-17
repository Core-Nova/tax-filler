# filing-service

Tax cases per taxpayer and year: interview answers, documents, proposals and their confirmation (Kotlin,
Spring Boot, PostgreSQL with Flyway). Port 8084. Contract and rules: [SKILL.md](SKILL.md). It asks
[tax-engine](../tax-engine/README.md) which questions and documents apply.

## Build, run, test

```bash
.\gradlew.bat :services:filing-service:build
.\gradlew.bat :services:filing-service:test        # needs PostgreSQL at localhost:5432 (pnpm infra:up)
.\gradlew.bat :services:filing-service:bootRun
```

Image: `services/filing-service/Dockerfile` (build context is the repository root). Migrations:
`src/main/resources/db/migration`.

## Configuration

`src/main/resources/application.yml`, overridable by environment: `FILING_DB_URL`, `FILING_DB_USER`,
`FILING_DB_PASSWORD`, `TAX_ENGINE_URL` (default `http://localhost:8083`), `IDENTITY_JWKS_URI`,
`IDENTITY_ISSUER`, `FILING_FIELD_KEYS` (`kid1:base64key,kid2:base64key`, 32-byte AES keys) and
`FILING_FIELD_KEY_ACTIVE` (the key id for new values). The outbox relay (events `case.created`, `case.status_changed`, `case.data_accessed`) is tuned by `taxfiller.filing.outbox.*` (`relay-enabled`, `interval-ms`, `batch-size`, `base-backoff-seconds`, `max-backoff-seconds`, `retention-days`) and needs NATS at `taxfiller.filing.nats-url`; see SKILL.md. Without keys a public development key is used and the
service refuses to start when the issuer is https. `taxfiller.filing.supported-years` lists the tax years served (now `[2026]`).

## Quality gates

detekt baseline `detekt-baseline.xml` (12 entries at 2026-11-16); ArchUnit freeze store in
`src/test/resources/archunit_store`.
