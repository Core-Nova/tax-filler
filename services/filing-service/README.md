# filing-service

Tax cases per taxpayer and year: interview answers, documents, proposals and their confirmation (Kotlin,
Spring Boot, PostgreSQL with Flyway). Port 8084. Contract and rules: [SKILL.md](SKILL.md). It asks
[tax-engine](../tax-engine/README.md) which questions and documents apply.

## Run on macOS, Linux or Windows

Port **8084**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `filing`, NATS). Calls tax-engine (:8083) and checks tokens with identity-service (:8081). Every command runs from
the repository root; write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| Goal                                | Command                                                                                                                                         |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Run it with everything else (way A) | `pnpm dev:stack`, or `pnpm dev:stack -- --only filing` for this service alone                                                                   |
| Run it from Gradle                  | `./gradlew :services:filing-service:bootRun`                                                                                                    |
| Tests, ktlint, detekt, ArchUnit     | `./gradlew :services:filing-service:check` (needs `pnpm infra:up`)                                                                              |
| Container image (way B)             | `docker build -f services/filing-service/Dockerfile -t taxfiller/filing-service:dev .`; on Windows `pnpm vm docker-build-all.sh filing-service` |
| Kubernetes (way C)                  | part of `pnpm k8s:up`; see the [root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host)                                            |

Set-up of the tools and the data stores: [root README, Getting started](../../README.md#getting-started).

## Build, run, test

```bash
.\gradlew.bat :services:filing-service:build
.\gradlew.bat :services:filing-service:test        # needs PostgreSQL at localhost:5432 (pnpm infra:up)
.\gradlew.bat :services:filing-service:bootRun
```

Image: `services/filing-service/Dockerfile` (build context is the repository root). Migrations:
`src/main/resources/db/migration`. The history of every change to a case (`case_history`, sealed values) is described in SKILL.md, "Case history (PV18)".

## Configuration

`src/main/resources/application.yml`, overridable by environment: `FILING_DB_URL`, `FILING_DB_USER`,
`FILING_DB_PASSWORD`, `TAX_ENGINE_URL` (default `http://localhost:8083`), `FILING_ENGINE_TOKEN_URL` and
`FILING_SERVICE_CLIENT_SECRET` (P06: the deadline reminder job's own machine token for tax-engine, client
`taxfiller-filing-service`, scope `deadlines:read`, cached by libs/security `ClientCredentialsTokens`; blank: no deadline
reminder; the secret must equal identity-service's), `taxfiller.filing.plan-performance.*` (V37: `billing-url`,
`token-url`, `client-id`, `client-secret`, defaults `BILLING_URL`, `FILING_ENGINE_TOKEN_URL` and
`FILING_SERVICE_CLIENT_SECRET`; the same client's token for scope `plan-performance:write`, with which
`client/BillingPlanPerformance` tells billing-service that a return was prepared, so it marks the person's paid plans
that cover it performed in full; blank URL or secret: nothing is sent and due rows wait). V40, flag
`billing.plan_performance` (off): the move to `prepared` writes `plan_performance_due` and `PlanPerformanceSender`
sends it after the commit, with retries (`sender-enabled` = `FILING_PLAN_PERFORMANCE_SENDER_ENABLED`, `interval-ms` =
`FILING_PLAN_PERFORMANCE_INTERVAL_MS`, `batch-size`, `base-backoff-seconds`, `max-backoff-seconds`, `max-attempts`,
`retention-days`; SKILL.md, "Paid plans: full performance"), `IDENTITY_JWKS_URI`,
`IDENTITY_ISSUER`, `FILING_FIELD_KEYS` (`kid1:base64key,kid2:base64key`, 32-byte AES keys) and
`FILING_FIELD_KEY_ACTIVE` (the key id for new values); AC09 per-taxpayer data keys (flag `privacy.taxpayer_keys`):
`FILING_DATA_KEKS` / `FILING_DATA_KEK_ACTIVE` (key-encryption keys, same format; empty = the field keys),
`FILING_DATA_KEY_CACHE_TTL` (5m), `FILING_RESEAL_ENABLED` (true), `FILING_RESEAL_INTERVAL_MS`, `FILING_RESEAL_BATCH`
(SKILL.md, "Per-taxpayer data keys"). The outbox relay (events `case.created`, `case.status_changed`, `case.data_accessed`) is tuned by `taxfiller.filing.outbox.*` (`relay-enabled`, `interval-ms`, `batch-size`, `base-backoff-seconds`, `max-backoff-seconds`, `retention-days`) and needs NATS at `taxfiller.filing.nats-url`; see SKILL.md. Without keys a public development key is used and the
service refuses to start when the issuer is https. New cases start in the jurisdictions of tax-engine's pack registry
(`GET /v1/jurisdictions`, CY09), cached per caller for `FILING_JURISDICTIONS_TTL` (default `30s`); there is no list of
supported years in the configuration any more. `FILING_COUNTRY` (default `BG`) is only the country of the deadline
reminders.
A firm's client's questionnaire and return summary (AF57, AF60, flags `portal.questionnaire` and
`portal.return_summary`, off): `FILING_IDENTITY_URL` (identity-service, for her grants to the firm, default
`http://localhost:8081`) and `taxfiller.filing.questionnaire.token-url` / `client-secret` (defaults
`FILING_ENGINE_TOKEN_URL`, `FILING_SERVICE_CLIENT_SECRET`; the same client's token for scope `documents:rules`, used when
work-service reads a firm case's required documents); see SKILL.md, "Questionnaire of a firm's client".
Draft purge (V17, flag `privacy.draft_purge`, off): `FILING_DRAFT_PERIOD_DAYS` and `FILING_DRAFT_WARNING_DAYS` (proposals
[365] and [30], not decided), `FILING_DRAFT_PURGE_ENABLED` (the timer), `taxfiller.filing.draft.statuses`; see "Draft purge" in
SKILL.md.
Deleting one draft (V49, `DELETE /v1/cases/{id}`, the taxpayer in person): flag `privacy.draft_delete`, off, no other setting;
see "The owner deletes one draft" in SKILL.md.

## Quality gates

detekt baseline `detekt-baseline.xml` (5 entries, test sources only, at 2026-12-18); ArchUnit freeze store in
`src/test/resources/archunit_store` (empty) and the module's own rules in `ArchitectureTest`. Package layout: SKILL.md,
"Layout".
