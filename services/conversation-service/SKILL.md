---
name: svc-conversation-service
description: Contract and rules for conversation-service, the firm's conversations (AX08) — mailboxes with per-mailbox inbound addresses, the mail provider's signed inbound and delivery-event webhooks, triage items and their commands (assign, snooze, file, done, priority, bulk), threads, messages and client chat with portal contacts, the read state, team comments with @mentions on any record, the firm's own e-mail to clients (draft, send now or later, the `mail_sent` lock, provider moves) and message templates with placeholders filled per client, with subjects, addresses, bodies and comment text sealed at rest, on the record pattern of libs/records. Use when changing a conversation record type, the webhook, the firm mail address, raw inbound mail or outbound mail headers (AF14), the body seal, chat or comment access, mentions, sending mail, templates, `to-task` or the conversation events and commands.
---

# conversation-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `conversation`), NATS JetStream. Port 8093.

**Builds alone:** `.\gradlew.bat :services:conversation-service:check`; `libs/*` only, never another service.

Contract: [openapi/conversation.yaml](../../contracts/openapi/conversation.yaml) (the spec; `ServedContractTest`
compares what springdoc sees with it; every path is built). Events: `conversation.*` and
the practice and identity events it consumes in [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design:
"Firm workspace architecture" tab (inbound choice (a): forwarding to a per-mailbox address, no stored mailbox
passwords); statuses from `LIFE` in [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html).

## Built (slices A and B)

| Record (`type`, table)      | Statuses and moves (action key)                                                                                                                                                                                                                                                                | Write permission |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| mailbox (`mailbox`)         | setup → testing `test`; setup/testing → live by the first inbound message (system); live → paused `pause`, paused → live `resume`. A paused mailbox takes no mail (202, nothing made)                                                                                                          | `firm.manage`    |
| triage item (`triage_item`) | commands, not `/transitions`: `assign` (new/assigned/snoozed/done → assigned, clears resolution), `snooze` (new/assigned → snoozed, `until` in the future; the sweep wakes it to assigned or new), `done` (→ done with `resolution`); `file` and `priority` change fields only                 | `triage.manage`  |
| thread (`thread`)           | open → archived `archive`, archived → open `reopen` (`/transitions`); made by inbound mail and by a client's first chat message, never created or deleted by hand; `PATCH` changes `entityIds` and `subject` only (the client group moves by `file`); a new message reopens an archived thread | `triage.manage`  |
| message (`message`)         | received ⇄ read (`read`, `unread`; the firm's shared read state, the thread's `unreadCount` follows); `sent` (a member's chat message) never moves; never edited or deleted                                                                                                                    | `mail.read`      |

Plus messages and chat (`GET`/`POST /v1/messages`), comments (`/v1/comments`, below), `POST /v1/triage-items/bulk` (`assign`, `snooze`, `done`, `priority`; each id in its own transaction, decided on
its own, with its own result code) and the webhook `POST /v1/inbound/{mailboxToken}` (`@NoPermission`). Reads need
`mail.read`. `firm.manage` is partner-only in the catalogue (`partner_only`). `to-task` is not built: it needs a
`work.create_task` command (built in slice C, below).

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
  Key rotation (P07, runbook 5.2): searches match the index under every configured key, and the re-seal job
  (`SealedContentReseal`, every 5 min, `CONVERSATION_RESEAL_*`) moves `sealed_content` rows to the active key and
  recomputes the sender and subject indexes of the same records in the row's firm transaction (compare-and-set on the
  payload; cross-firm reads through the select-only policy `app.sweep = 'reseal'`, V6). The index stays derived from the
  body key (no separate index key): it retires with it. Log line `sealed rows by key id` and gauge
  `taxfiller.sealed.rows.old_key` after each tick. Test `KeyRotationTest`.
- **Clients.** A mailbox has no client. An item gets one by `file` (the client is decided through the decision
  function: a hidden restricted client is 400 `not_found` on `input.clientId`), which also moves the thread and its
  messages to that client and adds the entity to the thread's `entityIds`.
- **Tenancy.** The firm is the token's `ws` (only with `ws_roles`: a `ws` alone is a solo workspace and behaves like no `ws`, `FirmClaims`, `SoloWorkspaceTest`). Every transaction starts with `FirmScope.bind` (`FirmTransactions`); every
  table except `outbox_event` has forced RLS on `firm_id`; two select-only policies open exactly what the webhook
  (`app.inbound_token`) and the snooze sweep (`app.sweep = 'snooze'`, snoozed items only) need with no firm bound.
  The `/{id}` loader reads in the caller's firm and the resource carries the client, so another firm's or a
  restricted client's record is 404; lists leave them out.
- **Access projection.** `practice.client.access_changed.v1` → `client_access`, `practice.portal.access_changed.v1` →
  `portal_access` (for the portal chat of slice B), `identity.member.joined.v1` / `.deactivated.v1` → `member_status`
  (`member_inactive` at once) and `member_directory` (membership id → account id). The guard reads it through `FirmScopedFacts`. Member ids are account ids (token `sub`).
- **Absence and cover** (AF05). identity's `identity.member.absence_set.v1` / `.absence_removed.v1` → `member_absence`
  (V4, libs/records' `AbsenceProjection`; the event's account ids also fill `member_directory`, for members who joined
  before it was kept). A removed absence keeps its row without dates, so a late or redelivered `absence_set` does not
  bring it back. The snooze sweep, the only place the system gives an item to a member, wakes an item whose assignee
  is away today (Europe/Sofia) with their cover as `assigneeId` and the absent member's account id in the read-only
  `coveredFor` (history names both fields). The rule is libs/records' `AbsenceCover`: an active cover who, for a
  restricted client, is assigned to it (roles are not known here); a cover who is away too hands on once, never back;
  else the assignee stays. `assign` is a person's choice and is kept; items assigned before the absence do not move
  (the cover finds them with `assignee=`). `coveredFor` stays when the item is reassigned (a later absence replaces it)
  and is a list filter. `to-task` sends `assigneeChosen: false` only when the assignee came from the item and is not the
  caller, and then work-service applies the same rule to the task.
- **Away client messages** (AF05, flag `firm.absence_cover`, default off, read per firm; `CONVERSATION_FLAGS_ENABLED`;
  `AbsenceCoverService`, V7). The member a client deals with is the **lead** of its assignment: practice's
  `practice.client.access_changed.v1` now carries `leadId` (null after the assignment is deleted) and the existing
  consumer keeps it in `client_lead`. While the lead has an absence running today with a cover that may take the client
  (the `AbsenceCover` rule): a **portal contact's chat message** makes a triage item of its own for the cover (`assigned`,
  `coveredFor` the lead, thread and message ids, no subject, `conversation.triage.item_created.v1` channel `chat` and
  `item_changed.v1`); **inbound mail in a thread already filed to the client** (a reply; mail of an unknown sender has no
  client yet) arrives assigned to the cover the same way; the sender of that mail gets **one auto-reply per thread and
  absence** (`absence_notice`, claimed before the hand-over and given back when the mail server refuses; from the
  mailbox's own address, `In-Reply-To` the arriving message, bilingual text with the last day away and no name; never to
  `no-reply`, `postmaster` or `mailer-daemon` addresses). Without a cover only the auto-reply and the notice happen.
  `GET /v1/away?client=` (a contact with `portal.read` on the client, a member with `mail.read`; flag off or nobody away:
  `{away: false}`) gives `away`, `memberId`, `coverId` and `until` (ids and a date: first names are not in any
  service yet, so the portal shows a text without names). `GET /v1/hand-back` (`mail.read`, the caller's own, flag off:
  `summary` null): the triage items with `coveredFor` the caller changed since their latest absence of the last 14 days
  began (ids, thread ids, counts done and open). Tests `AbsenceNoticeTest`.
  **Backup** (AF04, V8 `client_lead.backup_sub` from the event's `backupId`): when the absence names no cover who may
  take the client, the client group's backup takes the messages instead (active, may see the client, not away that day,
  not the lead); when the lead **left the firm** (deactivated, or no longer allowed on a restricted client) the backup
  takes them without any absence: no auto-reply and no away notice then (`away: false`), the items still carry
  `coveredFor` the lead so the list filter finds them.
