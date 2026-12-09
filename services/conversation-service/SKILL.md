---
name: svc-conversation-service
description: Contract and rules for conversation-service, the firm's conversations (AX08) — mailboxes with per-mailbox inbound addresses, the mail provider's signed inbound webhook, triage items and their commands (assign, snooze, file, done, priority, bulk), with subjects, addresses and bodies sealed at rest, on the record pattern of libs/records. Later slices add threads, messages and client chat, comments and mentions (B), firm e-mail and templates (C). Use when changing a conversation record type, the webhook, the body seal, triage access or the conversation events.
---

# conversation-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `conversation`), NATS JetStream. Port 8093.

**Builds alone:** `.\gradlew.bat :services:conversation-service:check`; `libs/*` only, never another service.

Contract: [openapi/conversation.yaml](../../contracts/openapi/conversation.yaml) (the spec; `ServedContractTest`
compares what springdoc sees with it, the later slices' paths listed as not built yet). Events: `conversation.*` and
the practice and identity events it consumes in [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design:
"Firm workspace architecture" tab (inbound choice (a): forwarding to a per-mailbox address, no stored mailbox
passwords); statuses from `LIFE` in [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html).

## Built (slice A)

| Record (`type`, table)          | Statuses and moves (action key)                                                                                                                                                                                                                                  | Write permission |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| mailbox (`mailbox`)             | setup → testing `test`; setup/testing → live by the first inbound message (system); live → paused `pause`, paused → live `resume`. A paused mailbox takes no mail (202, nothing made)                                                                            | `firm.manage`    |
| triage item (`triage_item`)     | commands, not `/transitions`: `assign` (new/assigned/snoozed/done → assigned, clears resolution), `snooze` (new/assigned → snoozed, `until` in the future; the sweep wakes it to assigned or new), `done` (→ done with `resolution`); `file` and `priority` change fields only | `triage.manage`  |
| thread, message (stored only)   | made by inbound mail (thread `open`, message `received`); their routes come with slice B                                                                                                                                                                         | —                |

Plus `POST /v1/triage-items/bulk` (`assign`, `snooze`, `done`, `priority`; each id in its own transaction, decided on
its own, with its own result code) and the webhook `POST /v1/inbound/{mailboxToken}` (`@NoPermission`). Reads need
`mail.read`. `firm.manage` is partner-only in the catalogue (`partner_only`). `to-task` is not built: it needs a
`work.create_task` command that work-service handles, and a task title cannot ride in an event (ids and codes only).

## Rules

- **Record pattern** (libs/records), as in work-service: envelope, `status{key,tone}`, `actions` (triage moves are
  `command` actions, plus `file` and `priority`; mailboxes have `edit`/`delete`), `ETag`/`If-Match` (428 missing,
  409 `record_changed`), JSON Merge Patch on mailboxes validated against `MailboxData`, `Idempotency-Key` on creates,
  a history line per change with field names only (`system` for inbound mail and the sweep).
- **Inbound address.** Creating a mailbox makes a 32-byte random token; only its SHA-256 is stored (`mailbox_token`),
  the stored `inboundAddress` is masked, and the creator sees `in+<token>@<domain>` once, in the 201. A retry of the
  create answers the masked record. Deleting the mailbox deletes its token rows (404 for the provider afterwards).
  The address is lower case, unique in the firm (409 `duplicate`) and fixed once live or paused (`immutable`).
- **Webhook order** (nothing of the body is read before the signature passes): size (413 above
  `taxfiller.conversation.inbound.max-bytes`, 1 MiB) → HMAC-SHA256 under the provider secret from config over
  `X-Timestamp`, `.` and the raw body, and the time within 5 minutes (401 `invalid_signature`; an empty secret refuses
  everything) → the token's mailbox, read with no firm bound through the select-only RLS policy on
  `app.inbound_token` (404) → `firm.conversation` for that firm (404) → body parsed and validated (400) → in the firm's
  transaction: a repeat provider `messageId` makes nothing (`inbound_message`), a reply (`inReplyTo`) joins its thread
  (and arrives filed when the thread is), else a new thread; message, triage item (`new`, `priority: normal`) and
  events. Attachments are kept as the provider's references only; document-service takes them later.
- **Sealed personal data.** Subjects, sender and recipient addresses and bodies are never in `data`, history lines,
  events or logs: they are one JSON object per record in `sealed_content`, AES-256-GCM under the body key
  (`CONVERSATION_BODY_KEYS`, `kid:base64` like filing-service; the development key is refused behind an https
  issuer), bound to firm, type and id. `RecordViews` opens them into a copy of `data` for the response only. Triage
  `q` is an exact sender address matched through a keyed HMAC index (`label`); subjects are never searched.
  Rotating the active key leaves older indexes unmatched (re-index when rotating).
- **Clients.** A mailbox has no client. An item gets one by `file` (the client is decided through the decision
  function: a hidden restricted client is 400 `not_found` on `input.clientId`), which also moves the thread and its
  messages to that client and adds the entity to the thread's `entityIds`.
- **Tenancy.** The firm is the token's `ws`. Every transaction starts with `FirmScope.bind` (`FirmTransactions`); every
  table except `outbox_event` has forced RLS on `firm_id`; two select-only policies open exactly what the webhook
  (`app.inbound_token`) and the snooze sweep (`app.sweep = 'snooze'`, snoozed items only) need with no firm bound.
  The `/{id}` loader reads in the caller's firm and the resource carries the client, so another firm's or a
  restricted client's record is 404; lists leave them out.
- **Access projection.** `practice.client.access_changed.v1` → `client_access`, `practice.portal.access_changed.v1` →
  `portal_access` (for the portal chat of slice B), `identity.member.joined.v1` / `.deactivated.v1` → `member_status`
  (`member_inactive` at once). The guard reads it through `FirmScopedFacts`. Member ids are account ids (token `sub`).
- **Events** through the outbox (relay every 2 s, stream `CONVERSATION`, `conversation.>`):
  `conversation.message.received.v1` (message, thread, client when filed, channel) and
  `conversation.triage.item_created.v1` (item, channel) per inbound message. Ids and codes only. Access decision
  records (`audit.decision.v1`) use the same outbox.
- **Flag** `firm.conversation` (default off, targeting key = firm id): off, every `/v1` route is 404
  (`ConversationFlagGate`, before the access check; the webhook checks the mailbox's firm itself). Until the service
  can fetch admin-service's snapshot, an environment turns it on with `CONVERSATION_FLAGS_ENABLED=firm.conversation`.
- Lists page by offset behind an opaque cursor. Triage: oldest unassigned first by default; `sort` `name`,
  `createdAt`, `updatedAt`, `status`, `receivedAt`; filters `status`, `assignee`, `client`, `entity`, `mailbox`.
  Mailboxes: `status`, `kind`.

## Next slices

B: threads and messages (client chat through the portal: `portal.message`; firm side `mail.read`), comments with
@mentions (`comment.write`, `notify.requested`), read state. C: firm outbound e-mail (`mail.send`, a `MailSender`
with an SMTP implementation for Mailpit; `mail_sent` lock; the notification-service SKILL exception) and templates.
Paths still pending are in `KOTLIN_PENDING` (scripts/contract-permissions.mjs) and in `ServedContractTest`.

## Tests

`MailboxTest` (inbound address once, idempotent retry, permissions, duplicate, If-Match, moves, history, delete),
`TriageTest` (commands and guards, history, snooze sweep, filing and restricted clients, priority, bulk, `q`),
`InboundTest` (signature, time, token, size, repeats, replies, paused mailbox, sealed storage, events),
`IsolationAndEventsTest` (RLS, member and portal events, relay), `FlagOffTest`, `ServedContractTest`,
`ArchitectureTest`. Against the local PostgreSQL `conversation` database, each JVM in a throwaway schema; made-up
addresses on `example.test`, random UUIDs and a made-up provider secret only.
