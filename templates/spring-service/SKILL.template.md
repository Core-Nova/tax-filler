---
name: svc-__name__
description: Contract and rules for __name__. TODO: one sentence on what it owns and when to read this.
---

# **name**

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `__snake__`), NATS JetStream (outbox). Port **port**.

**Builds alone:** `.\gradlew.bat :services:__name__:check`; `libs/*` only, never another service; CI picks it up
from `settings.gradle.kts` without a workflow edit.

Contract: TODO `contracts/openapi/__short__.yaml`. Made from [templates/spring-service](../../templates/README.md).

## Layout (code guidelines section 1)

`bg.taxfiller.__package__`: `controller/` (HTTP in and out, `@Requires`), `service/` (rules, transactions through
`TransactionRunner`), `repository/` (interface and JDBC implementation, binds `app.owner_id` for RLS), `entity/`,
`dto/`, `model/` (domain types and the `FeatureFlags` port), `mapper/`, `config/` (wiring), `event/` (the relay's timer).

## Rules

- Authorize on token `sub`, audit on `act`: every endpoint declares `@Requires`, `@DecidedInService` or `@NoPermission`
  (ArchitectureTest); libs/web decides with `CataloguePolicyDecider` and records every decision through the outbox
  (`OutboxDecisionRecorder`, `audit.decision.v1`).
- Every person-owned table is under forced row-level security on `app.owner_id` (firm-owned: `app.firm_id`,
  libs/records), and every query still filters by owner.
- Unfinished behaviour goes behind a flag in flags/registry.yaml, read through `FeatureFlags` (libs/flags).
- No personal or tax data in logs, metrics, flags or test fixtures.
- Migrations only add (code guidelines section 8).
