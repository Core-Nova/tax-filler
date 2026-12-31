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
- [openapi/notification.yaml](../../contracts/openapi/notification.yaml): `/v1/notifications/...` (AX11) and the export
- [catalogue/notifications.yaml](catalogue/notifications.yaml): every event key of `notify.requested`

## Responsibilities

- Turn domain events into messages using versioned templates (bg, en).
- Seasonal reminders computed per user from case status and the tax calendar
  (`skills/tax-law/bg/deadlines-and-penalties`).
- Channel preferences and unsubscribe; quiet hours (Europe/Sofia).
- Delivery log with provider message ids; retries with backoff; dead-letter queue.

**No tipping-off:** every `compliance.*` key has audience `member`, is `restricted` and links into the firm workspace, never a client contact or taxpayer; `CatalogueTest` checks the catalogue (V25) and `AudienceGuard` enforces it at dispatch (V27, section "The recipients' audience" below). The recipient is only an account id here, so the publisher declares who it is (`recipientAudience`); compliance-service must address firm members only and say so.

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
  refused, a listed one is checked by kind (`link` on an allowed host, `first_name`, `date`, `code`: 6 to 8 digits, a
  one-time code the reader types, AC07's `approval_code`; `version`: the label of a legal document, V15).
  A param marked `optional: true` (V15) may be left out: a template's optional params come all together or not at all
  (otherwise `PARAM_MISSING`), and the bodies print them only inside a section `{{#name}}...{{/name}}`, which is left out
  when they are absent (`Placeholders.resolveSections`; `TemplateLinter` refuses an optional param outside a section, a
  section on a required param and an optional param in a subject, and renders every template with and without them).
  There is no kind for amounts or identifiers, on purpose.
- **Idempotent by `messageId`** through `message_log`. Refused messages are logged and acknowledged;
  provider failures retry (in process, then via the queue, then `dead`). A delivery first takes a 60 s lease (`message_log.claimed_until`, V6):
  a second delivery of the same id that overlaps it (redelivery after the ack wait, a second replica, a duplicate publish) throws
  `MessageBusyException` and the queue brings it back later, so two deliveries never reach the provider together. `giveUp` never
  overwrites a `sent` or `refused` result.
- **What cannot be prevented (at-least-once).** A crash after the provider accepted the mail and before `sent` is written looks like
  a crash before the send: the next delivery after the lease sends again, one duplicate at most. The same holds for notices: a row
  left `sending` is taken again after 10 minutes. Both are accepted and covered by `IdempotentDeliveryTest`.
- **`message_log` has no address and no body**: template, locale, user id, status, provider id.
- Sender is behind `EmailSender` (SMTP, log-only, retrying decorator). Time comes from a `Clock`.
- Preview: `GET /dev/templates` and `/dev/templates/{name}/{locale}` exist only in profiles
  `dev` and `local`.

Templates in place: `verify_email` and `password_reset` (both used by identity-service; reset link valid 30 minutes, param
`link`; V15: `verify_email` also takes the optional `terms_version`, `terms_link`, `privacy_version` and `privacy_link`, the
versions the account accepted and their public texts, one line per language, left out for an account with no consent on
record; `VerifyEmailTemplateTest`), `delegation_invitation` (identity-service, PV10: a client invites an accountant; params `link` to the web app's
accept page with the code, `date` the last day the code works; filed under the inviting client's id), `firm_join_existing` (identity-service, AF56: a verified address signed up on a firm's page; param `link` to `<web app>/firms/<slug>/join`), `portal_invitation` (identity-service: a firm
invites a client's contact to its portal; the same params, `link` to `<web app>/portal/invitations/accept?code=...`), `firm_invitation`
(identity-service, AX04: a partner invites someone to join the firm; params `link` to `<web app>/firm/invitations/accept?code=...`,
`date` the last day; filed under the inviting member's id), `welcome` and
`password_changed` (identity-service, U06: after a password reset or a change while signed in). Account and security mails (U06, U07):
`email_change_confirm` (identity-service, G17a: to the new address, link to `<web app>/account?emailChange=...`, 24 h, single use,
confirmed by the same account signed in; params `link` and `date`, the last day) and `email_changed_notice` (to the old address after
the change; params `date` and `link` only, so it can never show the new address), `new_sign_in` and
`two_factor_changed` (identity-service; params `date` and `link`, never a device, place or code), `sign_in_method_changed`
(identity-service, GS07: sign-in with Google linked or unlinked; params `date` and `link` only, the same wording for both). Reminders from
filing-service (U08, U09): `document_ready` and `return_unfinished` (param `link` only; no document or return content), and `deadline_reminder` (O07: params `date`, the filing deadline, and `link`; category `reminders`, so an unsubscribe applies; no amounts or return content).
Accountant notice (V46): `accountant_terms_changed` (`date`, `link`; identity-service, 30 days before a material version of the
accountant terms or the data processing addendum applies, to partners and individual accountants; formal address, no
`close_link`, none of the consumer's choices). Legal notice (V07): `terms_changed` (identity-service, 14 days before any new version of the terms or a material one of the privacy notice applies; one wording for both, with the three choices of ЗЗП чл. 147б, ал. 2 and 3: accept, end the contract free of charge, or write within one month that one stays on the old terms; params `date`, the day it applies, `link`, the text, and (V16) `close_link`, the web app's account page where the account is deleted, which ends the contract ("End the contract" / "Прекрати договора"); category `transactional`). `welcome` has no flow yet. Accountant network (N12, N13): `documents_requested` and `return_awaiting_approval` (param `link`
only; category `transactional`), sent by this service itself from filing-service's case events (section "Case events to the
client" below), not through the command.

## Case events to the client (N12, N13)

Behind the flag `email.accountant_network` (default off; `NOTIFICATION_FLAGS_ENABLED`). Two durable consumers on the FILING
stream (`CaseMailKind`, `config/CaseMailRuntimeConfig`; off with `taxfiller.notification.case-mail.enabled=false`, as in tests),
tolerant readers (unknown fields and a newer `schemaVersion` ignored), hand ids to `CaseMailService`:

| Event (durable)                                                      | Template                   | Link                                | `messageId`                          |
| -------------------------------------------------------------------- | -------------------------- | ----------------------------------- | ------------------------------------ |
| `case.documents_requested` (`notification-case-documents-requested`) | `documents_requested`      | `<NOTIFICATION_WEB_BASE>/documents` | `documents_requested-<requestId>`    |
| `case.awaiting_approval` (`notification-case-awaiting-approval`)     | `return_awaiting_approval` | `<NOTIFICATION_WEB_BASE>/approval`  | `return_awaiting_approval-<eventId>` |

- Nothing when the flag is off (nothing recorded, so a later redelivery may still send), or when `actorId` is the client
  (`taxpayerId`): only the accountant's moves are told. No other status change is consumed (`case.status_changed`,
  `case.approved`).
- The address comes from `RecipientDirectory` (identity-service) at send time, never stored or logged; no address: nothing
  sent; identity away: the event is redelivered. The language is the account's `notification_preference.locale`, else `bg`.
- Sending goes through `EmailDispatchService`, so `message_log` (V6 lease) makes a redelivered event, or the same request
  published twice, one mail. `reason` is the event subject.
- Not built: "the client approved" to the accountant (`case.approved` carries the client as actor and no preparer id).

Tests: `CaseMailTest` (one mail per event, duplicates, flag off, own move, no address, identity away, tolerant reader, no
address in logs), `CaseMailTemplatesTest`.

## Deletion warnings (V17)

- `account_inactivity_warning` (params `date`, `link`; category `transactional`): requested by identity-service through
  `notify.email.requested` before an unused account is deleted (its SKILL, "Inactivity purge"; flag
  `privacy.inactivity_purge` there). Nothing to build here beyond the template.
- `draft_deletion_warning` (params `date`, `link`; category `transactional`): from filing-service's `case.draft_expiring`
  (durable `notification-case-draft-expiring` on the FILING stream, `config/DraftExpiryMailConfig`, off with
  `taxfiller.notification.draft-mail.enabled=false` as in tests; tolerant reader) through `DraftExpiryMailService`: the
  address from `RecipientDirectory` at send time (none: nothing sent), the language from the preferences (else `bg`),
  `link` `<NOTIFICATION_WEB_BASE>/return`, `messageId` `draft_deletion_warning-<eventId>`, `reason` `case.draft_expiring`;
  through `EmailDispatchService`, so a redelivery sends nothing more. No flag of its own: filing-service publishes only
  behind `privacy.draft_purge`, and a warning dropped here could not come back before the deletion. Not optional
  (a deletion notice cannot be unsubscribed from). Test: `DraftExpiryMailTest`; templates in
  `AccountAndReminderTemplatesTest`.

## Paid plan confirmations (V14)

Confirmation on a durable medium for a paid plan (ЗЗП чл. 50, 52а, 55, 57 `[verify]`; all wording is a draft until a lawyer has read it). Two
durable consumers on the BILLING stream (`PlanMailKind`, `config/PlanMailConfig`; off with `taxfiller.notification.plan-mail.enabled=false`, as in
tests), tolerant readers, never an amount, into `PlanMailService`:

| Event (durable)                                                        | Template                   | Link                             | `messageId`                             |
| ---------------------------------------------------------------------- | -------------------------- | -------------------------------- | --------------------------------------- |
| `billing.plan.purchased.v1` (`notification-billing-plan-purchased-v1`) | `plan_purchase_confirmed`  | `/account`, terms `/legal/terms` | `plan_purchase_confirmed-<purchaseId>`  |
| `billing.plan.withdrawn.v1` (`notification-billing-plan-withdrawn-v1`) | `plan_withdrawal_received` | `/account`                       | `plan_withdrawal_received-<purchaseId>` |
| `billing.plan.ended.v1` (`notification-billing-plan-ended-v1`, V42)    | `plan_contract_ended`      | `/account`                       | `plan_contract_ended-<purchaseId>`      |

- **What was sold** (V42, ЗЗП чл. 49, ал. 8 `[verify]`): from the event's `texts` (the reader's language) and `trader`, the
  purchase mail names the plan, what it includes, the VAT and term statements, the seller, the return of a one-return plan and
  the model withdrawal form (kind `plan_text`: billing refuses at start-up what it would not take). No amount: the price is in
  the full confirmation billing-service stored with the contract, unchanged since, and the mail links to it
  (`/account?confirmation=<purchaseId>`). The params are one group, absent for an event from before V42.
- **Not marketing, not suppressible:** category `transactional` (not `optional`), so no unsubscribe or preference applies; only a hard bounce
  or a complaint on the suppression list holds them back, as for every non-security mail.
- **No flag of its own (decision):** billing-service publishes both events only behind `billing.withdrawal` (off), so nothing arrives while it is
  off; a flag here could drop a legally required confirmation that an acknowledged event can never bring back. The switch for tests and operations is
  the runtime property above, not a behaviour flag.
- One mail per purchase and kind (the `messageId` uses the purchase, not the event id), through `EmailDispatchService` and the `message_log` lease; the
  address comes from identity-service at send time and is never stored or logged; no address: nothing sent (warned, event acknowledged);
  identity away: redelivered. Language: the account's notification preference, else `bg`.
- **The receipt repeats the statement** (ЗЗП чл. 52а, ал. 5): `plan_withdrawal_received` has the day and the time of receipt
  and, from the event, the name the person gave, the plan's key, the day of the contract and the address the mail goes to
  (kinds `time`, `person_name`, `plan_key`, `email`, made for this mail only). The law needs them; an amount it does not, so
  none is there. The four are one `group` of optional params: an event of a text before 2027-01 has no name and gets the
  receipt without the sentence. `person_name` takes exactly what billing-service takes, so no receipt is refused. The
  sentence is the client's `plans.confirm.statement`; change both together. Sent at once: billing's outbox relay (2 s), this
  consumer, no digest, preference or quiet hour in between; a failure is redelivered until it succeeds.
- Dates are shown as the person saw them, in `taxfiller.notification.plan-mail.zone` (Europe/Sofia). The withdrawal end is exclusive, so
  `withdrawal_date` is the day of `withdrawalEndsAt` minus one nanosecond. The purchase mail names the contract day, the start day, the last day to
  withdraw, the online withdrawal function (account page) and the model withdrawal form (terms), and with `earlyStart` the express request and the
  acknowledgement with their text versions and days (the four optional params come together). The withdrawal mail names the day the statement was
  received and its version, and with `refundDue` the refund day (received day plus `plan-mail.refund-days`, 14 `[verify]`, by the payment means
  used). No amount or price in either mail (no param kind exists for one). A malformed event, or an early start without its four fields, is
  dropped with a warning.
- **Erasure:** nothing new is stored; the `message_log` rows (template, locale, user id, status) are erased with the account like every other mail's.

Tests: `PlanMailTest` (each event, dates in the Sofia zone, early start, refund day, duplicates under another event id, flags off, no address,
identity away, tolerant reader, malformed events, no address in logs), `PlanMailTemplatesTest`.

## Notices to a person's own account (O05)

Behind the flag `notifications.account_events` (default off; `NOTIFICATION_FLAGS_ENABLED`, no targeting key: these notices have no
firm). Four durable consumers (`AccountEventKind`, `config/AccountEventConfig`; off with
`taxfiller.notification.account-events.enabled=false`, as in tests) plus the approval notice on the existing case-mail consumer,
all tolerant readers that read ids only, through `AccountEventMapper` into `AccountNoticeService`, which sends a catalogue command
with the nil firm id (`NoticeCommand.NO_FIRM`) through the same `NoticeRequestService` as `notify.requested`. So the account's own
per-channel settings, quiet hours, the in-app list (`/v1/notifications/inbox`) and the delivery records (one per event, account and
channel: a redelivered event sends nothing twice) apply unchanged. The firm's defaults, mutes and "urgent only" do not: there is no firm.

| Event (durable)                                                       | Catalogue key (audience `account`)                   | Who                                          | Channels (default)                                                                       | Link                                   |
| --------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------- |
| `user.verified` (`notification-account-verified`)                     | `account.verified`                                   | `userId`                                     | in-app; push, e-mail allowed, off                                                        | `/account`                             |
| `document.extracted` (`notification-account-document-read`)           | `document.read`                                      | `ownerId`; none for `source: import` (K19)   | in-app, push; e-mail allowed, off                                                        | `/documents/{documentId}/check`        |
| `case.awaiting_approval` (`notification-case-awaiting-approval`, N13) | `case.approval_requested`                            | `taxpayerId`, not for their own move         | in-app, push (the e-mail is the `return_awaiting_approval` template and is not optional) | `/approval`                            |
| `identity.grant.created.v1` (`notification-account-grant-created`)    | `delegation.granted` / `delegation.granted_delegate` | client / accountant                          | in-app, push, e-mail                                                                     | `/delegations` / `/accountant/clients` |
| `identity.grant.revoked.v1` (`notification-account-grant-revoked`)    | `delegation.revoked` / `delegation.revoked_delegate` | the side that did not end it; both on expiry | in-app, push, e-mail                                                                     | `/delegations` / `/accountant/clients` |

- The four delegation keys are `urgent` (never held for the digest, they pass "urgent only"), not `locked`: the person may switch a channel off.
- `document.extracted` has no `eventId`: the id of the notice is derived from `documentId`, so a document gives one notice however often it is scanned again.
  `user.verified` and the grant events carry `eventId`; the approval notice uses the event's `eventId`.
- `NoticeRequestService` refuses (`wrong_audience`, counted) an `account` key sent with a firm and a firm key sent with the nil firm, so
  `notify.requested` cannot be used to reach the account keys.
- The notice texts are fixed and generic (no document name, accountant name, year, amount); the link is the only variable part.
- Not built: a notice to the accountant when the client approved (`case.approved`); "document could not be read" (`document.failed`).

Tests: `AccountEventsTest` (each trigger, redelivery, settings off, flag off, language, malformed payloads, audience guard, no personal data in text, rows or logs), `CatalogueTest`.

## The catalogue path (AX11): `notify.requested`

The firm services (work, conversation; later practice, billing, compliance) publish `notify.requested`
`{eventId, firmId, eventKey, recipientIds, refs}` with account ids and id refs only. The durable consumer
`notification-notify-requested` (NOTIFY stream, tolerant reader) hands it to `NoticeRequestService`:

- **Catalogue** (`catalogue/notifications.yaml`, data shipped in the jar): per key the audience (`member` or portal
  `contact`), the allowed channels (`email`, `push`, `sms`, `viber`, `in_app`) with their default, `locked`, the app
  path (`{ref}` parts filled from `refs`; a missing ref sends the person to the audience home) and fixed text in
  bg and en. Texts have no placeholders and no names, amounts or quoted content (`CatalogueLinter` in the build test).
- **The notices of the firm's work** (`work.job.*`, `work.request.sent|completed`, `work.approval.*`, `work.timesheet.approved`,
  `work.proposal.signed`) come as `notify.requested` from work-service (`WorkNotices`, AX11), which knows the people; this service does
  not read the `work.*` events. A key nobody sends must not be in the catalogue: people would set a switch that does nothing.
