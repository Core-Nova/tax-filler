---
name: svc-admin-service
description: Contract and rules for admin-service, the feature flag store and admin back end. Use when adding a flag, changing targeting rules or an admin endpoint.
---

# admin-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (own database `admin`), Flyway, NATS JetStream.

## Responsibilities

- Hold flag overrides and targeting per flag and environment; the registry
  (`flags/registry.yaml`) says which flags exist, an unknown key is refused.
- Keep a history of every change (who, when, old, new).
- Serve a snapshot to services; announce changes on `flags.changed`.

## Rules

- Flags never decide authorization or which tax rule applies.
- No personal data in flag rules or logs: allow lists hold opaque subject ids, log lines hold
  flag key, environment and the actor id only.
- Every endpoint checks for itself: the snapshot needs the scope `flags:read`, `/admin/**` the
  role `ADMIN`, no delegated tokens.
