---
name: svc-conversation-service
description: Contract and rules for conversation-service, the firm's conversations (AX08) — mailboxes with per-mailbox inbound addresses, the mail provider's signed inbound webhook, triage items and their commands (assign, snooze, file, done, priority, bulk), threads, messages and client chat with portal contacts, the read state, and team comments with @mentions on any record, with subjects, addresses, bodies and comment text sealed at rest, on the record pattern of libs/records. Slice C adds firm e-mail and templates. Use when changing a conversation record type, the webhook, the body seal, chat or comment access, mentions or the conversation events.
---

# conversation-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `conversation`), NATS JetStream. Port 8093.

**Builds alone:** `.\gradlew.bat :services:conversation-service:check`; `libs/*` only, never another service.

Contract: [openapi/conversation.yaml](../../contracts/openapi/conversation.yaml) (the spec; `ServedContractTest`
compares what springdoc sees with it, slice C's paths listed as not built yet). Events: `conversation.*` and
the practice and identity events it consumes in [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design:
"Firm workspace architecture" tab (inbound choice (a): forwarding to a per-mailbox address, no stored mailbox
passwords); statuses from `LIFE` in [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html).

## Built (slices A and B)

| Record (`type`, table)          | Statuses and moves (action key)                                                                                                                                                                                                                                  | Write permission |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| mailbox (`mailbox`)             | setup → testing `test`; setup/testing → live by the first inbound message (system); live → paused `pause`, paused → live `resume`. A paused mailbox takes no mail (202, nothing made)                                                                            | `firm.manage`    |
| triage item (`triage_item`)     | commands, not `/transitions`: `assign` (new/assigned/snoozed/done → assigned, clears resolution), `snooze` (new/assigned → snoozed, `until` in the future; the sweep wakes it to assigned or new), `done` (→ done with `resolution`); `file` and `priority` change fields only | `triage.manage`  |
| thread (`thread`)               | open → archived `archive`, archived → open `reopen` (`/transitions`); made by inbound mail and by a client's first chat message, never created or deleted by hand; `PATCH` changes `entityIds` and `subject` only (the client group moves by `file`); a new message reopens an archived thread | `triage.manage`  |
| message (`message`)             | received ⇄ read (`read`, `unread`; the firm's shared read state, the thread's `unreadCount` follows); `sent` (a member's chat message) never moves; never edited or deleted                                                                                       | `mail.read`      |

Plus messages and chat (`GET`/`POST /v1/messages`), comments (`/v1/comments`, below), `POST /v1/triage-items/bulk` (`assign`, `snooze`, `done`, `priority`; each id in its own transaction, decided on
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
- **Sealed personal data.** Subjects, sender and recipient addresses, bodies and comment text are never in `data`, history lines,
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
  `conversation.triage.item_created.v1` (item, channel) per inbound message, `conversation.message.received.v1` with
  channel `chat` per contact chat message, and the command `notify.requested` (stream `NOTIFY`) per comment with new
  mentions. Ids and codes only. Access decision records (`audit.decision.v1`) use the same outbox.
- **Flag** `firm.conversation` (default off, targeting key = firm id): off, every `/v1` route is 404
  (`ConversationFlagGate`, before the access check; the webhook checks the mailbox's firm itself). Until the service
  can fetch admin-service's snapshot, an environment turns it on with `CONVERSATION_FLAGS_ENABLED=firm.conversation`.
- Lists page by offset behind an opaque cursor. Triage: oldest unassigned first by default; `sort` `name`,
  `createdAt`, `updatedAt`, `status`, `receivedAt`; filters `status`, `assignee`, `client`, `entity`, `mailbox`.
  Mailboxes: `status`, `kind`.

- **Threads.** `q` is a whole subject (case ignored), matched through `subjectIndex` (keyed HMAC of the lower-case
  subject, like the triage sender index; never in a response or a history line): no partial match, since subjects are
  sealed. Default order: latest message first; filters `status`, `client`, `entity` (one of the tags), `channel`.
  Counters (`messageCount`, `unreadCount`, `lastMessageAt`) change with `system` history lines naming them.
- **Messages and client chat** (`@DecidedInService`: the thread or client is in the query or body). `GET
  /v1/messages` takes `thread` or `client` (the client's open chat thread; an empty page before the first message),
  oldest first. `POST /v1/messages` takes `threadId` or `clientId` (the chat thread is made on first use) and a body.
  A member reads with `mail.read` and writes with `mail.send` on the thread's resource (a hidden thread is 404 when
  read, 400 `not_found` on the field when written to; a thread filed to no client takes no chat: `no_client`). A
  client's portal contact (`ws_roles: [contact]`, `portal_access` from practice) reads with `portal.read` and writes
  with `portal.message` on their own client's chat threads only (an e-mail thread is not found for them). A member's
  message is `sent` (direction `out`); a contact's is `received` (direction `in`, unread for the firm) and raises
  `conversation.message.received.v1` with channel `chat`. `Idempotency-Key` on the post. Bodies are sealed.
- **Comments** (`comment` table, its own small shape, not an envelope): keyed by a record reference
  `service:type:id`. Reading needs `firm.read` and writing `comment.write` (`@Requires` on the active firm), plus the
  record's own read permission, asked of its owner (`RecordReads`): this service's records (`conversation:thread:…`)
  with `mail.read` here, any other kind over HTTP (`HttpRecordReads`, the caller's token forwarded to the owner's
  `GET <records>/{id}`, listed in `taxfiller.conversation.comments.records`; 401/403/404 is 404 here, an outage 503
  `record_owner_unavailable`; a kind not listed is 404). The row keeps the record's client group as the owner gave it,
  so `/{id}` routes hide a restricted client's comments. A mention must be an active member (`member_status`) and, on
  a restricted client's record, assigned to it (400 `mention_not_allowed` naming `mentions[i]`); the mentioned
  members' roles are not known here, so a partner not assigned to a restricted client cannot be mentioned on it. Each
  newly mentioned member but the author gets `notify.requested` (event key `conversation.mention`, refs `commentId`
  and `record`, ids only). Only the author edits (`If-Match`, `editedAt`; `record` is `immutable`); the author or a
  member with `firm.manage` deletes: the sealed text is erased, the row stays with `deletedAt` and an empty `body`
  (a deleted comment is 404 for edit and delete). History lines on type `comment` name `body` and `mentions` only.

## Next slice

C: firm outbound e-mail (`mail.send`, a `MailSender` with an SMTP implementation for Mailpit; `mail_sent` lock; the
notification-service SKILL exception) and templates. Paths still pending are in `KOTLIN_PENDING`
(scripts/contract-permissions.mjs) and in `ServedContractTest`. Not built in B: a notification to a client's portal
contacts when a member writes in their chat (it would be `notify.requested` to the contacts of `portal_access`), and
`conversation.mention.created.v1` (design; mentions go through `notify.requested`).

## Tests

`MailboxTest` (inbound address once, idempotent retry, permissions, duplicate, If-Match, moves, history, delete),
`TriageTest` (commands and guards, history, snooze sweep, filing and restricted clients, priority, bulk, `q`),
`InboundTest` (signature, time, token, size, repeats, replies, paused mailbox, sealed storage, events),
`IsolationAndEventsTest` (RLS, member and portal events, relay), `ThreadMessageTest` (thread reads, `q`, edits,
moves, chat for members and portal contacts, read state, restricted clients, events, RLS), `CommentTest` (mentions and
their notifications, owners' refusals, edit, delete and erasure, restricted clients, RLS; other services' records
through `FakeRecordOwners`), `HttpRecordReadsTest` (the owner check over HTTP against a local stub), `FlagOffTest`,
`ServedContractTest`, `ArchitectureTest`. Against the local PostgreSQL `conversation` database, each JVM in a throwaway schema; made-up
addresses on `example.test`, random UUIDs and a made-up provider secret only.
