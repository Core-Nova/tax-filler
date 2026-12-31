# libs/messaging

Event plumbing for services: the delivered `Message` type, idempotent handling (a redelivery is
acknowledged without running the handler again), an in-memory bus for tests and single-process use,
and the NATS JetStream implementation (`Bus`, `DurableConsumer`). Commands are published with
`CommandPublisher` / `JetStreamCommandPublisher` (message id header, lazy connection).
`NotifyContract` defines stream `NOTIFY`, subject `notify.email.requested` and payload
`EmailRequested` (see [contracts/events/notify.md](../../contracts/events/notify.md)), and the firm services' command
`notify.requested` (`NotifyRequested`: event key, recipient account ids, id refs; AX07 sends it for request reminders).
`FlagsContract` defines stream `FLAGS`, subject `flags.changed` and payload `FlagsChanged` (flag key, environment, revision; never a value).
`ErasureEvents` (`user.deleted`, `user.erasure_completed` on stream `IDENTITY`) with payloads
`UserDeleted` and `ErasureCompleted` (M14).
`IdentityEvents` also names `user.login_failed` with payload `LoginFailed` and `LoginFailureReason` codes (D17; no personal data).
`GrantEvents` (PV10): stream `GRANTS` (`identity.grant.>`, 30 days), `identity.grant.created.v1` (`GrantCreated`) and
`identity.grant.revoked.v1` (`GrantRevoked`, `GrantEndReason` `revoked` or `expired`); ids, scopes, years and times only.
`FirmEvents` (AX04): stream `MEMBERS` (`identity.firm.>`, `identity.member.>`, 30 days), `identity.firm.created.v1`
(`FirmCreated`), `identity.member.joined.v1` (`MemberJoined`), `identity.member.deactivated.v1` (`MemberDeactivated`) and
`identity.member.absence_set.v1` (`MemberAbsenceSet`) and `identity.member.absence_removed.v1`
(`MemberAbsenceRemoved`); ids, firm role keys and dates only.
`PracticeEvents` (AX06): stream `PRACTICE` (`practice.>`, 30 days), `practice.client.status_changed.v1`
(`ClientStatusChanged`), `practice.client.access_changed.v1` (`ClientAccessChanged`: `restricted` and the account ids
assigned), `practice.engagement.created.v1` and `.ended.v1` (`EngagementChanged`: entity, service key, period code; client, start, end and `singlePeriod` since TX04),
`practice.proposal.sent.v1` (`ProposalChanged`) and `.signed.v1` (`ProposalSigned`, with the `engagements` the signature made, AX07), `practice.poa.signed.v1` (`PoaSigned`),
`practice.portal.access_changed.v1` (`PortalAccessChanged`: the access's state after the change, account id, rights
and entity ids; feeds `AccessProjection.portalAccessChanged`); ids and status codes only, never an amount.
`WorkEvents` (AX07): stream `WORK` (`work.>`, 30 days), `work.job.status_changed.v1` (`JobStatusChanged`),
`work.job.assigned.v1` (`JobAssigned`), `work.request.sent.v1` / `.completed.v1` (`RequestSent`, `RequestCompleted`),
`work.approval.requested.v1` / `.answered.v1` (`ApprovalRequested`, `ApprovalAnswered`: `approved` or `query`),
`work.timesheet.submitted.v1` / `.approved.v1` (`TimesheetSubmitted`, `TimesheetApproved`: member and ISO week) and the
command `work.create_from_template` (`CreateFromTemplate`), and the command `work.create_task` (`CreateTask`, AX08:
conversation-service asks for a task with the id it chose and a `sourceRef`, never a title); since AX12 also
`work.job.planned.v1` (`JobPlanned`: a new job or a changed due date or budget, with `budgetHours`) and
`work.time_entry.changed.v1` (`TimeEntryChanged`: member, day, minutes, billable, job, client, `deleted`) and
`work.meeting.changed.v1` (`MeetingChanged`: client, host, start, end, status, `deleted`; no consumer yet); ids and codes only.
`ConversationEvents` (AX08): stream `CONVERSATION` (`conversation.>`, 30 days), `conversation.triage.item_created.v1`
(`TriageItemCreated`: item and channel), `conversation.triage.item_changed.v1` (`TriageItemChanged`, AX12: status,
assignee, client group) and `conversation.message.received.v1` (`MessageReceived`: message, thread,
client once filed, channel) and `conversation.feedback.rated.v1` (`FeedbackRated`, AF43: feedback, kind, job or message, client,
member, score 1 to 5; never the comment); ids and channel codes only, never an address, a subject or text.
`ComplianceEvents` (AX09): stream `COMPLIANCE` (`compliance.>`, 30 days), `compliance.aml.submitted.v1`,
`.high_risk.v1`, `.approved.v1` and `.rereview_due.v1` (`AmlFileEvent`: file, client group, rating); ids and the
rating code only, never an answer or an owner; and `.evidence_released.v1` (`AmlEvidenceReleased`: AML file, firm files, reason);
`.evidence_checked.v1` (`AmlEvidenceChecked`) answers `document.evidence_unconfirmed` (`EvidenceUnconfirmed`, `DocumentEvents`).
`AccountingEvents` (TX09): stream `ACCOUNTING` (`accounting.>`, 30 days), `accounting.profile.changed.v1` and
`accounting.vat_period.status_changed.v1`, `accounting.payroll_run.status_changed.v1` (TX12); ids, codes and the month only, never a partner or an amount.
`SearchEvents` (AX12): stream `SEARCH` (`search.>`, 30 days), `search.doc.upserted.v1` / `.removed.v1`
(`SearchDocChanged`: type, id, client group, state, `label`): the search feed of insights-service, the one firm channel
that carries names (only as the source shows them unsealed); published by practice, work, billing and document-service. `FirmInvoiceEvent` (billing) names the
issued invoice's `dueDate` since AX12 (a date; firm events never carry amounts: consumers read them over HTTP).
Revoked-grant cache (PV11): `RevokedGrantCache` is libs/security's `RevokedGrants` (libs/web's `PermissionGuard` reads it);
it keeps a revoked grant id until the grant's planned end, at most 24 hours after the revocation, and reads the event
payload (ISO or numeric times). `RevokedGrantFeed` fills it: one ordered, ephemeral consumer per instance (every
instance needs every revocation, so no durable) on `identity.grant.revoked.v1`, starting `replay` (default 10 minutes,
longer than a 5-minute delegated token) back so a restart forgets nothing that matters (the window is judged by the NATS server against the service's clock: a clock off by up to 5 minutes
either way loses nothing, because replay is twice a token's life; keep clocks in sync with NTP); it connects in the background and
retries. Services wrap it in their lifecycle (filing- and submission-service `RevokedGrantFollower`). `CaseEvents` also
names `case.awaiting_approval` and `case.approved` (PV11, filing-service) and `case.documents_requested` (N12, filing-service).
Failure reports (OP01c, `DeliveryFailures.kt`): `DurableConsumer` (so `ConsumerRunner`) and `OutboxRelay` tell the port
`DeliveryFailureReporter` once per failed delivery (the handler threw: durable name, subject, delivery count) and once per
failed publish or failed relay pass (subject, attempt), before the message is retried or terminated; a handled message
(acknowledged, skipped as a duplicate) is never reported, and neither is the payload, a header or a message id. The
port is empty until libs/web's `DeliveryFailureAutoConfiguration` installs the GlitchTip reporter (a DSN is set); a
reporter that throws is ignored. Tests: `DeliveryFailureTest`, `OutboxRelayTest`.
A transactional outbox for any service: `OutboxStore` / `JdbcOutboxStore` (table `outbox_event`, the
service's own migration; pass a transaction-aware data source so `add` joins the caller's transaction)
and `OutboxRelay` (row id as message id, capped exponential backoff, purge after 7 days), driven through
a `TransactionRunner`. `ConsumerRunner` connects in the background, ensures the stream and runs one
`DurableConsumer` until closed (services wrap it in their lifecycle).
`OutboxWriter` is the write side alone (a service with its own outbox repository adapts it). `AuditEvents` (stream
`AUDIT`, `audit.>`, 30 days; subject `audit.decision.v1`) and `OutboxDecisionRecorder`, the `DecisionRecorder` of
libs/security on the outbox: an allow joins the caller's transaction, a deny is written in a transaction of its own
(PV08, [contracts/events/audit.md](../../contracts/events/audit.md)). `JetStreamCommandPublisher` takes more streams to
make sure of (`alsoStreams`), so a relay can publish decision records beside its own events.
Never log message data: events can carry personal data.

**When a handler fails** (`DurableConsumer`, `ConsumerSettings`): the event comes back after 1 s, 5 s, 30 s, 2 min, 10 min, 30 min
and then every hour until it is handled; there is no last try unless the consumer sets `maxDeliveries`. Only commands that lose
their point do: e-mails (10 tries, nearly 4 hours) and phone codes (5 tries, 2.5 minutes); `onGiveUp` then runs, and the message
ends only when that succeeded. From the last step on the event is _parked_: counted at each failed try and alerted on
(`TaxfillerEventParked`). When only the database is away (`databaseAway`) the consumer keeps the event, asks again every 5 s and
tells the server it is still at work, so an outage of minutes costs no tries. `IdempotencyStore` remembers an event after its
handler returned, never before. A changed setting reaches a consumer an older release created (add or update, then bind).
Because a failed event comes back after later ones, a handler that writes a state must ask libs/records `ProjectionClock` (or
compare the time in its own row) before it does.

**An event about a deleted firm or client group** (V48): the database refuses to write its row (libs/common `ErasedScope`), so
`DurableConsumer` acknowledges and drops it instead of retrying for ever. `FirmErasure.kt` holds the messages of the deletion itself.

Metrics (OP19, `MessagingMetrics.kt`): the port `MessagingMetrics`, its Micrometer adapter `MicrometerMessagingMetrics` and the
process-wide `MessagingMeters` (Micrometer's global registry, which Spring Boot binds to the service's registry; a test
`install`s its own, a throwing recorder is ignored). `OutboxRelay` counts `taxfiller.outbox.published` and
`taxfiller.outbox.publish.failures` (`kind` `publish` or `pass`) and, at most every `OutboxSettings.backlogEvery` (15 s), sets
`taxfiller.outbox.unpublished` and `taxfiller.outbox.oldest.unpublished.seconds` from `OutboxStore.backlog` (implemented by
`JdbcOutboxStore`; other stores report none); tag `outbox` is `OutboxSettings.name`. `DurableConsumer` samples
`taxfiller.messaging.consumer.pending` and `.ack_pending` (tags `stream`, `consumer`) every 30 s (`ConsumerLagSampler`) and
counts `.parked` and `.given_up`.
`Bus.connect` counts `taxfiller.messaging.nats.connect.failures` and its `NatsConnectionMeter` keeps
`taxfiller.messaging.nats.disconnected` (connections of that `client` without a server) and `.disconnects`. Tags are names
fixed in code, never a subject with an id, a message id or a payload. Alerts: `deploy/platform/monitoring/rules.yaml`
(group `taxfiller.messaging`). Tests: `MessagingMetricsTest`.

- Build and test: `.\gradlew.bat :libs:messaging:build` (needs `pnpm infra:up`, NATS on localhost:4222)
- Source: `src/main/kotlin/bg/taxfiller/messaging`
- Integration tests (TP04g): `src/test/kotlin/bg/taxfiller/messaging/integration/NatsMessagingIntegrationTest` run the lib's
  `Bus`, `JetStreamCommandPublisher`, `DurableConsumer`, `ConsumerRunner` and `RevokedGrantFeed` against the real server of
  `pnpm infra:up`: delivery with message id and stamped `schemaVersion`, dedup by message id, redelivery after a throwing
  handler and after the ack wait, give-up after the maximum deliveries where one is set, a consumer of an older release taken over, the idempotency store (also after a failure), request
  and reply with the `_INBOX.<user>.` prefix, the ordered feed and the tolerant reader (newer version, unknown fields). Address
  `NATS_URL` (default `nats://localhost:4222`), credentials `NATS_USER` / `NATS_PASSWORD` (anonymous compose `dev` user when
  unset; the inbox test logs in as `filing-service` with its development password from `infra/nats/nats.conf`). Without
  a reachable server every test is skipped with a reason. Each test creates its own stream, subjects and consumers (unique
  names per run) and deletes them.
- Configuration: the NATS address is given by the service that uses it (local default
  `nats://localhost:4222`, see the [repository README](../../README.md)). `Bus.connect` logs in as `NATS_USER` with
  `NATS_PASSWORD` (`NatsCredentials`, P06a) and then uses the reply inbox `_INBOX.<user>.`, the only one its NATS user may
  read; without `NATS_USER` it connects anonymously (docker compose only). `NatsPermissionsProbeTest` runs the jnats calls of
  the services against the generated users when `NATS_AUTH_CHECK_URL` is set (runbook 5.5).

## Event versions (PV15)

- `EventVersions`: the table of [contracts/events/versions.yaml](../../contracts/events/versions.yaml), copied into the jar
  at build time. `JetStreamCommandPublisher` stamps `schemaVersion` (the subject's current version) into every JSON-object
  payload that has none, so every service's events carry it without code of their own.
- `Upcasters` / `EventUpcaster`: steps from version n to n + 1 per subject. `DurableConsumer` and `ConsumerRunner` take
  `upcasters` and apply them before the handler; `Event.schemaVersion` is the version after upcasting (1 when absent).
  The ordered followers (`RevokedGrantFeed`, libs/flags `FlagsChangedSubscriber`) read their payloads tolerantly and
  have no upcasters yet.
- Tolerant-reader tests (PV15b): `FutureEvents` (test fixtures of this library, `testImplementation(testFixtures(project(":libs:messaging")))`)
  turns a realistic sample payload into what a producer one release ahead sends: an unknown field (top level and nested)
  and `schemaVersion` one above the subject's current one. Every consumer has a test that feeds it through its real
  handler and asserts the effect (admin usage counts, audit decisions and `user.deleted`, notification email and
  erasure, filing and submission erasure, document events and revoked grants, identity erasure confirmations, and
  document-service's scan, `user.deleted` and revoked-grant handlers in `tests/service/test_tolerant_reader.py`).
  A new consumer adds one. `RevokedGrantFeed` counts its replay window from `start()`, not from the moment the connection
  succeeds, so a slow connect cannot lose a revocation published meanwhile.
- Rules: an additive change keeps the version; a breaking one raises it in `versions.yaml` and in the catalogue
  (`x-schema-version`) and registers an upcaster in each consumer. Consumers ignore fields they do not know.
