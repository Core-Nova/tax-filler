---
name: svc-admin-service
description: Contract and rules for admin-service, the feature flag store and admin back end. Use when adding a flag, changing targeting rules or an admin endpoint.
---

# admin-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (own database `admin`), Flyway, NATS JetStream.
Layers as in the code guidelines; evaluation code comes from `libs/flags` and is never copied.

## Responsibilities

- Hold flag overrides and targeting per flag and environment; the registry
  (`flags/registry.yaml`) says which flags exist, an unknown key is refused (404).
- Keep a history of every change (who = token `act` else `sub`, when, old, new), written in the same
  transaction as the value.
- Serve a snapshot to services; announce changes on `flags.changed` (stream `FLAGS`) after commit.

## Rules

- Flags never decide authorization or which tax rule applies.
- No personal data in flag rules or logs: allow lists hold opaque subject ids, log lines hold
  flag key, environment, actor id and the size of the allow list, never its content.
- Every endpoint checks for itself: the snapshot needs the scope `flags:read`, `/admin/**` the
  role `ADMIN` in person (no delegated tokens). Both checks live in `FlagRequestGate`.
- A failed publish never fails or rolls back a change; readers poll every 30 s as a safety net.
- Adding a flag is an entry in `flags/registry.yaml`, no code and no migration here.
- Time comes from an injected `Clock`.

## Tests

`FlagApiTest` (MockMvc against the dev PostgreSQL, test tokens from `libs/security` testFixtures),
unit tests for the gate, the rule validator and the publisher, and the ArchUnit layer test.
