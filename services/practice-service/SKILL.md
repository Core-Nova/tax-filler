---
name: svc-practice-service
description: Contract and rules for practice-service, the firm's client side (AX06) — client groups and their lifecycle, entities, contacts with roles, pinned facts, assignments and restricted-client access, the service catalogue, engagements, proposals with e-signature, on the record pattern of libs/records. Use when changing a practice record type, its state machine, client access, signing or the practice events.
---

# practice-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `practice`), NATS JetStream. Port 8091.

**Builds alone:** `.\gradlew.bat :services:practice-service:check`; `libs/*` only, never another service.

Contract: [openapi/practice.yaml](../../contracts/openapi/practice.yaml) (the spec; `ServedContractTest` compares what
springdoc sees with it). Events: `practice.*` and the identity member events in
[asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design: "Firm workspace architecture" tab; statuses from
`LIFE` in [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html).

## Built (slices A and B)

| Record (`type`, table)                  | Statuses and moves (action key)                                                                                                                                                                                                                                   | Write permission |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| client group (`client`, `client_group`) | prospect → client (`ClientActivation`: a signed proposal or a new engagement, never by hand); client → leaving `offboard` (input `handoverDate`); leaving → former `handover`; former → client `takeback`. Moves need `client.offboard` (partner). Never deleted. | `client.write`   |
| entity (`entity`)                       | active ↔ dormant (`dormant`, `reactivate`), active/dormant → closed `close`, closed → active `reopen`                                                                                                                                                             | `client.write`   |
| contact (`contact`)                     | active ↔ inactive (`deactivate`, `activate`); roles per entity (or the whole group) in `data.roles`                                                                                                                                                               | `client.write`   |
| fact (`fact`)                           | `pinned` only; unpin = delete; `pinnedBy` set by the server                                                                                                                                                                                                       | `client.write`   |
| assignment (`assignment`)               | `active` only; one per client group (409 `duplicate`); lead, backup, team, `restricted`                                                                                                                                                                           | `client.assign`  |

| catalogue service (`service`) | live ↔ retired (`retire`, `offer`). Firm-wide (`client_id = id`, no `client` in the resource); `key` unique (409 `duplicate`) and immutable; with engagements not deleted (`has_engagements`) | `firm.manage` |
| engagement (`engagement`) | active → ended `end` (input `endDate`, default `to` or today). Entity and service immutable; service must be `live`; fee in the currency of `from`'s year (`wrong_currency`); `proposalId` set by the server; from a proposal not deleted (`from_proposal`) | `client.write` |
| proposal (`proposal`) | draft → sent (`/send`, a command), sent → viewed / signed / declined (provider callback); `withdraw`, `decline` (sent, viewed), `reopen` (declined, withdrawn → draft). Sent and viewed lock with `proposal_sent` (moves still work), signed with `proposal_signed` for good | `proposal.write` |

Plus `POST /v1/clients/bulk` (action `assign`, per-id results, restriction kept). Reads need `client.read`.

Not built yet: slice C (powers of attorney, KEP register, intake forms, portal access). Its paths are listed as
pending in `scripts/contract-permissions.mjs` (`KOTLIN_PENDING`) and ignored in `ServedContractTest`; the slice
removes its prefixes.

## Rules

- **Record pattern** (libs/records): envelope with `status{key,tone}`, `actions` (the moves this caller's firm roles
  hold, plus `edit`/`delete`), `lock`; `ETag`/`If-Match` (428 missing, 409 `record_changed`); JSON Merge Patch
  (`application/merge-patch+json`), validated against the type's `*Data` DTO after the merge; `Idempotency-Key` on
  creates (a retry returns the record the first request made; another body is 422); a history line per change with
  field names only.
- **Tenancy.** The firm is the token's `ws`, never the request. Every transaction starts with `FirmScope.bind`
  (`FirmTransactions`); every table except `outbox_event` has forced RLS on `firm_id`; queries still filter by firm.
  The `/{id}` loader (`RecordAccessService`) reads in the caller's firm, so another firm's record is 404; the resource
  carries `client`, so a restricted client is 404 for unassigned people without `client.restricted.read`. Lists leave
  them out the same way. A create names its client in the body: the client itself is decided there
  (`ClientReferences`; hidden or missing is 400 `validation_failed` on `clientId`).
- **Member ids** in assignments (`leadId`, `backupId`, `teamIds`) and in events are account ids (token `sub`,
  identity `MemberData.userId`): the ids the decision function and `client_access` use.
- **Locks.** A former client is locked (`client_former`), and so is every record of it (edits, moves, deletes,
  creates under it: 409 `record_locked`); the client's own `takeback` still works.
- **Access projection.** Assignment changes update this service's `client_access` in the same transaction and publish
  `practice.client.access_changed.v1` (`restricted`, `memberIds`). `identity.member.joined.v1` /
  `identity.member.deactivated.v1` feed `member_status` (durables `practice-identity-member-joined`,
  `practice-identity-member-deactivated`): a deactivated member is refused at once (`member_inactive`). The guard
  reads the projection through `FirmScopedFacts` (binds the decision's firm).
- **Prospect → client.** `ClientActivation` moves a prospect to `client` in the transaction of a manual engagement
  create (actor: the member) or of a signature (actor `system`, event `actorId` null): version, history line,
  `practice.client.status_changed.v1`. Any other status is left alone. The AML approval the design also asks for
  comes with compliance-service.
- **Proposals and signing.** Lines live in `data.lines` (service key, entity, from, fee); `total` is their sum when
  they share a currency. `POST /send` (If-Match, draft only, at least one line, an entity per line or on the proposal,
  an active signer contact of the client, else 400 naming each field) asks the `SignatureProvider` (`client/`; now
  `SimpleSignatureProvider`, a qualified provider is another implementation) for a signing request, stores it in
  `signature_request` and emits `practice.proposal.sent.v1`. The cover `message` goes to the provider only.
- **Sign callback** (`POST /v1/proposals/{id}/sign-callback`, `@NoPermission`, public path, no token): the hex
  HMAC-SHA256 of the raw body in `X-Signature` under `taxfiller.practice.esign.callback-secret`
  (`PRACTICE_ESIGN_CALLBACK_SECRET`; empty refuses everything) is checked first (401 `invalid_signature`). The firm
  is then read from the proposal's `signature_request` through the `signature_request_callback` RLS policy (select
  only, the one proposal named in `app.callback_proposal`), the firm's `firm.practice` flag decides (404 when off;
  the flag gate skips this path because it cannot know the firm), and the rest runs bound to the firm. Repeated
  `eventId`s (`signature_event`) change nothing. `signed` locks the proposal, creates one engagement per line
  (`EngagementFactory`, actor `system`), activates a prospect and emits `practice.proposal.signed.v1` (work-service
  makes the jobs from it). History lines of provider moves name the signer contact.