- **`always`** (V48, only with `locked`; the build test refuses it alone): the key is sent also while `firm.notifications` is off for the
  firm. Only the three `firm.deletion_*` keys of identity-service have it: a partner must hear of the deletion of the firm's data in
  time to stop it. With the flag off the in-app list is not served; the e-mail goes.
- **Unknown key: refused and counted** (`notification.refused{reason=unknown_key}`), nothing stored or sent. Also
  refused: refs that are not ids, the flag `firm.notifications` off for the firm (`flag_off`); bad recipient ids are
  counted one each.
- **The recipients' audience (V27)**: the command may declare `recipientAudience` (`member` or `contact`, one value for all
  its recipients). `AudienceGuard` (after the flag check, before anything is planned): declared and not the key's
  audience, or not a known code, is refused `audience_mismatch` on every key; a `restricted: true` key (today
  `compliance.aml.rereview_due` and `compliance.aml.id_expiring_30|_7|_expired`, AF33; every `compliance.*` key must be, `CatalogueTest`; never an `account` key,
  `CatalogueLinter`) without it is refused `audience_undeclared` while `notifications.audience_strict` is on for the firm,
  and sent and counted `notification.audience.would_refuse{reason}` (warning with event id, key and code) while it is off.
  No declaration on any other key: unchanged. A refusal is acknowledged, counted in `notification.refused`, never retried,
  nothing stored or sent. **Strict mode is off by default because no publisher sends the field yet** (`libs/messaging`
  `NotifyRequested` lacks it; compliance-service's `ComplianceSweeps` sends the AML notice without it); switch it on once
  they do and `would_refuse` stays at zero. The publisher's declaration is trusted: this service cannot read firm
  membership itself (identity's contact points carry no role). Tests: `AudienceGuardTest` (every restricted key),
  `AudienceEnforcementTest` (end to end).
- **Preferences per account**: language, quiet hours (Europe/Sofia) and per key and channel on/off; absent = catalogue
  default; a locked key keeps its defaults. Push, SMS and Viber wait for the end of quiet hours; e-mail and in-app go
  at once. The preference is checked again when a held delivery is sent.
- **Delivery records** (`notification_delivery`): one per (command, account, channel), so a redelivered command sends
  nothing twice; status `scheduled`, `sending`, `retrying`, `sent`, `failed`, `dead`, `skipped` with a code (`no_address`,
  `no_device`, `no_phone`, `preference_off`, `quiet_hours`, the exception class). No text, no address. Failures retry
  with backoff (30 s doubling, 5 attempts, then `dead`) through `DeliveryService.runDue` (timer every 5 s, `for update skip locked`).
  In-app rows are the inbox (`read_at`).
- **Channels** are `ChannelAdapter`s in a list (`service/channel`): in-app; e-mail through `EmailSender` in the shared
  layout; push through `PushSender` (`ExpoPushSender`, data `{key, url}` with `taxfiller://` deep links; devices Expo
  reports `DeviceNotRegistered` are removed); `SmsSender` and `ViberSender` (AF22, "Text channels" below; no vendor chosen, no
  credentials in the repository). Addresses and phone numbers come from `RecipientDirectory` at send time and are
  never stored or logged (section "The recipient's address" below).
- **Device tokens** (`device_token`): Expo tokens sealed with AES-256-GCM (`NOTIFICATION_TOKEN_KEYS`, device id as
  associated data) plus an HMAC index to find a re-registration (looked up under every configured key, P07); never
  returned, logged or put in an event. Key rotation (runbook 5.2): the re-seal job (`DeviceTokenReseal`, every 5 min,
  `NOTIFICATION_RESEAL_*`) re-seals tokens and their index under the active key (compare-and-set); a stale twin of a
  device already under the active key is deleted. Log line `sealed rows by key id`, gauge
  `taxfiller.sealed.rows.old_key`. `NOTIFICATION_ADDRESS_HASH_KEY` has no key id and is not rotatable. Test `KeyRotationTest`.
- **HTTP** (SELF, `account.manage`, owner in person; a person's own routes below are open whatever `firm.notifications` says
  (O06, "Push through Expo" below); the firm routes of AF20 differ): `GET|PUT /v1/notifications/preferences`, `GET|POST /v1/notifications/devices`, `DELETE /v1/notifications/devices/{id}`
  (sign-out), `GET /v1/notifications/inbox`, `POST /v1/notifications/inbox/{id}/read`. An inbox item carries `audience` (AF45:
  `team` or `clients`, the firm's Updates tab, from the key's `updates:` in the catalogue; `all` for a key that has none: a
  contact's or an account's notice). It is a fixed label of the key, no content; the record to open is the `path` (ids only).
- **The portal's Notifications page (AF61)**, behind the flag `portal.notices_page` (default off; off: both routes 404 before the
  access check, `NoticesPageFlagGate`; the other routes answer as before): `GET /v1/notifications/sent?limit=&before=` (the caller's own
  delivery rows grouped by command into `{items[{eventId, eventKey, at, readAt, link, channels[{channel, status, at}]}]}`, newest
  first; `at` is the command's earliest row, `before` an instant to page on (the `at` of the last item), `limit` 1 to 100; rows hold
  no text and no address and neither does the answer; `readAt` is the in-app row's, set by the inbox `read` route; `SentService`)
  and `GET /v1/notifications/catalogue?audience=contact|account&locale=bg|en` (`{keys[{key, label, title, body, smsText,
channels{defaults}}]}`; only keys of the asked audience, `member` or an unknown audience is 400 `unsupported_audience`, so a
  contact or an account never receives member-only keys, the `compliance.*` keys included; `smsText` is the one `notice` text
  line with a link to the audience's home, null for a key that allows neither SMS nor Viber; `NoticeCatalogueService`). Both need
  `account.manage` on SELF like the other own routes. Test `NoticesPageTest`.
- **The nine keys of the individual client journey (AF61)** are plain catalogue entries (`practice.lead.self_signup` member;
  `practice.proposal.to_sign`, `work.request.item_rejected`, `work.request.missing`, `work.request.item_available`,
  `work.return.filed`, `billing.invoice.issued` contact; `case.tax_to_pay`, `case.refund_due` account) with the defaults of the
  design table: in-app, push and e-mail as listed there, SMS never, Viber only offered (off by default, the person opts in) on
  `work.return.filed` and `case.tax_to_pay`. They need **no flag of their own**: a key nobody sends does nothing; the sender
  (practice-, work-, billing-, filing-service) is behind its own flag. The audience guard (V27) reads the audience from the entry,
  so a command that declares another audience is refused `audience_mismatch`; an `account` key is accepted only as an account
  event (nil firm id). Texts are neutral: no names, amounts, rates or dates. Test `CatalogueTest`, `NoticesPageTest`.
- `firm_invitation` and the other `notify.email.requested` templates stay outside the catalogue: they go to an
  address the sender holds (often someone without an account yet), so preferences cannot apply.
- Erasure (`user.deleted`) also deletes the account's preferences, settings, e-mail preferences, devices, delivery records and suppression rows that point at it.

Tests: `NoticeRoutingTest` (routing through fakes: preference off, quiet hours, unknown key, flag off, retries,
redelivery, gone devices, no address/phone/token in logs, outbox or events), `NotificationApiTest`, `CatalogueTest`,
`PushProviderTest`, `ArchitectureTest`.

## Push through Expo (O06)

Behind the flag `notifications.push` (default off; `NOTIFICATION_FLAGS_ENABLED`, no targeting key). Off: a push delivery is
skipped `push_off`, no ticket is made, the receipts are not read; devices can still be registered (so switching the flag on later
reaches them). The provider is `NOTIFICATION_PUSH_PROVIDER`: `log` (default; `LogOnlyPushSender` accepts and forgets, so a local
run or a test never calls Expo) or `expo` (HTTPS to `EXPO_PUSH_URL`, default `https://exp.host/--/api/v2/push/send`; receipts
go to the same host's `getReceipts`, `expoReceiptsUrl`). Everything is behind the interfaces `PushSender`, `PushReceipts` and the
`ExpoTransport` function, with fakes in `NoticeTestSupport` and a fake HTTP server in `ExpoHttpTest`.

- **Message**: the catalogue's generic title and body and `data {key, url}` (the `taxfiller://` deep link of the catalogue path); nothing
  else (`ExpoPushSender`: keys `to`, `title`, `body`, `data`, `sound`). The app reads `data.url`.
- **Token**: `ExponentPushToken[...]` (or `ExpoPushToken[...]`), 8 to 200 characters of `A-Za-z0-9_-` inside the brackets, else 400
  `invalid_device_token`; stored sealed (AES-256-GCM, device id as associated data) with an HMAC index; never returned or logged.
  The app removes its device on sign-out (`DELETE /v1/notifications/devices/{id}`), erasure deletes all of the account's devices.
- **Limits and retries**: at most 100 messages per Expo request (`ExpoPushSender`, chunks). An HTTP error from Expo (429 and 5xx
  included) throws `PushProviderException("expo_http_<status>")` (code only), so the delivery record goes `retrying` with the usual
  backoff (30 s doubling, 5 attempts) and ends `failed` after the last. A send where Expo accepted no device is `failed`
  `push_not_accepted` (retried); where every device was gone it is `skipped` `no_device`.
- **Tickets and receipts**: each accepted message has an Expo ticket, kept in `push_ticket` (V7: ticket id, device id, time; no token,
  no text; deleted with the device). `PushReceiptService.runDue` (timer `PushReceiptScheduler`, every 5 minutes,
  `taxfiller.notification.push-receipts.interval-ms`) asks Expo for the tickets at least 15 minutes old (up to 1000), settles each: ok
  deletes the ticket; `DeviceNotRegistered` deletes the device (and with it its tickets); any other error code is logged (code only,
  `push receipt error code=`) and the ticket dropped; a ticket with no receipt yet waits and is dropped after 24 hours (Expo keeps
  receipts that long). A `DeviceNotRegistered` in the send answer itself removes the device at once, as before.
- **Not built**: no per-device language or sound; no retry of a single failed device inside a request (the whole delivery retries, so a
  device that already got the push may get it twice, at most once per retry; accepted).

Tests: `ExpoHttpTest` (fake HTTP server: body, header, chunks of 100, 429 and 500, receipts), `PushReceiptTest` (tickets,
receipts, `DeviceNotRegistered`, other errors, young and old tickets, flag off, erasure through the device), `PushProviderTest`,
`NotificationApiTest`.

## Delivery channels, retries and dead letter (AF22)

`ChannelAdapter` (`service/channel`) is the delivery-channel interface: `deliver(accountId, notice)` returns `Sent(providerId)`,
`Skipped(code)` or `Failed(code, retryable)` (or throws `ProviderFailureException(code, retryable)`). Adapters: in-app, e-mail
(wraps `EmailSender`), push (wraps O06's `PushSender`), SMS, Viber. Which channels an event uses is the account's grid (catalogue
default, firm default, own choice; AF20), unchanged.

- **Text channels**: `SmsSender` / `ViberSender` have three providers (`NOTIFICATION_SMS_PROVIDER`, `NOTIFICATION_VIBER_PROVIDER`):
  `log` (default; accepts and forgets), `dev` (`DevSinkTextSender`: last 200 messages kept in memory, never over HTTP, log line has
  the id and the length only) and `http` (`HttpTextProvider` + `JdkTextTransport` to `NOTIFICATION_SMS_URL` / `NOTIFICATION_VIBER_URL`,
  optional bearer `..._TOKEN`; body `{channel, to, text}`, answer `{id}`; a blank URL stops the start). The vendor is an owner
  decision: a vendor with another wire format goes behind a relay or a new `TextTransport`; nothing else changes. Nothing in tests or
  defaults calls an external service.
- **Flags** `notifications.sms` and `notifications.viber` (default off, not firm-targeted): off, the delivery is skipped `sms_off` /
  `viber_off`. A number that is not E.164 is skipped `invalid_phone`. The number comes from `RecipientDirectory` at send time and is
  never stored or logged (identity-service gives only a verified number, AF21; none: `no_phone`).
- **Failures**: retryable (provider down, 408, 429, 5xx, no answer) are retried with the usual backoff (30 s doubling, 5 attempts) and
  end `dead` (the dead letter: final, kept, with the code); permanent (any other 4xx, an answer with no id, `retryable=false`) end
  `failed` at once, without retries. Failure codes only: `http_503`, `provider_unreachable`, `provider_no_id`, an exception class.
- **Idempotency**: one `notification_delivery` row per (event id, account, channel) (unique key); a redelivered event sends nothing
  twice. A crash after the provider accepted and before `sent` is written can still send once more (at-least-once, as for e-mail).
- **Status for the settings**: `GET|PUT /v1/notifications/preferences` carries `deliveries`: per channel (not in-app) how the newest
  delivery of the caller ended (`sent`, `retrying`, `failed`, `dead`, code, time). Codes and times only.

Tests: `TextProvidersTest` (fake HTTP provider, both channels, status mapping, dev sink), `TextChannelsTest` (flags, numbers, retry,
dead letter, permanent failure, idempotency, status in the preferences), `NoticeRoutingTest`, `IdempotentDeliveryTest`.

## Phone texts: fixed texts, Viber opt-in, STOP and costs (AF21)

- **Fixed texts only** (`catalogue/texts.yaml`, `TextTemplates`): SMS and Viber never carry a notice's own words. Every
  catalogue notice is the text `notice` ("Ново съобщение от вашия счетоводител: {{link}}" / "New message from your accountant:
  {{link}}"); the command `notify.sms.requested` may use only `use: command` texts (`verify_phone`, "{{code}}"). Placeholders
  are `link` and `code` only, each text uses exactly the ones it declares; anything else stops the start
  (`TextTemplatesTest` is the guard).
- **Viber first, SMS as fallback** (`service/channel/TextDelivery`, `SmsChannel`, `ViberChannel`): with both text cells of a key
  open, only the Viber delivery is planned (`NoticeRequestService.textRouted`), so a person gets one text. The Viber delivery goes
  by Viber when `notifications.viber` is on and the person opted in (`text_preference.viber_opt_in`, off by default), else by SMS
  (`notifications.sms`); a permanent Viber refusal (`retryable=false`: not a Viber user, blocked) falls back to SMS at once, a
  retryable one is retried as Viber. With neither usable it is skipped `viber_off` / `viber_not_opted_in`.
- **STOP**: `POST /v1/webhooks/text-events` (provider-neutral `{eventId, type, phone}`, public path, `@NoPermission`): the same
  checks as the e-mail events (413, `X-Signature` hex HMAC-SHA256 of `X-Timestamp` + `.` + body under
  `NOTIFICATION_TEXT_EVENTS_SECRET`, 5 minutes skew, 401 `invalid_signature`; 503 `text_events_unavailable` without
  `NOTIFICATION_ADDRESS_HASH_KEY`; 400 `invalid_event`); event ids are kept 30 days (`text_event`), a replay does nothing. `stop`
  puts HMAC-SHA256(`phone-number:` + number) under the address hash key in `text_stop`; other types are ignored. A stopped number
  is skipped `stopped` on both text channels. `GET|PUT /v1/notifications/preferences/texts {viberOptIn, stopped}` (SELF,
  `account.manage`) shows and changes the opt-in and the stop of the caller's verified number (409 `no_phone`, 503
  `address_unavailable`); `stopped: false` is the only way to opt in again.
- **Verification codes** (`notify.sms.requested`, durable `notification-sms-requested`, `TextRequestedListener` ->
  `TextCommandService`; off in tests with `taxfiller.notification.texts.commands-enabled=false`): `notifications.sms` on, E.164,
  a `command` text with exactly its params (`code` 6 to 8 digits), by SMS. Like security e-mail after a complaint, a code the person
  asked for in that moment also goes to a stopped number. Refused commands are logged with a code and dropped; a retryable
  provider failure redelivers. No message log row (the stream's `Nats-Msg-Id` de-duplicates).
- **Costs per firm** (`text_cost`, `TextCostService`): one row per text sent: the channel actually used, parts (SMS: GSM-7 160 /
  153, else 70 / 67; Viber 1), unit price and currency from `NOTIFICATION_TEXT_PRICE_SMS`, `NOTIFICATION_TEXT_PRICE_VIBER`,
  `NOTIFICATION_TEXT_CURRENCY` (decimals, default 0 and EUR until the owner picks a vendor), amount, and the firm of the notice
  (null for a person's own message such as a code). No account, number or text. `GET /v1/notifications/text-costs?month=yyyy-mm`
  (`firm.manage` on the active firm: the partners; 404 while `firm.notifications` is off) gives the month's sums per channel.
- **Erasure**: `text_preference` is erased with the account; `text_stop` and `text_cost` hold no account id.
- Tests: `TextFallbackTest` (fallback order, fixed text, stop and opt-in again, costs without personal data, code command),
  `TextEventsTest` (signature, replay, malformed), `TextTemplatesTest`, `TextChannelsTest`, `NoticeRoutingTest`.
- BFF routes and the app's switches (Viber opt-in, stop/allow) are built (AF21 slice 2: BFF `/api/v1/notifications/preferences/texts`, app `/account/phone`).
- Next slice (not built): the vendor adapter or relay (owner's choice, with real prices), gateway routing of the webhook, a real-phone test, a browser spec (Playwright).

## The recipient's address

`HttpRecipientDirectory` asks identity-service `GET /v1/internal/accounts/{id}/contact-points` for every send, with this
service's own client `taxfiller-notification-service` (client credentials, scope `contact-points:read`; `IdentityTokenSource` keeps
the token in memory until 30 s before it expires and replaces it once after a 401). Limits: 1 s to connect, 2 s for an answer.

- **"Has no address" and "could not ask" are different.** Only a readable 200 with `email: null` is `no_address`. Anything else
  (down, slow, 401 after a new token, 403, 404, 5xx, unreadable) throws `RecipientDirectoryUnavailableException`: a delivery is
  retried with the usual backoff (and ends `failed` after the last attempt, never `no_address`), the digest gives its claim back
  and its rows stay held. After a call without any answer, calls in the next 5 s fail at once.
- **The address is never stored, cached, logged or put in an exception**; reasons are codes. Keep `ContactPoints.toString` blind.
- `phone` is the account's verified number (AF21; null while identity's `identity.phone_number` is off): no number, `no_phone`.
- **Settings**: `NOTIFICATION_IDENTITY_URL`, `NOTIFICATION_SERVICE_CLIENT_SECRET`. A blank URL, or in development a blank secret,
  gives `NoRecipientDirectory` (everything `no_address`) and a warning at start. Behind an https issuer a blank or development
  secret stops the start.

Tests: `RecipientDirectoryTest` (HTTP, token, wiring), `RecipientDeliveryTest` (notice and digest while identity is away).

## Meeting invitations (AF16)

`notify.calendar_invite.requested` (from work-service, flag `firm.calendar` there and `firm.notifications` here; durable
`notification-calendar-invite`) makes one mail per person: template `meeting_invite` or `meeting_cancelled`, locale from the
person's preferences, address from identity at send time, and an attachment `invite.ics` built by `IcsWriter` (RFC 5545:
UID, SEQUENCE, VTIMEZONE for Europe/Sofia, ORGANIZER, ATTENDEE with RSVP, VALARM, folded and escaped lines). The mail request
model got `attachments` (additive). The reminders of meetings use the catalogue keys `work.meeting.reminder` and
`work.meeting.reminder_contact`. Details: `contracts/events/notify.md`.

## Preferences per person (AF20)

The firm routes (`firm-defaults`, `controls/...`) are behind `firm.notifications` (404 while it is off for the firm); a person's own
routes `preferences`, `devices` and `inbox` are not (O06: they also serve the notices to a person's own account, O05, who has no
firm; before O06 they answered 404 for everyone while the firm flag was off, which hid those notices). What each kind of notice
needs is checked where it is made: `notifications.account_events` for the `account` keys, `firm.notifications` for firm keys
(`flag_off`), `notifications.push` for the push channel. The digest also has its own flag `notifications.digest` (default off).
One pure decision, `DeliveryPolicy.verdict` (`service/DeliveryPolicy.kt`), is used when a command is planned and again
when a delivery is sent, so a change made while a delivery waits (quiet hours, retry) still applies.

- **Catalogue marks** (`catalogue/notifications.yaml`): `urgent: true` (today `billing.invoice.overdue`,
  `compliance.aml.rereview_due`) and `mention: true` (`conversation.mention`). A `locked` key (security) counts as urgent.
  `CatalogueEntry.isUrgent` = locked or urgent; `breaksMute` = urgent or mention.
- **Precedence of the grid** (`AccountPreferences.enabled`): the account's own setting, else the firm's default, else the
  catalogue default; a locked key keeps its catalogue default. The firm is the one of the command (`firmId`) or of the
  caller's token (`ws` with `ws_roles`, `FirmClaims`; a solo `ws` without them is no firm, and the flag is not targeted by it); no firm, no firm default. `default` in the preferences API is what the cell would be without
  the account's own choice, `source` is `own`, `firm` or `catalogue`. A `reset` setting deletes the own row.
- **Firm defaults** (`notification_firm_default`): `GET /v1/notifications/firm-defaults` needs `firm.read` and
  `PUT` needs `firm.manage` on the active firm (`ResourceTypes.ACTIVE_FIRM`; no new permission). The firm is never a
  request field. The same checks as the own grid (known key, allowed channel, not locked); `reset` goes back to the
  catalogue default. It writes the firm's rows only: no account's own choice is ever rewritten, so a member who chose keeps
  the choice and the others follow the new default. (`FirmDefaultsService`; no audit trail of who changed it yet.)
- **Mute** (`notification_mute`, per account and firm): `kind` `client` (matches the command's `clientId` ref) or
  `thread` (`threadId`), optional `until` (future, under a year, up to 200 mutes). `PUT /v1/notifications/controls/mutes`,
  `DELETE .../mutes/{kind}/{sourceId}`, `GET /v1/notifications/controls` (SELF, `account.manage`, the token's `ws`; 404
  without a firm). A muted source gets no push, SMS, Viber or e-mail (not planned; a waiting one is skipped `muted`); the in-app
  record is made. Urgent, security and mention notices pass. Ended mutes are ignored and removed on the next save.
- **Urgent only** (`notification_firm_mode`, per account and firm; `PUT /v1/notifications/controls/urgent-only`): non-urgent
  notices are not planned for push, SMS, Viber and e-mail (skipped `urgent_only` when waiting). The in-app list is not
  filtered: it always shows every notice the grid allowed, whatever is muted or urgent only. A mention is not urgent.
  Other firms of the same account are unaffected.
- **Daily digest** (`notification_digest`; `digest: {enabled, hour}` in `PUT /v1/notifications/preferences`, hour 0 to 23
  in Europe/Sofia; 400 `invalid_digest_hour`, `digest_unavailable` while the flag is off). With a digest, a non-urgent
  e-mail is planned as status `held` (`DeliveryPolicy.holdsForDigest`; urgent mail, push and in-app are not held).
  `DigestService.runDue` (timer `DigestScheduler`, every 60 s, `taxfiller.notification.digest.interval-ms`) takes the
  accounts whose hour has come on the Sofia date of the injected clock and that have held mail from before today's digest
  time; later mail waits for the next day. **Replica safety**: the day is claimed with one conditional update of
  `notification_digest.last_day` (`DigestRepository.claim`), so one replica sends; a failed send gives the claim back and
  the rows stay held. Nothing is claimed or sent when nothing is waiting. Clock changes: the due test is "local hour >= the
  chosen hour and no digest for the local date", so a skipped hour fires at the first moment after it and a repeated hour
  fires once. The mail is the template `notification_digest` (bg, en, HTML and text; category `digest`, optional, so
  `List-Unsubscribe` and the unsubscribe link apply): one line per kind (`ParamKind.COUNTS`: `<count><TAB><catalogue label>`)
  and one link; no name, amount, id or message text. It goes through `EmailSendPolicy`: a suppressed address or an
  unsubscribed `digest` category ends the held rows as `skipped` (`complaint`, `hard_bounce`, `unsubscribed`); no address ends
  them `no_address`. Switching the digest off, or the flag going off (the sweep releases them), turns held rows back into
  `scheduled` so they go out on their own. Held rows ended `sent` carry the digest's provider id.
  When the digest is made the delivery policy is asked again for every held row (`DigestService.screen`): a client or thread muted,
  or "urgent only" switched on, after the mail was held keeps it out of the counts, and the row ends `skipped` with the code
  (`muted`, `urgent_only`, `preference_off`).
- **Erasure**: `notification_mute`, `notification_firm_mode` and `notification_digest` are in
  `JdbcErasureRepository.ERASED_TABLES`; `notification_firm_default` holds no account.

Tests: `DeliveryPolicyTest` (rules, no database), `ControlsRoutingTest` (end to end with fakes, firm isolation),
`ControlsApiTest` (HTTP, permissions, firm isolation), `DailyDigestTest` (fake clock, DST, replicas, policy),
`CountsParamTest`, `CatalogueTest`, `UserErasureCoverageTest`.

## Suppression list, bounces and complaints (U12)

Behind the flag `notifications.email_suppression` (default off; read through the flag client, no targeting key).

- **Webhook** `POST /v1/webhooks/email-events`, provider-neutral: one event `{eventId, type, email, providerMessageId?}`
  with `type` `hard_bounce`, `soft_bounce` or `complaint` (other types are acknowledged and ignored); a relay maps the
  provider's own format. No bearer token: `X-Signature` is the hex HMAC-SHA256 of `X-Timestamp`, a dot and the exact body bytes
  under `NOTIFICATION_EMAIL_EVENTS_SECRET` (`HmacEmailEventSignature`, the pattern of conversation-service's
  `HmacInboundSignature`, not a dependency). Order: size (413), signature and time within 5 minutes (401 `invalid_signature`,
  also for every call while no secret is configured), hash key (503 `suppression_unavailable`), body (400 `invalid_event`).
  Replay-safe: the event id is kept in `email_event`, a repeat answers 202 and does nothing. The webhook records events
  whatever the flag says, so the list is filled before the flag is switched on.
- **Store**: `email_suppression(address_hash, reason, user_id)`; `address_hash` is the HMAC-SHA256 of the lower-cased address under
  `NOTIFICATION_ADDRESS_HASH_KEY` (`HmacAddressHasher`). The address is never stored or logged; changing the key empties the list in
  effect. `user_id` is the account of `providerMessageId` when `message_log.provider_id` knows it, so the erasure can reach the row.
  A hard bounce is never downgraded to a complaint; a soft bounce changes nothing.
- **The senders check it**: `EmailSendPolicy` (used by `EmailDispatchService`) and `EmailChannel` (catalogue path, skipped as
  `suppressed`). A hard bounce stops every e-mail; a complaint stops everything except security mail. The message log records
  `suppressed` with the reason code in `failure`. Security mail is the templates whose `params.yaml` says `category: security`:
  `verify_email`, `password_reset`, `password_changed`, `new_sign_in`, `two_factor_changed`, `sign_in_method_changed`,
  `email_change_confirm`, `email_changed_notice`, `break_glass_opened` (`TemplateCategoryTest`).

## Categories, one-click unsubscribe and e-mail preferences (U11)

Behind the flag `notifications.email_unsubscribe` (default off): off, the routes below answer 404, no header is added and a stored
preference is not applied.

- **Category per template** (`category:` in `params.yaml`, required): `security` and `transactional` (invitations, welcome) are never
  optional; `reminders` (`document_ready`, `return_unfinished`) and `digest` (`notification_digest`, AF20) can be unsubscribed from. A new optional category is a new value of
  `EmailCategory`, not a new code path.
- **Preferences**: `GET|PUT /v1/email-preferences` (SELF, `account.manage`, owner in person) over `email_preference(account_id, category,
enabled)`; an absent row is on. Security and transactional answer 400 `setting_locked`, unknown ones `unknown_category`. This is
  separate from the per-key grid of the catalogue path (`/v1/notifications/preferences`), which keeps its own settings.
- **Link**: `<NOTIFICATION_PUBLIC_BASE_URL>/v1/email/unsubscribe/<token>`; the token is `base64url(accountId|category|expiry).base64url(HMAC)`
  under `NOTIFICATION_UNSUBSCRIBE_SECRET` (`HmacUnsubscribeTokens`, 90 days by default). Mail of an optional category gets
  `List-Unsubscribe: <link>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`; security and transactional mail gets neither.
  Without a secret or a base URL no header is added.
- **Endpoints without sign-in** (`@NoPermission`, public paths): `GET` names the category and whether it is still on and changes nothing;
  `POST` switches it off and answers the same every time (idempotent), writes nothing for an erased account. A bad, forged or
  expired token, or one for a category that is not optional: 400 `invalid_token`.
- A message of an unsubscribed category is recorded `unsubscribed` and not sent. The catalogue path has its own per-key preferences
  and carries no unsubscribe header yet.
- The app's page for a link opened in a browser is `/email/unsubscribe?token=` (client `UnsubscribeScreen`, through the BFF's anonymous
  `POST /api/v1/email/unsubscribe/view` and `/api/v1/email/unsubscribe`, which call the two routes above without a token). No link in the
  template footer yet (it would point at that page).

## E-mail in production (U14)

Sending subdomain, SPF, DKIM, DMARC ramp, bounce handling and the owner's checklist are in [docs/operations/email-production.md](../../docs/operations/email-production.md); the weekly staging check is `scripts/mail-sandbox-check.mjs` (suspended CronJob, staging overlay only). The check needs a staging-only trigger for a synthetic message that does not exist yet.

## Triggers

| Event                                                                                                                             | Message                                               | Channel                 |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------- |
| `notify.email.requested` (`verify_email`, from identity-service)                                                                  | Verify address                                        | email                   |
| `user.verified` (O05)                                                                                                             | "Your account is verified"                            | in-app                  |
| `notify.sms.requested` (`verify_phone`, from identity-service, AF21)                                                              | Phone verification code                               | SMS                     |
| `document.extracted` (O05: `document.read`)                                                                                       | "We read your document, please confirm"               | in-app, push            |
| `case.awaiting_approval` (PV11; ids and version, the address looked up by `taxpayerId`; template `return_awaiting_approval`, N13) | "Your accountant finished your return"                | email (push later)      |
| `case.documents_requested` (N12; ids and the item count; template `documents_requested`)                                          | "Your accountant asked for documents"                 | email                   |
| `case.approved` (PV11; planned)                                                                                                   | "Your client approved the return" (to the accountant) | email                   |
| `identity.grant.created.v1` / `revoked.v1` (O05)                                                                                  | Access given or ended, to the side concerned          | in-app, push, email     |
| `filing.recorded`                                                                                                                 | Filing saved; payment or refund next steps            | email                   |
| Calendar: 1 March, 24 March, 30 March                                                                                             | Discount countdown, only if case not filed            | push                    |
| Calendar: 15 April, 27 April, 29 April                                                                                            | Deadline countdown, only if not filed                 | push + email            |
| Accountant digest                                                                                                                 | Clients waiting on them / on clients                  | email, weekly in season |

## Rules

- **No tax data in messages.** No amounts, no ЕГН, no employer names in email,
  SMS or push payloads: lock screens and inboxes are not private. Messages say
  "something is ready" and deep-link into the app.
- Security messages (address check, password reset and change, new sign-in, second factor, break glass) cannot be
  unsubscribed and still go out after a complaint (not after a hard bounce); see U11 and U12 above.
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
- `ServedContractTest` (TP04j): the API springdoc builds on the test classpath equals `contracts/openapi/notification.yaml`; the `/dev/templates` routes (profiles `dev` and `local` only) are the one ignored difference.

## Usage events

Publishes `notify.email.sent` (provider accepted) and `notify.email.failed` (queue gave up after the last
delivery) on stream `NOTIFY`, payload `template` only, never the address (`DeliveryEventPublisher`).
Refused messages publish nothing. Contract: `contracts/events/usage.md`.

## Account erasure (M14)

Consumes `user.deleted {userId}` (durable `notification-service-user-deleted` on stream IDENTITY) and
deletes every row of that user in every table that holds a user id (`JdbcErasureRepository.ERASED_TABLES`: `message_log`, the preferences, settings, devices and delivery records, `email_preference` and the `email_suppression` rows whose `user_id` points at the account) in one transaction; `UserErasureCoverageTest` reads the schema and fails when a table with a user id is neither erased nor kept on purpose (`erased_user`, the marker itself); `erased_user(user_id, erased_at)` makes
it idempotent and `user.erasure_completed {userId, service: "notification-service"}` is written to the
outbox (`libs/messaging` `JdbcOutboxStore`, relayed every 2 s) the first time only. Switched off with
`taxfiller.notification.erasure.enabled=false` (tests).

## Deletion of a firm or a client group (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md))

identity-service asks (`identity.firm.erasure_requested.v1`), then announces (`identity.firm.deleted.v1`,
`identity.firm.client_deleted.v1`); this service answers, deletes and confirms through libs/records `erasure`
(`config/FirmErasureConfig`, durables `notification-identity-firm-erasure-requested`, `-deleted`, `-client-deleted`). No flag here: the
request is behind identity's `firm.data_erasure`.

- **Every table has a rule** in `repository/NotificationErasure.kt`: deleted, goes with its parent, or stays and why. A new table needs
  one, and a firm's table needs `select guard_erased_scope('<table>'[, 'client_id']);` in its migration (from `V11`); without
  them `FirmErasureTest` fails.
- **After the mark** (`scope_erasure`) the database refuses rows of that firm or client group (SQLSTATE `TFERA`): the
  consumer drops the event, a request gets 404. Never set `app.erasure` anywhere else to get around it.
- Nothing here stands against a deletion. Notices of the firm go, for a client group those that name it and the mutes of it; people keep
  their own settings. `text_cost` stays without the firm.


## Data export (M14)

`GET /v1/users/me/export` returns the caller's message log rows (template, language, status, reason, times);
never an address, a body, a provider id, failure text or another person's row. It is the service's first
authenticated endpoint: `taxfiller.security.*` (`IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`) makes every path need a
bearer token except the health probes and `/dev/**` (which exists only in the `dev` and `local` profiles).
Owner in person only (403 `owner_in_person_required` for a delegate; `@Requires("account.export", resource = "self")`,
PV06). The dev template preview declares `@NoPermission` (dev and local profiles only); `EndpointAccessTest` checks every
endpoint declares one or the other. Service `MessageLogExportService`,
read-only `MessageLogExportRepository`, mapper `MessageExportMapper`; test `AccountExportTest`. The same response has `preferences` (AX11): language, quiet hours, own channel choices, e-mail categories, Viber opt-in, digest, "urgent only" and mutes per firm (ids only; firm defaults, device tokens and numbers are never in it); `PreferenceExportService`, `PreferenceExportRepository`, test `AccountPreferenceExportTest`. The k3s
deployment needs `IDENTITY_JWKS_URI` in its config like the other services (`deploy/k8s/base`). Flow and file:
[contracts/events/export.md](../../contracts/events/export.md).

## Admin template routes (X18)

`/v1/admin/templates` (list: name, category, languages, params with their synthetic `sample`), `/v1/admin/templates/{name}/{locale}`
(subject, HTML, text rendered with the samples of `params.yaml`: never a real person's values) and `POST .../test-send`.
Read is `admin.templates.read`, the send `admin.templates.send`; both are ADMIN in person with a second factor, reached
through the BFF with the admin's own token. Behind the flag `admin.email_templates` (default off; `NOTIFICATION_FLAGS_ENABLED`
switches it on): 404 on all three while off (`AdminTemplatesFlagGate`, before the access check). The test send goes only to the
token's own address: `RecipientDirectory.lookup(sub)` (identity's verified address; none is 409 `no_verified_address`, identity
away 503 `address_unavailable`), subject prefix `[TEST] `, header `X-Taxfiller-Test: 1`, straight to the `EmailSender` (no
`message_log` row, no delivery event, no suppression check), at most 5 an hour per admin (429 `rate_limited`, in memory per
replica), provider failure 502 `send_failed`. The address is never returned, stored or logged (the log has template, language
and the admin's id). Service `AdminTemplateService`, controller `AdminTemplateController`, mapper `AdminTemplateMapper`;
test `AdminTemplateApiTest`.

## Configuration schema (F02a)

`config.schema.yaml` declares every environment variable the service takes (property, type, default, secret);
`pnpm config:check` compares it with `application.yml`, the deployment, the overlays' patches and the secret templates
([docs/engineering/configuration.md](../../docs/engineering/configuration.md)). A new setting is declared there in the same change. `HttpRecipientDirectory` reads identity's answer as the generated `ContactPoints` class of `libs/contract-clients`; the transport (limits, one retry on 401) stays hand-written. `ExpoPushSender` and `TextProviders` call providers, not services.
