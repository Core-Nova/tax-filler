# Usage events contract (X09)

admin-service keeps **daily counters** for the admin panel's Overview, Usage and Reports screens. It
gets them only from domain events that services publish anyway; it never reads another service's
database and it stores **counts only**: no user ids, case ids, emails, amounts or field values.

## Events

Every payload carries `eventId` (UUID, also the `Nats-Msg-Id` header for de-duplication) and
`occurredAt` (ISO-8601 instant). Publishers publish after their transaction commits. A lost event
costs one count; nobody retries it from a database. Exception: events marked "outbox" are written to
the publisher's outbox table in the transaction of the change and relayed at least once (the subjects
and payloads are the same; admin-service de-duplicates on `eventId`).

| Stream (subjects, retention) | Subject | Publisher | Payload beyond `eventId`, `occurredAt` | When |
| --- | --- | --- | --- | --- |
| `IDENTITY` (`user.>`, 7 days) | `user.registered` | identity-service | `userId`, `method` (`password` or `google`, GS12; absent in older events) | an account is created; outbox, written in the registering transaction (D17) |
| `IDENTITY` | `user.verified` | identity-service | `userId`, `method` (`password`: the e-mail link; `google`: a Google sign-up, whose address Google verified) | the email link is used the first time, or an account is made through Google; outbox (D17) |
| `IDENTITY` | `user.login_failed` | identity-service | `userId` (null when no account matched), `reason` (`bad_credentials`, `unverified`, `locked`, `mfa_failed`), `method` (`password` or `google`, GS12) | a sign-in failed (design name `login.failed`; the subject sits under `user.>`); outbox, never the typed address or password; not counted by admin-service |
| `IDENTITY` | `user.consent_decided` | identity-service | `userId`, `purpose`, `version`, `decision` (`given` or `withdrawn`) | a consent was given or withdrawn (V13); outbox. filing-service follows `health_data` and deletes the health answers on a withdrawal. Not counted by admin-service |
| `IDENTITY` | `user.deleted` | identity-service | `userId` | the owner deleted the account (`DELETE /v1/users/me`); outbox. An erasure command, not counted by admin-service |
| `IDENTITY` | `user.erasure_completed` | filing-, submission-, notification-, document-, admin-service | `userId`, `service` | that service erased everything of the user (M14); Kotlin services through their outbox, once per user. Not counted by admin-service |
| `FILING` (`case.>`, 7 days) | `case.created` | filing-service | `caseId`, `taxYear` | a case is created (written to the outbox in the same transaction, then relayed) |
| `FILING` | `case.answered` | filing-service | `caseId`, `taxYear` | the **first** answer of a case is saved (once per case) |
| `FILING` | `case.documents_started` | filing-service | `caseId`, `taxYear` | the **first** document proposal of a case is confirmed or typed by hand (once per case) |
| `FILING` | `case.proposal_confirmed` | filing-service | `caseId`, `taxYear`, `docType`, `fieldsTotal`, `fieldsCorrected` | a proposal is confirmed; `fieldsCorrected` = fields whose confirmed value differs from the proposed one |
| `FILING` | `case.status_changed` | filing-service | `caseId`, `taxYear`, `from`, `to`, `version`, `actorId` | a status transition or the automatic drop to `in_progress`; outbox; not counted by admin-service |
| `FILING` | `case.documents_requested` | filing-service | `caseId`, `taxYear`, `taxpayerId`, `requestId`, `itemCount`, `actorId` | an accountant acting for the client asked for documents (N12; once per request; never the kinds or notes); outbox; notification-service e-mails the client (flag `email.accountant_network`); not counted by admin-service |
| `FILING` | `case.data_accessed` | filing-service | `caseId`, `taxYear`, `taxpayerId`, `actorId`, `category` | a delegate read details, computation, documents or answers (one per request, never a value); outbox, for audit; not counted by admin-service; deprecated since PV08 in favour of `audit.decision.v1` ([audit.md](audit.md)) |
| `FILING` | `case.review_opened` | filing-service | `caseId`, `taxYear` | reserved: published once review exists (phase M) |
| `FILING` | `case.prepared` | filing-service | `caseId`, `taxYear` | reserved: published once the return can be prepared |
| `FILING` | `case.deleted` | filing-service | `caseId`, `taxYear`, `workspaceId`, `taxpayerId` | AC08: a case was deleted; billing-service frees the client's slot when it had not been prepared. V17: published by the draft purge (flag `privacy.draft_purge`), which deletes only personal cases (no `workspaceId`); outbox. V33: document-service (durable `document-case-deleted`) deletes the documents of that case, with their extractions and stored objects; a `taxpayerId` in the payload narrows it to that owner. submission-service (durable `submission-case-deleted`) deletes the prepared copies of that case |
| `FILING` | `case.draft_expiring` | filing-service | `caseId`, `taxYear`, `taxpayerId`, `deleteOn` | V17: an own unfinished return will be deleted from `deleteOn` unless it changes (flag `privacy.draft_purge`); outbox, once per warning; notification-service e-mails the owner (`draft_deletion_warning`); not counted by admin-service |
| `FILING` | `case.health_data_erased` | filing-service | `caseId`, `taxYear`, `taxpayerId`, `preparedBefore`, `documentIds` | a withdrawn `health_data` consent was applied to an own return never filed (abandoned included); outbox, one per return; submission-service deletes the prepared copies of versions below `preparedBefore`, document-service the papers that prove a disability; not counted by admin-service |
| `DOCUMENT` (existing) | `document.extracted` | document-service | as in `contracts/documents/README.md` | admin-service reads only `docType` and the field confidences |
| `DOCUMENT` (existing) | `document.failed` | document-service | as in `contracts/documents/README.md` | |
| `NOTIFY` (existing) | `notify.email.sent` | notification-service | `template` | the SMTP provider accepted the message |
| `NOTIFY` | `notify.email.failed` | notification-service | `template` | the last delivery attempt failed (bounce or error) |