- **Events** through the outbox (relay every 2 s, stream `CONVERSATION`, `conversation.>`):
  `conversation.message.received.v1` (message, thread, client when filed, channel) and
  `conversation.triage.item_created.v1` (item, channel) per inbound message, `conversation.message.received.v1` with
  channel `chat` per contact chat message, `conversation.triage.item_changed.v1` (AX12: item,
  status, assignee, client group) whenever a command or the snooze sweep changes a triage item's status, assignee or
  client group, the command `notify.requested` (stream `NOTIFY`) per comment with new
  mentions, and (AF26) `conversation.reply.sent.v1` (message, thread, client when filed, author, channel `chat` or
  `email`) whenever a member answers: a member's chat message (whatever `firm.live_chat`) or a sent e-mail that lands in
  its thread (`MailSendService.replyInThread`, author = the mail's author); insights-service's reply-times report pairs
  it with `message.received`. Ids and codes only. Access decision records (`audit.decision.v1`) use the same outbox.
- **Search feed** (AX12, `ThreadSearchFeed`, flag `firm.conversation_search`, default off, read per firm through the flag
  client; `firm.conversation` must be on too, or no route or webhook writes anything). A thread tells the firm search
  (`search.doc.upserted.v1` / `.removed.v1`, stream `SEARCH`, same outbox and same `SearchDocChanged` as practice, work,
  billing and document-service) that it exists: `docType` `thread`, `docId`, `clientId`, `state` (`open`, `archived`) and
  the fixed neutral label `Conversation`. The subject is sealed, so there is no safe title: threads are indexed by kind
  and client group only. Upserted when a thread is first filed to a client group (new chat thread, inbound mail from a
  matched client, `file`) and when its client group or state changes (`archive`, `reopen`, a message that reopens it);
  removed when a thread is deleted (never happens today, the code is there). An unfiled thread is not announced (no
  client yet, so no restriction could hide it). Messages, comments (team notes), triage items, addresses, bodies and
  counters are never announced; the entry always carries the client group, so insights-service shows a restricted
  client's thread to its members only. Tests `ThreadSearchFeedTest`, `ThreadSearchFeedOffTest`,
  `ThreadSearchFeedContractTest` (the full event schema).
- **"Ask about this"** (AF58, flag `portal.return_documents`, default off, read per firm). A chat message (`POST /v1/messages`,
  from a portal contact with `portal.message` or a member with `mail.send`) may carry `about`, a record reference
  `<service>:<kind>:<uuid>` such as `work:request_item:<itemId>`. The service checks only the format and a short allow-list
  of kinds (`MessageAbout.KINDS`, now `work:request_item`); a malformed or unknown one is 400 `validation_failed` on `about`.
  It is kept in the message's `data` (no new column or migration: the record tables keep `data` as jsonb) and returned by
  every message read (list, get, the client's chat). The flag off: ignored on write like an unknown field, left out of every
  read even for a message stored while it was on. Not in events, history lines or the firm search feed (threads reach it by
  kind and client only); the body stays the question. The firm inbox chip and the line title come from the BFF. Tests
  `AskAboutTest`, `AskAboutFlagOffTest`.
- **Client feedback** (AF43, flag `firm.feedback`, default off, read per firm). A portal contact is asked for a one-tap
  rating 1 to 5 (five taps; thumbs would give the reports no average) with an optional comment of at most 500 characters.
  Requests (`feedback`, V5) are made inside this service: from `work.job.status_changed.v1` to `filed` (durable
  `conversation-work-job-status-changed`; one per contact of the client group, member = the job's preparer) and when a
  member writes in the client's chat (member = the author; a contact with an unanswered reply request from the last
  24 hours gets no second). One request per (job or message, contact) (unique), so a reopened and filed-again job asks
  nobody twice. Nothing is e-mailed: `GET /v1/feedback/prompt` (contact only) gives `pending`, the newest unanswered
  request of the last 14 days and at most one per contact per day (`feedback_prompt_day`, Europe/Sofia; the same one when
  asked again that day), and `recent`, the latest answer still open to change. `PUT /v1/feedback/{id}` rates (only the
  contact the request is for, `portal.message` on its client group; 400 `score` / `comment`) and may change it for 7
  days after the first rating (409 `feedback_closed`). The comment is sealed (`sealed_content`, type `feedback`) and
  never in an event or history. A new or changed score sends `conversation.feedback.rated.v1` (ids, member, score;
  insights-service takes the latest `occurredAt` per `feedbackId`); a comment-only change sends nothing. Tests `FeedbackTest`,
  `FeedbackFlagOffTest`. Not yet: erasing a contact's ratings on account deletion.
- **Flag** `firm.conversation` (default off, targeting key = firm id): off, every `/v1` route is 404
  (`ConversationFlagGate`, before the access check; the webhook checks the mailbox's firm itself). Until the service
  can fetch admin-service's snapshot, an environment turns it on with `CONVERSATION_FLAGS_ENABLED=firm.conversation`.
- Lists page by offset behind an opaque cursor. Triage: oldest unassigned first by default; `sort` `name`,
  `createdAt`, `updatedAt`, `status`, `receivedAt`; filters `status`, `assignee`, `client`, `entity`, `mailbox`.
  Triage also filters on `coveredFor` (AF05). Mailboxes: `status`, `kind`.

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

## Built (slice C)

| Record (`type`, table) | Statuses and moves (action key)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Write permission |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| mail (`mail`)          | draft → sent / scheduled by the command `send` (`POST /{id}/send`, optional `sendAt`; also from scheduled; sending passes `send_check`, the committed claim, see "Claim before hand-over"); `/transitions` while locked: `send_check` → sent `confirm_sent` or → draft `confirm_not_sent`, sent → opened `open`, sent/opened → replied `reply` and → bounced `bounce`, bounced → sent `resend` (sends again); the same moves made by provider events and replies (below). sent/opened/replied/bounced lock with `mail_sent` | `mail.send`      |
| template (`template`)  | draft → live `publish`, live → archived `archive`, archived → live `restore`; only a draft is deleted (409 `delete_not_allowed`, `published`)                                                                                                                                                                                                                                                                                                                                                                               | `firm.manage`    |

- **The firm's own correspondence** is sent here, not by notification-service (the approved exception, written in
  notification-service's SKILL too): `MailSender` (`SmtpMailSender` over `spring.mail.*`, Mailpit locally; a fake in
  tests), from the address of the mail's `mailboxId`, with `Message-ID` `<mail id@CONVERSATION_MESSAGE_ID_DOMAIN>`.
  **Claim before hand-over** (V14, `mail_send_claim`, `MailSendClaims`): `send` and the sweep first commit a claim and
  the status `send_check` (ids, a state, times; no text), then hand the mail over, then record the provider's answer
  (claim `accepted`, provider id in `outbound_message`), then finish in the normal transaction (`sent`, history, reply
  in the thread, claim `sent`). A refusal before the server accepted it (503 `mail_unavailable`, or the mailbox no longer
  live) releases the claim and the mail goes back to `draft`/`scheduled`, so a normal retry works. Any other failure
  (a crash, a failed commit after acceptance) leaves `send_check` with a claim `claimed`: the outcome is unknown, so
  `send` answers 409 `send_needs_check` and the sweep (which takes `scheduled` mail only) never touches it; with a claim
  `accepted` a repeated `send` only finishes (no second hand-over). A member settles an unknown outcome by `/transitions`:
  `confirm_sent` (it went out: `sent`; no reply message in the thread is written, no provider id is kept) or
  `confirm_not_sent` (back to `draft`, claim deleted; 409 `send_in_progress` while the claim is younger than
  `taxfiller.conversation.mail.send-grace-seconds`, 600, and 409 `send_accepted` once the server took it). There is no
  automatic resend. `send_check` is locked with `mail_sent`. Two sweeps: the row lock and the status keep them apart.
  The resend of a bounced mail still hands over inside its transition (no claim). Not behind a flag of its own: it is the
  reliability of the existing `send`, under `firm.conversation`.
  A mail goes out only with a live mailbox and no `{{placeholder}}` left (400 `mailboxId` `required`/`not_found`/
  `not_live`, `subject`/`body` `placeholder_left`). Attachments are kept as references, not attached yet.
- **Mail fields.** `to`, `cc`, `subject`, `body` sealed (like bodies); `q` is a whole subject through `subjectIndex`;
  `assignee` is `authorId` (the creator, server-kept). `clientId` decided with `mail.send` on create, never changes;
  `templateId` never changes; a reply's `threadId` is a thread of the same client (`not_thread_client`). Sending a
  reply adds a `sent` e-mail message to its thread (body sealed, counters moved). `authorId`, `sendAt`, `sentAt` are
  read-only (`sendAt` set by `send`).
- **Schedule sweep** (`taxfiller.conversation.mail.schedule-enabled`, every minute): due scheduled mail is read across
  firms through the select-only policy `app.sweep = 'mail'`, then sent in its firm as the system; one that can no
  longer go out goes back to `draft` with the note `not_sent: <field> <code>`; one the server refuses stays scheduled.
- **Templates** hold placeholders, never client data, so they are not sealed; `variables` is server-kept (the
  placeholders of subject and body); a snippet has no subject (`not_allowed`). Read with `firm.read` (every member),
  changed with `firm.manage`. A mail created with a live `templateId` takes the subject and body it leaves out from the
  template, `{{client}}` and `{{entity}}` filled by `ClientNames` (`HttpClientNames` over the generated `GetClientGroupApi`/`GetEntityApi`, F02a: practice-service's
  `GET /v1/clients/{id}` and `/v1/entities/{id}` `data.name`, the caller's token forwarded, outside the database
  transaction); a name practice does not give (or an answer not of the contract's shape) leaves its placeholder for the author.
  `HttpContactDirectory` (sender match) uses the generated `MatchContactsByEmailApi` the same way; `HttpRecordReads` stays hand-written
  (its owner URLs come from `comments.records` per kind).
- **`to-task`** (triage): done with resolution `task` (only from new/assigned/snoozed), `taskId` chosen here, an
  optional `title` sealed on the item as `taskTitle`, and the command `work.create_task` (stream WORK) with ids, codes
  and the due date only: `taskId`, `source` `triage`, `sourceRef` `conversation:triage-item:{id}`, client, entity,
  assignee (input, else the item's, else the caller), `due`. work-service makes the task titled `Task from a record`
  with `sourceRef` pointing back; the client shows the item's `taskTitle` (or subject).
- **Chat notifications.** A member's message in a client's chat asks for `notify.requested` (event key
  `conversation.chat_message`, refs `messageId`, `threadId`, `clientId`) to the client group's portal contacts
  (`portal_access`); none when it has none. A contact's message does not notify contacts.

## Firm inbox tools (AF37, flag `firm.inbox_tools`, default off, read per firm)

The shared inbox is the triage list. What already existed: assignment, snooze (the sweep wakes an item at its time),
done, file to a client and entity, `to-task` (work-service task, ids only), team comments on any record (these are the
internal notes: `conversation:triage-item:{id}` or `conversation:thread:{id}`; only members with `firm.read` read them,
they are never a message, never in a portal route and never in an event) and snippet templates (the canned replies:
`firm.manage` edits, every member reads, `{{client}}` is filled in by the app from the client name it already shows,
never by this service). New, behind the flag (`CONVERSATION_FLAGS_ENABLED=firm.inbox_tools`; off, everything below is
404 or absent and the inbox is as before):

- **Waiting on the client:** status `waiting`, command `POST /v1/triage-items/{id}/wait` (from `new`/`assigned`; assign,
  snooze and done move it on; V9 widens the status check). A contact's chat message in the item's thread takes a waiting
  item back to `assigned` (or `new`), by the system. The `wait` action is offered only while the flag is on.
- **Assignment to members only:** `assign` is 400 `input.assigneeId` `not_a_member` unless the account is an active
  member (`member_status`, from identity's events; never another service's database). Bulk assign too.
- **First-reply time:** `GET`/`PUT /v1/inbox/settings` (`firm.read` / `firm.manage`; the GET is 404 while the flag is
  off, which is how the app learns the tools are off), table `inbox_settings` (V9, RLS), hours 1 to 720 or null. Nothing
  is stored per item but `firstReplyAt` (set when a member's message or sent mail lands in the item's thread, `InboxHooks`);
  `firstReplyDueAt` (creation plus hours) and `overdue` are computed when read, for `new`/`assigned` items with no
  reply only (snoozed, waiting and done never run the clock). `GET /v1/triage-items?overdue=true` lists them (an empty
  page without a time). No tax-year logic.
- **Events:** only `conversation.triage.item_changed.v1` (status `waiting` included); ids and codes, never a note or a
  reply text. Tests `InboxToolsTest`, `InboxToolsFlagOffTest`. Not built: sender-to-client matching (a client's e-mail
  addresses live in practice-service), reply by mail from the inbox (the message route is used), a contact reply
  reopening an item made from e-mail (such items stay `waiting` until a member moves them).

## Firm e-mail in and out (AF14, flag `firm.mail`, default off, read per firm)

What existed before: per-mailbox inbound addresses and the provider's signed JSON webhook (already parsed by the
provider, threaded by `inReplyTo` against provider ids, attachments kept as provider references), and the firm's own
mail sent here over SMTP (`MailSender`, the approved exception to notification-service) with `Message-ID`
`<mail id@CONVERSATION_MESSAGE_ID_DOMAIN>`. New, behind the flag (`CONVERSATION_FLAGS_ENABLED=firm.conversation,firm.mail`;
off, the routes below are 404 and mail goes out exactly as before):

- **Firm address** (`GET`/`PUT /v1/mail-settings`, `firm.read` / `firm.manage`; V10 `firm_mail_settings`, RLS):
  `<localPart>@<CONVERSATION_FIRM_MAIL_DOMAIN>` (3 to 40 of `a-z0-9-`, unique across firms: 409 `duplicate`), the
  sender name (the firm's, never a person's), the mailbox raw mail lands in (400 `mailboxId` `not_found`) and optionally a
  custom domain with its local part. A new or changed domain (or local part) is `pending` with a new DKIM selector
  (`tfYYYYMM`). `records` lists what the firm adds at its DNS provider: SPF `TXT v=spf1 include:<CONVERSATION_SPF_INCLUDE>
~all`, DKIM `CNAME <selector>._domainkey.<domain>` → `<localPart>-<selector>._domainkey.<CONVERSATION_DKIM_TARGET>`
  (the provider holds and rotates the key; no private key is stored here) and DMARC `TXT _dmarc.<domain>`.
  `POST /v1/mail-settings/verify` (`firm.manage`) looks them up (`DnsLookup`: `JndiDnsLookup`, the host's resolver; a
  fake in tests) outside any transaction and keeps `verified` (all three) or `failed` with the per-record result; a
  domain change during the lookup wins. Replies go out from the custom domain's address only once `verified`.
- **Raw inbound mail** (`RawMailIngestion`): from the relay's signed webhook `POST /v1/inbound/raw` (`message/rfc822`;
  size 413 → HMAC over `X-Timestamp`.body under `CONVERSATION_INBOUND_SECRET` → time within 5 min, 401) or, in
  development, the Mailpit poller (`CONVERSATION_MAILPIT_POLL_ENABLED=true`: `GET /api/v1/messages`, only messages with a
  recipient on the firm mail domain, raw fetch, `DELETE` once taken or refused for good; a passing failure stays for the
  next tick). `MimeMailParser` (Jakarta Mail): whole message ≤ `max-bytes` (25 MiB, 413), ≤ 100 parts nested ≤ 10 deep
  (400 `body` `too_complex`), a sender address required (400 `from`), text in its declared charset (UTF-8, windows-1251,
  KOI8-R, any JDK charset; unknown → UTF-8), plain preferred over HTML (stripped), header values without control
  characters, ids kept only in `<left@right>` shape; attachments past 20 or 10 MiB are skipped and counted, never
  refused. Routing by recipient (To, Cc, Delivered-To, X-Original-To): `<slug>+r-<token>@domain` (reply address; a token
  of another firm or an unknown one: 404), `<slug>@domain`, a verified custom domain; the firm needs both flags and a
  mailbox (else 404 / dropped). Idempotent by Message-ID (none: `<sha256 of the bytes@no-message-id.invalid>`).
  Thread: the one its `In-Reply-To` or `References` (newest first) were seen in (`mail_header`, in and out, plus the
  webhook's provider ids), else the reply address's thread, else a new one. A new thread's sender is matched to a
  client contact (`ContactDirectory`: practice-service `POST /v1/internal/contact-matches` with this service's machine
  token, scope `contacts:match`, P06; one client → the thread and its triage item are filed to it and the contact's one
  entity; none, several or an outage → an unfiled triage item, as before). Then the webhook's rules (paused mailbox takes
  nothing, `setup` goes live, events with ids only, absence cover).
- **Attachments** go through `AttachmentFiler` before the transaction, keyed per message and index (a retry files
  nothing twice), and only `{documentId, mimeType, sizeBytes}` are kept on the message (`data.attachments`) and in
  `inbound_message.attachments`; an outage is 503 `attachments_unavailable` (nothing made, sent again later). With `CONVERSATION_DOCUMENTS_URL` and the
  client secret set, `HttpAttachmentFiler` posts each PDF/JPEG/PNG to document-service (AF14a: `POST /v1/internal/firm-files`,
  scope `files:ingest`, key = Message-ID + part index, no client while the sender is unknown); document-service refusing a file
  (type, size, name) is `not_filed`, an outage or a rejected token is 503. When a thread is filed to a client (`file` command),
  its attachments follow (`POST .../{id}/file`, best effort inside the filing; `attachmentsPending` on the thread counts the
  ones that did not, filing again retries). Without the URL the filer is a no-op and attachments are kept as type and size
  only (`status: not_filed`).
- **Outgoing** (`FirmMailEnvelope`, the last step of `MailDelivery`): From the firm address under the firm's name; a
  reply in a thread carries `Reply-To: <slug>+r-<token>@domain` (token = 24 hex of a keyed HMAC of firm and thread under
  the body key, SHA-256 kept in `reply_token`; after a key rotation a thread has two, both work), `In-Reply-To` the
  newest incoming Message-ID of the thread (else the newest), `References` the thread's ids (≤ 20), and its own
  Message-ID is recorded for the thread. The subject is generic, `Ново съобщение от <firm> / New message from <firm>
[<first 8 of the thread id>]`; the author's subject becomes the first line of the text. Transport unchanged (SMTP,
  the approved exception).
- Tests: `MimeMailParserTest` (charsets, nesting, HTML, limits, hostile headers), `FirmMailTest` (settings, uniqueness,
  DNS check, signature, routing, idempotency, sender match and attachment filing, document-service down and the poller,
  outbound headers and the three ways an answer finds its thread, forged reply tokens, RLS; fakes for the directory, the
  filer and DNS), `FirmMailFlagOffTest`.

## Delivery status (AX08 leftover, flag `firm.mail`)

Provider events and inbound replies drive the sent mail's `opened` / `replied` / `bounced` (members can still move them
through `/transitions`). Code: `controller/DeliveryEventController.kt`, `service/DeliveryStatusService.kt`,
`service/MailDeliveryMoves.kt` (moves, `BounceAttention`, `MailReplies`, `OutboundMailLog`), `model/Delivery.kt`
(`DeliveryPrecedence`), `mapper/DeliveryEventParser.kt`, `repository/JdbcDeliveryStore.kt`, V13.

