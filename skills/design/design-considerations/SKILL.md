---
name: design-considerations
description: Cross-cutting rules and risks every contributor must keep in mind — data protection, money and currency, tax-year versioning, authorization, events, observability, operations. Use before designing a feature, reviewing a pull request, or making an architectural change.
---

# Important things to consider

## 1. Personal data (GDPR)

- Categories held: identifiers (ЕГН), income, family, bank accounts, health data
  (disability decisions), and **third parties'** data inside documents.
- A DPIA is required before launch. Lawful basis: contract for the core service;
  explicit consent for health data and marketing.
- Minimise: identity-service holds no tax identifiers; logs, traces, analytics,
  notifications and audit rows hold no field values.
- Encrypt ЕГН, IBAN and address per field (envelope encryption, KMS-held keys)
  in addition to disk encryption.
- EU-only hosting and sub-processors. No document content to external services.
- Retention: filed returns and evidence for the tax limitation period (5 years
  `[verify with counsel]`); abandoned drafts and their documents deleted after a
  fixed short period (proposal: 90 days after season end); deletion is an event
  every service must honour and prove.
- Erasure vs. retention conflicts are resolved by pseudonymising what the law
  requires us to keep.

## 2. Money and currency

- Decimal types only. Never floating point, in any language, including the client.
- Currency is a function of tax year: BGN up to 2025, EUR from 2026, fixed rate
  1.95583. An amount without its tax year is a bug.
- Round only where the form instructions round. Store unrounded intermediate
  values with the computation snapshot.
- Prices we charge are in EUR; never derive them from tax amounts.

## 3. Tax-year versioning

- Rule pack, form model, question set, document mappings and portal filing order
  are one versioned bundle per tax year. They ship together or not at all.
- A stored computation records the pack version. Old cases always reopen with
  their own pack.
- Legal changes arrive late (State Budget Act in December, forms in January).
  Design for a three-week turnaround from publication to release.

## 4. Authorization

- Authenticate at the edge, authorize in every service. No service trusts a
  caller because it is "internal".
- The rule: authorize on token `sub`, audit on `act`. Accountant access exists
  only through a client-created, scoped, expiring delegation.
- Deny by default; new endpoints must appear in the authorization matrix test.
- Return 404 rather than 403 for resources the caller has no relationship to.

## 5. Correctness and trust

- Extraction proposes, a human confirms, the engine computes, the taxpayer
  approves. No step is skipped for convenience, including for accountants.
- Every number on the review screen can be traced to a document region or an
  answer and to a legal article.
- When unsure, say so and offer the accountant route. A silent guess is the
  worst outcome.

## 6. Service design

- One owner per fact; no shared databases; no cross-service joins.
- Sync HTTP for queries and commands the user waits on; events for everything
  else. Events are facts in the past tense, published by transactional outbox,
  consumed idempotently.
- Additive API changes only within a version. Mobile clients stay in the wild
  for months.
- Keep the service count honest: notification, billing and audit start as
  modules and are split only when a concrete need appears.
- Timeouts, retries with jitter and circuit breakers on every outbound call;
  no retry on non-idempotent calls without an idempotency key.

## 7. Operations

- Kubernetes in an EU region; infrastructure as code; one staging environment
  that mirrors production topology.
- Season mode: pre-scaled baseline from 1 March, autoscaling on queue depth
  (scan workers) and latency (APIs), change freeze in the last five days of
  March and April except fixes.
- Backups with tested restores; recovery point ≤ 5 minutes for PostgreSQL in
  season; a documented, rehearsed restore before each season.
- Observability: OpenTelemetry traces, structured logs with request id, metrics
  with service-level objectives. Redaction is enforced in the logging library,
  not by convention.
- Alerts that matter: authorization-denied spikes, wrong-tenant attempts, scan
  queue age, engine validation-error rate, payment webhook failures.

## 8. Dependencies outside our control

| Dependency | Risk | Mitigation |
| --- | --- | --- |
| NRA portal structure and form | Changes yearly; no API | Filing pack order is data; January checklist |
| Payroll software layouts | Certificate layouts vary and change | Templates as data; unknown-document path always works |
| App stores | Review delays in season | Server-driven content; OTA updates; web build as fallback |
| Payment provider | Outage at deadline | Allow filing-guide access with payment pending for a grace window (product decision) |

## 9. Review checklist for any change

- Does it touch personal data? Which category, where stored, how deleted?
- Does it add an endpoint? Is it in the authorization matrix?
- Does it involve money? Decimal, currency by tax year, rounding source cited?
- Does it depend on the tax year? Is it in the rule pack rather than in code?
- Can it be replayed or retried safely?
- What does the user see when it fails?
