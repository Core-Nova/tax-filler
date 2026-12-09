---
name: svc-notification-service
description: Contract and rules for notifications — email, push and SMS, deadline reminders and templates. Use when adding a message, a reminder schedule or a channel.
---

# notification-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (preferences, send log). Providers
behind interfaces: transactional email (EU region), Expo Push API for mobile,
SMS aggregator for one-time codes. Starts life as a module; split when volume
or release cadence demands.

**Builds alone:** `.\gradlew.bat :services:notification-service:check`; it depends on `libs/*` only, never on another service, and CI runs it only when it or a lib it uses changes.

## Contracts

- [events/notify.md](../../contracts/events/notify.md): the `notify.email.requested` command
- [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml): the events it consumes

## Responsibilities

- Turn domain events into messages using versioned templates (bg, en).
- Seasonal reminders computed per user from case status and the tax calendar
  (`skills/tax-law/bg-deadlines-and-penalties`).
- Channel preferences and unsubscribe; quiet hours (Europe/Sofia).
- Delivery log with provider message ids; retries with backoff; dead-letter queue.

## The email command (the only way to send email)

Services never send email themselves and never hold SMTP settings. They publish
`notify.email.requested` on the JetStream stream `NOTIFY` (24 h retention) through
`libs/messaging` (`JetStreamCommandPublisher`, `EmailRequested`), with the `messageId` as the
`Nats-Msg-Id` header. Schema: `contracts/events/notify.md`.

**The one approved exception: the firm's own correspondence.** E-mail a firm member writes to a client (draft, send,
schedule, reply from Triage) is sent by conversation-service from the firm's own mailbox, over its own SMTP settings
(`CONVERSATION_SMTP_*`; Mailpit locally), behind its `MailSender` interface (AX08 slice C,
[conversation-service SKILL](../conversation-service/SKILL.md)). That mail is conversation, kept as a `mail` record
with its sealed text; it is not a notice. Every system notice (sign-in, reminders, receipts, mentions, chat alerts via
`notify.requested`) stays here.

```
{ messageId, template, locale: "bg"|"en", recipient: { userId, email }, params: {...}, reason }
```

- **Templates are data.** `templates/<name>/` has `bg.html`, `bg.txt`, `en.html`, `en.txt`,
  `subject.yaml`, `params.yaml`; `templates/_layout/` is the shared frame. A new email is a new
  folder, not code. See the service README for the rules (placeholders, button, no images).
- **Unknown template: refused.** Params are checked against `params.yaml`: a param not listed is
  refused, a listed one is checked by kind (`link` on an allowed host, `first_name`, `date`).
  There is no kind for amounts or identifiers, on purpose.
- **Idempotent by `messageId`** through `message_log`. Refused messages are logged and acknowledged;
  provider failures retry (in process, then via the queue, then `dead`).
- **`message_log` has no address and no body**: template, locale, user id, status, provider id.
- Sender is behind `EmailSender` (SMTP, log-only, retrying decorator). Time comes from a `Clock`.
- Preview: `GET /dev/templates` and `/dev/templates/{name}/{locale}` exist only in profiles
  `dev` and `local`.

Templates in place: `verify_email` and `password_reset` (both used by identity-service; reset link valid 30 minutes, param
`link`), `delegation_invitation` (identity-service, PV10: a client invites an accountant; params `link` to the web app's
accept page with the code, `date` the last day the code works; filed under the inviting client's id), `firm_invitation`
(identity-service, AX04: a partner invites someone to join the firm; params `link` to `<web app>/firm/invitations/accept?code=...`,
`date` the last day; filed under the inviting member's id), `welcome` and
`password_changed` (templates only until their flows exist).

## Triggers

| Event | Message | Channel |
| --- | --- | --- |
| `notify.email.requested` (`verify_email`, from identity-service) | Verify address | email |
| `user.registered` | Verify address (SMS variant, later) | SMS |
| `document.extracted` | "We read your document, please confirm" | push |
| `case.awaiting_approval` (PV11; ids and version, the address looked up by `taxpayerId`; no template yet) | "Your accountant finished your return" | push + email |
| `case.approved` (PV11; planned) | "Your client approved the return" (to the accountant) | email |
| `delegation.granted` / `revoked` | Confirmation to both sides | email |
| `filing.recorded` | Filing saved; payment or refund next steps | email |
| Calendar: 1 March, 24 March, 30 March | Discount countdown, only if case not filed | push |
| Calendar: 15 April, 27 April, 29 April | Deadline countdown, only if not filed | push + email |
| Accountant digest | Clients waiting on them / on clients | email, weekly in season |

## Rules

- **No tax data in messages.** No amounts, no ЕГН, no employer names in email,
  SMS or push payloads: lock screens and inboxes are not private. Messages say
  "something is ready" and deep-link into the app.
- Security messages (new login, grant created, grant revoked) cannot be
  unsubscribed.
- Marketing needs separate, explicit consent from identity-service.
- Idempotent on `(event id, channel)`; an event replay must not double-send.
- Never send a deadline reminder to someone whose case is `filed` or `closed`.

## Tests

- Build test: every template renders in both languages with its sample params, every placeholder
  is in `params.yaml`, every param is used, no suspicious keys or words (`TemplateContentTest`).
- Template snapshot tests in both languages; link checker on deep links.
- Schedule tests with a fake clock across a full season, including the
  weekend-shifted deadline case.
- Idempotency test under redelivery.
- A lint rule that fails the build if a template references a tax-data field (`TemplateLinter`).
- End to end with real NATS and Mailpit: command in, email out, log row written
  (`EmailCommandEndToEndTest`).

## Usage events

Publishes `notify.email.sent` (provider accepted) and `notify.email.failed` (queue gave up after the last
delivery) on stream `NOTIFY`, payload `template` only, never the address (`DeliveryEventPublisher`).
Refused messages publish nothing. Contract: `contracts/events/usage.md`.

## Account erasure (M14)

Consumes `user.deleted {userId}` (durable `notification-service-user-deleted` on stream IDENTITY) and
deletes every `message_log` row of that user in one transaction; `erased_user(user_id, erased_at)` makes
it idempotent and `user.erasure_completed {userId, service: "notification-service"}` is written to the
outbox (`libs/messaging` `JdbcOutboxStore`, relayed every 2 s) the first time only. Switched off with
`taxfiller.notification.erasure.enabled=false` (tests).

## Data export (M14)

`GET /v1/users/me/export` returns the caller's message log rows (template, language, status, reason, times);
never an address, a body, a provider id, failure text or another person's row. It is the service's first
authenticated endpoint: `taxfiller.security.*` (`IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`) makes every path need a
bearer token except the health probes and `/dev/**` (which exists only in the `dev` and `local` profiles).
Owner in person only (403 `owner_in_person_required` for a delegate; `@Requires("account.export", resource = "self")`,
PV06). The dev template preview declares `@NoPermission` (dev and local profiles only); `EndpointAccessTest` checks every
endpoint declares one or the other. Service `MessageLogExportService`,
read-only `MessageLogExportRepository`, mapper `MessageExportMapper`; test `AccountExportTest`. The k3s
deployment needs `IDENTITY_JWKS_URI` in its config like the other services (`deploy/k8s/base`). Flow and file:
[contracts/events/export.md](../../contracts/events/export.md).