- **Provider id kept at send time.** `MailSender.send` answers the provider's id of the message (SMTP: the
  `Message-ID` `<mail id@CONVERSATION_MESSAGE_ID_DOMAIN>` set here); `MailDelivery` keeps it in `outbound_message`
  (firm, mail, thread; forced RLS, plus the select-only policy `app.provider_message` for the webhook). A resend keeps
  the same row.
- **Webhook** `POST /v1/inbound/delivery-events` (`@NoPermission`, public path `/v1/inbound/*`), checked exactly like
  the inbound ones by the shared `WebhookSignatureCheck` (also used by `InboundMailService` and `RawMailWebhook`): size
  (413 above `taxfiller.conversation.delivery.max-bytes`, 64 KiB) → HMAC-SHA256 over `X-Timestamp`, `.` and the raw body
  under its own secret `CONVERSATION_DELIVERY_SECRET` (constant-time compare; empty refuses everything; never logged) →
  time within 5 minutes (401 `invalid_signature`). Replay: the window plus the event id.
- **Payload** (ours, provider-neutral, behind `DeliveryReportReader`; a vendor format is a later adapter):
  `{events: [{eventId, messageId, type: delivered|bounced|opened, occurredAt, bounceClass: hard|soft|blocked}]}` (1 to
  100; `bounceClass` required for `bounced`; 400 naming the field). No diagnostic text is accepted.
