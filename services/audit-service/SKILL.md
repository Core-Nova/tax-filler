---
name: svc-audit-service
description: Contract and rules for the audit trail — append-only record of who read or changed whose tax data. Use when adding an audited action or building the "who accessed my data" view.
---

# audit-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (append-only, partitioned by month).
Consumes events from NATS JetStream. Starts as a module.

**Builds alone (once created):** `.\gradlew.bat :services:audit-service:check`; `libs/*` only, never another service; CI picks it up from `settings.gradle.kts` without a workflow edit.

## Responsibilities

- Persist an immutable record for every access to or change of personal tax data.
- Serve the client-facing "activity on my data" view and the accountant's
  "my actions" view.
- Support investigations and GDPR accountability.

## Record

```
audit_event(id, at, actor_id, actor_role, subject_id, delegation_id?,
            action, resource_type, resource_id, service, request_id,
            outcome, ip_hash, user_agent_hash)
```

`actor_id` comes from the token's `act` claim when present, else `sub`.
`subject_id` is always the taxpayer whose data it is. No field values, ever —
the audit log must not become a second copy of the tax data.

## What is audited

- Every read of a case, document, computation or filing by someone other than
  the taxpayer.
- Every write to those, by anyone.
- Grants, revocations, logins, failed logins, credential changes, exports,
  deletions, support sessions.

## Rules

- Append-only: the database role used by the service has `INSERT` and `SELECT`
  only. Each row stores a hash of the previous row in its partition, so
  tampering is detectable.
- Producers publish audit events through an outbox in the same transaction as
  the action; an action without its audit event is a defect.
- Retention: keep for the statutory limitation period for tax matters (5 years
  from the year after filing `[verify]`), then delete.
- Erasure requests do not delete audit rows; they are pseudonymised.

## API

- `GET /audit?subject={me}` — taxpayer view
- `GET /audit?actor={me}` — accountant view
- Internal query API for the security team, itself audited.

## Tests

- Coverage test: an end-to-end run as an accountant on a client case must yield
  an audit row for every request that touched client data. Compare request ids
  from the gateway log with audit rows.
- Hash-chain verification job, run nightly and in CI on fixtures.
- Permission test: the service's database role cannot `UPDATE` or `DELETE`.