- **Events** go through the outbox (`outbox_event`, relay every 2 s, stream `PRACTICE`); access decision records
  (`audit.decision.v1`) use the same outbox. Ids and status codes only. Engagement events carry a period code after
  the service's recurrence (`2026-03`, `2026-Q1`, `2026`): of `from` when created, of `to` (or today) when ended or
  deleted while active.
- **Flag** `firm.practice` (default off, targeting key = firm id): off, every `/v1` route is 404 (`PracticeFlagGate`,
  before the access check; the sign callback checks it after finding the firm, so an unsigned callback is 401 even
  when off). Until the service can fetch admin-service's snapshot (it needs a service token), an
  environment turns flags on with `PRACTICE_FLAGS_ENABLED=firm.practice`.
- Lists page by offset behind an opaque cursor; `sort` is `name`, `createdAt`, `updatedAt` or `status` (`-` for
  descending); `q` matches the name (entity: also register number, contact: also e-mail, fact: text).

## Tests

`ClientGroupTest`, `ChildRecordsTest`, `AssignmentTest`, `IsolationAndEventsTest` (RLS, member events, relay),
`ServiceCatalogueTest`, `EngagementTest`, `ProposalTest` (send, callback, signed lock, engagements, RLS of the new
tables and the callback policy), `FlagOffTest` (also a signed callback with the flag off), `ServedContractTest`,
`ArchitectureTest`. Against the local PostgreSQL `practice` database, each JVM in
a throwaway schema; made-up names and random UUIDs only.