- **Each event, its own firm transaction:** `messageId` → firm and mail with no firm bound; unknown id, `firm.mail` or
  `firm.conversation` off → nothing, 202 like any other (the answer never says whether an id exists). The event id is
  claimed in `delivery_event` (type and times only; a repeat does nothing), then `DeliveryPrecedence` decides, the one
  place the order lives: `delivered` only stamps `deliveredAt` once and never on a `bounced` mail; `opened`, `bounced` and
  `replied` move the mail only by the state machine's `open` / `bounce` / `reply` (sent → opened, sent/opened → bounced
  or replied), as the system (history `system`, allowed on the `mail_sent` lock); anything else is ignored, so a late
  event never undoes a later state and the first of `replied` / `bounced` wins. Kept on the mail: `deliveredAt`,
  `openedAt`, `bouncedAt`, `bounceClass` (read-only; `resend` clears them).
- **Opened** only where `taxfiller.conversation.delivery.accept-opened` (`CONVERSATION_DELIVERY_ACCEPT_OPENED`, default
  false) is on; the service adds no tracking pixel or link rewriting to outgoing mail.
- **Deployment.** Kong route `webhook-mail-delivery`: `POST /webhooks/mail-delivery` → this endpoint (64 KB, no token; `/webhooks/mail/delivery-events` is
  not routed). The Deployment reads the key from the optional Secret `conversation-delivery` (`SIGNING_SECRET`) and
  `CONVERSATION_DELIVERY_ACCEPT_OPENED` (`false`) from its ConfigMap; the owner creates the Secret and picks the vendor.
