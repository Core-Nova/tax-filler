---
name: svc-notification-service
description: Contract and rules for notifications — email, push and SMS, deadline reminders and templates. Use when adding a message, a reminder schedule or a channel.
---

# notification-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (preferences, send log). Providers
behind interfaces: transactional email (EU region), Expo Push API for mobile,
SMS aggregator for one-time codes. Starts life as a module; split when volume
or release cadence demands.

## Responsibilities

- Turn domain events into messages using versioned templates (bg, en).
- Seasonal reminders computed per user from case status and the tax calendar
  (`skills/tax-law/bg-deadlines-and-penalties`).
- Channel preferences and unsubscribe; quiet hours (Europe/Sofia).
- Delivery log with provider message ids; retries with backoff; dead-letter queue.

## Triggers

| Event | Message | Channel |
| --- | --- | --- |
| `user.registered` | Verify address | email / SMS |
| `document.extracted` | "We read your document, please confirm" | push |
| `case.status_changed → awaiting_client_approval` | "Your accountant finished your return" | push + email |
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

- Template snapshot tests in both languages; link checker on deep links.
- Schedule tests with a fake clock across a full season, including the
  weekend-shifted deadline case.
- Idempotency test under redelivery.
- A lint rule that fails the build if a template references a tax-data field.