`document.extracted` and `document.failed` predate this contract and carry no `eventId` or
`occurredAt`: admin-service derives the event id from the `Nats-Msg-Id` header and counts on the
Sofia day the message is received.

Ids in payloads are there for other consumers (the erasure events of M14 are consumed by the services that hold user data and by identity-service).
admin-service must drop them on receipt.

Notices to the person (O05): notification-service also consumes `user.verified`, `document.extracted`,
`identity.grant.created.v1`, `identity.grant.revoked.v1` and `case.awaiting_approval` (durables `notification-account-*`
and `notification-case-awaiting-approval`). It reads ids only (`userId`; `ownerId` and `documentId`; the grant's client
and accountant; `taxpayerId`), keeps one delivery record per (event, account, channel), and never copies a field, a name or
an address into a notice. `document.extracted` has no `eventId`, so the notice is made once per `documentId`. Nothing new is
published and no payload changed.

Constants and payload classes for Kotlin live in `libs/messaging` (`IdentityEvents`, `CaseEvents`,
`NotifyEvents` in `UsageEvents.kt`).

## Counters

`daily_counter(day date, metric text, tax_year int null, count bigint)`, primary key
(`day`, `metric`, `coalesce(tax_year, 0)`); `day` is the calendar day of `occurredAt` in
Europe/Sofia. Idempotency: `processed_event(event_id uuid primary key, seen_at)`, rows older than
8 days are deleted.

| Metric | From | Tax year |
| --- | --- | --- |
| `signups` | `user.registered` | none |
| `verified` | `user.verified` | none |
| `cases_started` | `case.created` | yes |
| `first_answers` | `case.answered` | yes |
| `documents_started` | `case.documents_started` | yes |
| `review_opened` | `case.review_opened` | yes |
| `prepared` | `case.prepared` | yes |
| `scans_read` | `document.extracted` with every field confidence ≥ 0.90 | none |
| `scans_needs_review` | `document.extracted` with any field below 0.90 | none |
| `scans_failed` | `document.failed` | none |
| `proposals_confirmed` | `case.proposal_confirmed` | yes |
| `fields_confirmed` | `case.proposal_confirmed`.`fieldsTotal` (added) | yes |
| `fields_corrected` | `case.proposal_confirmed`.`fieldsCorrected` (added) | yes |
| `emails_sent` | `notify.email.sent` | none |
| `emails_failed` | `notify.email.failed` | none |

## API (admin-service; the BFF exposes it under `/api/admin/usage`)

Roles from the access token: ANALYST and ADMIN. SUPPORT is refused.

- `GET /v1/usage/summary` → `{ "periods": { "today": {metric: n}, "7d": {...}, "30d": {...} } }`
- `GET /v1/usage/daily?from=YYYY-MM-DD&to=YYYY-MM-DD[&taxYear=2026]` (at most 366 days) →
  `{ "days": [{ "day": "2026-11-16", "metrics": {metric: n} }] }`, every day in the range present.
- `GET /v1/usage/funnel?from&to[&taxYear]` → `{ "steps": [{ "step": "signups", "count": n }, …] }`, the
  six funnel steps in order (`signups`, `verified`, `first_answers`, `documents_started`,
  `review_opened`, `prepared`).

With `taxYear`, metrics that have a year are limited to it; metrics without one (signups, scans,
emails) stay in. Delegated tokens (with `act`) are refused. Errors are problem details with codes
`missing_from`, `missing_to`, `invalid_date`, `invalid_range`, `range_too_long`, `invalid_tax_year`.