- **Replied.** When inbound mail (JSON webhook or raw) is taken into a thread, the sent mail whose provider id is its
  `In-Reply-To` / `References` (else the thread's newest sent mail, for the reply address with no headers) moves to
  `replied` by the same rule (`InboundHooks.replies`).
- **Hard bounce** → a `new` triage item of the mail's client group with `mailId`, `mailboxId`, `threadId`, `entityId`
  (no subject, no address) and `conversation.triage.item_created.v1` (channel `email`); once per move to `bounced`.
  Nothing is resent by itself.
- Tests `DeliveryStatusTest` (signature valid, wrong secret, stale, tampered, replayed; oversized; payload errors;
  unknown id; each type; repeats; out-of-order pairs; the bounce item once; resend; replied by header and by thread;
  tenant isolation; opens switched off; logs), `DeliveryPrecedenceTest` (the whole table, order independence).

## Thread states (AF13, flag `firm.thread_states`)

Already there from AF37 and AF14: one thread per client group with app messages and e-mails, internal notes as comments with
@mentions (`notify.requested`), assignment, canned replies, entity tags (`entityIds` by PATCH), attachment references.
New, behind the flag (default off; off, the fields and routes below do not exist and a state filter is 404):

- **Who owes the next answer.** A thread keeps `lastDirection` (`in` client or outside sender, `out` firm) and `waitingSince`
  (when the unanswered incoming run began; removed by a firm message). Set in `ThreadCounters.messageAdded` and by inbound
  mail whatever the flag says (so switching it on has the history); read-only for clients of the API. A response adds, for
  an open thread: `waiting` (`us`: the client wrote last, `client`: the firm did), `replyDueAt` (= `waitingSince` + the AF37
  first-reply hours, only while `waiting` is `us`), `overdue`.
- **Unread per member.** Table `thread_member_read` (V11, forced RLS; account id and time only). `POST /v1/threads/{id}/read` sets
  the caller's own marker to now, `.../unread` removes it. `unreadForMe` counts incoming messages created after the marker
  (no marker: all of them). `unreadCount` stays the firm-shared counter of before.
- **List filters** `GET /v1/threads?waiting=us|client&unread=true&overdue=true` (overdue: open, client waiting since before
  now minus the first-reply hours; no hours set, none). Portal contacts see none of it.
- **Attachments of e-mails** are filed with document-service (AF14a, above); `attachmentsPending` on a thread counts files
  that could not yet follow a filing. Attachments of app messages stay as references; not validated against document-service.

## Live chat (AF15, flag `firm.live_chat`, default off, read per firm)

The chat of a client group (the `client_chat` thread, portal messages) gets read state for both sides and events for
the live views of the app; nothing changes while the flag is off (routes 404, no new events, no push).

- **Read state per participant.** `thread_member_read` (V11) gets `reader_kind` (`member` | `contact`, V12): a portal
  contact's marker sits beside the members'. `GET /v1/chat/state?client=` answers `ChatState`: `threadId` (null: no
  chat yet), `unread` (messages from the other side after the caller's marker), `readByOtherAt` (the latest marker of
  the other side: a member's for a contact, the contact's for a member), `lastMessageAt`. `POST /v1/chat/read?client=`
  moves the caller's marker to now (never back) and, with a thread, publishes `conversation.chat.read.v1`. Both decide
  `mail.read` for members (and the client's restriction) and the contact's own client group for contacts
  (`ThreadAccess`; `controller/LiveChatController.kt`, `service/LiveChatService.kt`, `repository/JdbcChatReads.kt`).
- **Writing moves the writer's marker** (their own message is read). A member's message in the chat publishes
  `conversation.message.sent.v1` (ids and the channel only; the contact's side already has `message.received`).
- **Push to the firm.** A contact's message sends `notify.requested` key `conversation.client_message` to the client's
  lead (the absence-cover projection's `leadOf`; no lead, no push). The text is the catalogue's generic one: no message
  text, no names (notification-service, `catalogue/notifications.yaml`). The contact's own push stays AX13's
  `portal.message` path.

## Deletion of a firm or a client group (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md))

identity-service asks (`identity.firm.erasure_requested.v1`), then announces (`identity.firm.deleted.v1`,
`identity.firm.client_deleted.v1`); this service answers, deletes and confirms through libs/records `erasure`
(`config/FirmErasureConfig`, durables `conversation-identity-firm-erasure-requested`, `-deleted`, `-client-deleted`). No flag here: the
request is behind identity's `firm.data_erasure`.

- **Every table has a rule** in `repository/ConversationErasure.kt`: deleted, goes with its parent, or stays and why. A new table needs
  one, and a firm's table needs `select guard_erased_scope('<table>'[, 'client_id']);` in its migration (from `V16`); without
  them `FirmErasureTest` fails.
- **After the mark** (`scope_erasure`) the database refuses rows of that firm or client group (SQLSTATE `TFERA`): the
  consumer drops the event, a request gets 404. Never set `app.erasure` anywhere else to get around it.
- Nothing here stands against a deletion. A message counts by its thread's client group; attachments are document-service's.
- The firm's mail address name is never given out again: `retired_mail_address` keeps a hash of it, and a firm that wants it is told it
  is taken.


## Not built

AF14 leftovers: a reply to a fresh mail (no thread) starting a thread, DKIM
signing by our own relay (the provider signs today). `conversation.mention.created.v1` (design; mentions go through `notify.requested`),
sending attachments, a real vendor's delivery-event adapter (only our neutral payload is read), complaint and unsubscribe
events (the mail state machine has no place for them), retention of `delivery_event` rows, a bounce of a first send
arriving after `resend` being told apart from the resend's (SMTP reuses the Message-ID).

## Tests

`MailboxTest` (inbound address once, idempotent retry, permissions, duplicate, If-Match, moves, history, delete),
`AbsenceCoverTest` (who gets an item the sweep wakes, `coveredFor`, removed absences, RLS), `TriageTest` (commands and guards, history, snooze sweep, filing and restricted clients, priority, bulk, `q`),
`InboundTest` (signature, time, token, size, repeats, replies, paused mailbox, sealed storage, events),
`IsolationAndEventsTest` (RLS, member and portal events, relay), `ThreadMessageTest` (thread reads, `q`, edits,
moves, chat for members and portal contacts, read state, restricted clients, events, RLS), `CommentTest` (mentions and
their notifications, owners' refusals, edit, delete and erasure, restricted clients, RLS; other services' records
through `FakeRecordOwners`), `HttpRecordReadsTest` (the owner check over HTTP against a local stub), `FlagOffTest`,
`MailSendClaimTest` (no second hand-over after a failure past acceptance, by send or sweep; refusal released and retried; concurrent sweeps once; accepted claim only finishes; the member's `confirm_*`), `MailTest` (drafts, seal, permissions, restricted clients, send now and later, the sweep, `mail_sent` lock, provider
moves and resend, refusals and outage, templates filled, replies in threads, RLS), `TemplateTest` (who reads and
changes, placeholders, moves, delete rule, lists, RLS), `LiveChatTest` (state and unread per side, `readByOtherAt`, events, the lead's push, access), `LiveChatFlagOffTest`,
`ServedContractTest`, `ArchitectureTest`. `to-task` is in
`TriageTest`, chat notifications in `ThreadMessageTest`; the fake `FakeMailSender` and `FakeClientNames` stand in for
SMTP and practice-service. Against the local PostgreSQL `conversation` database, each JVM in a throwaway schema; made-up
addresses on `example.test`, random UUIDs and a made-up provider secret only.

## Record kinds (AF52)

`GET /v1/record-kinds` (`RecordKindController`, `RecordKindCatalogue`, `firm.read`, any member of the active firm, no
flag: it is code, the same for every firm) serves every kind of `RecordKinds.ALL` with `kind.lifecycle()`: its statuses
(initial first, `terminal` where no move leaves) and its moves, from the machine `/transitions` (or the command routes)
enforce plus the kind's `otherMoves`: a mailbox going live on the first inbound mail (`MailboxKind.arrival`), a triage
item given to an absent member's cover, woken from its snooze or taken back when the contact answers
(`TriageItemKind.system`), a thread reopened by a new message (`ThreadKind.arrival`) and a mail sent, scheduled or put
back to a draft by the schedule sweep (`MailKind.sending`, the `send` command). Moves only the system makes are
`automatic` with what makes them. `creationStatuses` names the statuses a record is created in (a message is `received`,
or `sent` from a member; a triage item is `new`, or `assigned` from a chat message of a covered client). Commands that
change no status (`file`, `priority`, `to-task` on its own) are not served. `RecordKindsTest` tries every pair of
statuses through the machines against the served moves and checks every status is reached from a creation status.
