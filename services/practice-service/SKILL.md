---
name: svc-practice-service
description: Contract and rules for practice-service, the firm's client side (AX06) — client groups and their lifecycle, entities, contacts with roles, pinned facts, assignments and restricted-client access, the service catalogue, engagements, proposals with e-signature, powers of attorney, the KEP register, intake forms and portal access, on the record pattern of libs/records. Use when changing a practice record type, its state machine, client or portal access, signing or the practice events.
---

# practice-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `practice`), NATS JetStream. Port 8091.

**Builds alone:** `.\gradlew.bat :services:practice-service:check`; `libs/*` only, never another service.

Contract: [openapi/practice.yaml](../../contracts/openapi/practice.yaml) (the spec; `ServedContractTest` compares what
springdoc sees with it). Events: `practice.*` and the identity member events in
[asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design: "Firm workspace architecture" tab; statuses from
`LIFE` in [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html).

## Built (slices A, B and C)

| Record (`type`, table)                              | Statuses and moves (action key)                                                                                                                                                                                                                                                                                             | Write permission |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| client group (`client`, `client_group`)             | prospect → client (`ClientActivation`: a signed proposal or a new engagement, never by hand); client → leaving `offboard` (input `handoverDate`); leaving → former `handover`; former → client `takeback`. Moves need `client.offboard` (partner). Never deleted.                                                           | `client.write`   |
| entity (`entity`)                                   | active ↔ dormant (`dormant`, `reactivate`), active/dormant → closed `close`, closed → active `reopen`                                                                                                                                                                                                                       | `client.write`   |
| contact (`contact`)                                 | active ↔ inactive (`deactivate`, `activate`); roles per entity (or the whole group) in `data.roles` (owner, director, manager, accountant_contact, payroll, billing, approver, other; several per entity)                                                                                                                   | `client.write`   |
| fact (`fact`)                                       | `pinned` only; unpin = delete; `pinnedBy` set by the server; with `firm.crm` at most 10 per client group (400 `limit_reached` on `text`)                                                                                                                                                                                    | `client.write`   |
| lead (`lead`, AF39, `firm.crm`)                     | new → contacted / proposal_sent / won / lost and back (`reset`, `contact`, `propose`, `win`, `lose` with input `lostReason`; lost → new only). Firm-wide (`client_id = id`). `win` makes a prospect client group (`LeadConversion`) and stores its id in `data.clientId`. Owner must be an active member (400 `not_member`) | `client.write`   |
| related person (`related_person`, AF39, `firm.crm`) | `active` only; of a client group, optionally from one of its contacts, to exactly one other client group or contact (readable by the caller); a contact with links is deactivated, not deleted (`has_related`)                                                                                                              | `client.write`   |
| assignment (`assignment`)                           | `active` only; one per client group (409 `duplicate`); lead, backup, team, `restricted`                                                                                                                                                                                                                                     | `client.assign`  |

| catalogue service (`service`) | live ↔ retired (`retire`, `offer`). Firm-wide (`client_id = id`, no `client` in the resource); `key` unique (409 `duplicate`) and immutable; with engagements not deleted (`has_engagements`) | `firm.manage` |
| engagement (`engagement`) | active → ended `end` (input `endDate`, default `to` or today). Entity and service immutable; service must be `live`; fee in the currency of `from`'s year (`wrong_currency`); `proposalId` set by the server; from a proposal not deleted (`from_proposal`) | `client.write` |
| proposal (`proposal`) | draft → sent (`/send`, a command), sent → viewed / signed / declined (provider callback); `withdraw`, `decline` (sent, viewed), `reopen` (declined, withdrawn → draft). Sent and viewed lock with `proposal_sent` (moves still work), signed with `proposal_signed` for good | `proposal.write` |

| power of attorney (`poa`) | draft → signing `send`, signing → signed `sign` (input `signedOn`, default today; `practice.poa.signed.v1`), signed → active `register` (input `registeredOn`), active → renewing `renew`, renewing → active `renewed` (inputs `signedOn`, `expiresOn`), active → revoked `revoke`, revoked → draft `prepare`. Of an entity of the client; `expiresOn` after `signedOn` (`before_signed`); only a draft is deleted (`not_draft`) | `poa.write` |
| KEP certificate (`kep`) | valid → ordered `order`, ordered → valid `install` (input `expiresOn`, required and later than the old one: `not_later`). One per holder (409 `duplicate`); holder and `holderKind` (default `member`) immutable. A member's certificate is firm-wide (`client_id = id`, no `client` in the resource; the member id is not checked here, the service keeps no member list); a contact's belongs to the contact's client group (restricted clients hide it) | `poa.write` |
| intake form (`intake_form`, table `intake_form`) | draft → sent `send` (`sentAt`), sent → draft `recall`, sent → submitted `submit` (`submittedAt`), submitted → sent `reopen`. Answers in `data.answers`: text (≤ 2 000), number, yes/no or empty, else 400 on `answers[i].answer`; never logged | `client.write` |
| portal access (`portal_access`, table `client_portal_access`) | invited/active → removed `remove`, removed → invited `reinvite` (`invitedAt` again, the account forgotten). No member moves it to `active`: command `invite` mails the contact, their acceptance activates it (see "Portal access"). One per contact (409 `duplicate`); the contact is of the same group, active when invited, immutable; `entityIds` of the group (empty: all); `rights` from sign, pay, upload, approve (sorted, no repeats); `accountId`, `invitationId` and `invitedAt` set by the server | `client.write` |

Plus `POST /v1/clients/bulk` (action `assign`, per-id results, restriction kept). Reads need `client.read`. The lists of
powers of attorney and KEP certificates take `expiringWithin` (days: expiry at most today plus that many, already
expired included; 0 to 3650) and `sort=expiresOn`; the KEP list filters by `holder`.

## Rules

- **Record pattern** (libs/records): envelope with `status{key,tone}`, `actions` (the moves this caller's firm roles
  hold, plus `edit`/`delete`), `lock`; `ETag`/`If-Match` (428 missing, 409 `record_changed`); JSON Merge Patch
  (`application/merge-patch+json`), validated against the type's `*Data` DTO after the merge; `Idempotency-Key` on
  creates (a retry returns the record the first request made; another body is 422); a history line per change with
  field names only.
- **Tenancy.** The firm is the token's `ws` (only with `ws_roles`: a `ws` alone is a solo workspace and behaves like no `ws`, `FirmClaims`, `SoloWorkspaceTest`), never the request. Every transaction starts with `FirmScope.bind`
  (`FirmTransactions`); every table except `outbox_event` has forced RLS on `firm_id`; queries still filter by firm.
  The `/{id}` loader (`RecordAccessService`) reads in the caller's firm, so another firm's record is 404; the resource
  carries `client`, so a restricted client is 404 for unassigned people without `client.restricted.read`. Lists leave
  them out the same way. A create names its client in the body: the client itself is decided there
  (`ClientReferences`; hidden or missing is 400 `validation_failed` on `clientId`).
- **Entity size class (AF41).** `EntityData.sizeClass` (`micro`, `small`, `medium`, `large`: the Accounting Act art. 19
  categories, the values of document-service's SAF-T readiness check) and `sizeClassAsOf` (the balance-sheet date it was
  determined for) are optional, plain data on the entity's create and edit (`client.write`, no flag). A person enters
  them; nothing computes a class from figures (thresholds are tax-year data, not service code). `EntityRules` refuses a
  class without its date or a date without a class (400 `required` on the missing one) and a date after today in every
  time zone (400 `in_future`); an unknown class is 400 `Pattern`. Stored in the entity's `data` (jsonb), so no migration.
  The client prefills the SAF-T readiness form with it. Tests: `ChildRecordRulesTest`, `ChildRecordsTest`.
- **Member ids** in assignments (`leadId`, `backupId`, `teamIds`) and in events are account ids (token `sub`,
  identity `MemberData.userId`): the ids the decision function and `client_access` use. AF04: every id a create or edit
  adds must be an active member of the firm as `member_status` knows it (identity announced them joined and not
  deactivated; unknown is refused): 400 `not_member` on `leadId`, `backupId` or `teamIds`. The backup is not the lead
  (400 `same_as_lead` on `backupId`). Ids already on the assignment are not checked again, so a member who left never
  blocks an edit (removing them included). Bulk `assign` reports the same per client.
- **Locks.** A former client is locked (`client_former`), and so is every record of it (edits, moves, deletes,
  creates under it: 409 `record_locked`); the client's own `takeback` still works.
- **Access projection.** Assignment changes update this service's `client_access` in the same transaction and publish
  `practice.client.access_changed.v1` (`restricted`, `memberIds`, and since AF05 `leadId`, the assignment's lead or null
  after a delete; since AF04 `backupId`, the backup or null). `identity.member.joined.v1` /
  `identity.member.deactivated.v1` feed `member_status` (durables `practice-identity-member-joined`,
  `practice-identity-member-deactivated`): a deactivated member is refused at once (`member_inactive`). The guard
  reads the projection through `FirmScopedFacts` (binds the decision's firm).
- **Prospect → client.** `ClientActivation` moves a prospect to `client` in the transaction of a manual engagement
  create (actor: the member) or of a signature (actor `system`, event `actorId` null): version, history line,
  `practice.client.status_changed.v1`. Any other status is left alone.
- **AML gate** (AX09, flag `firm.aml_required`, default off, targeting key the firm). On, `ClientActivation` asks
  `AmlGate` first: a group without an approved AML file stays a prospect and is marked waiting (`client_aml_gate`,
  ids and times only). `compliance.aml.approved.v1` (durable `practice-compliance-aml-approved`) records the approval
  and, when the group was waiting, moves it to `client` as `system`; an approval alone makes no client, and a
  redelivery changes nothing more. Off, nothing waits (the slice A behaviour).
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
- **Portal invitation.** `POST /v1/portal-access/{id}/invite` (`PortalInviteService`, `client.write`, `If-Match`; status
  `invited`, else 409; an active contact with an `email`, else 400) calls identity-service `POST /v1/contact-invites` with
  the caller's token (`HttpPortalInvitations` over the generated `CreateContactInviteApi`, F02a; an answer not of the contract's shape counts as unavailable; 503 `identity_unavailable`, nothing changed) and keeps the invitation's id
  in `data.invitationId`. The contact accepts at identity-service with their own account and verified address;
  `identity.firm.contact_joined.v1` (durable `practice-identity-contact-joined`, `PortalJoinService`) then activates the
  access, only for the event's firm, while it is `invited`, not locked, and waits for exactly that invitation; anything
  else is ignored. Deactivating or deleting a contact removes their access in the same transaction
  (`PortalAccessWriter.contactChanged`); back again, they are invited anew. An access a member had joined by hand before
  this existed has no accepted invitation, so identity issues no contact token for it: remove, reinvite, invite.
- **Portal access.** Every change of a portal access writes this service's `portal_access` projection (libs/records
  `RecordsSchema.PORTAL_TABLES`, `AccessProjection(jdbc, portal = true)`) in the same transaction and publishes
  `practice.portal.access_changed.v1` with the access's state after the change (`active` only for status `active`
  with an account; `status` says which state it is in). For a token with `contact` in `ws_roles`, `FirmScopedFacts` then answers the decision function's
  `portalAccess` for the record's client: `portal.read` and `portal.message` plus `portal.<right>` per right, so a
  contact who joined may sign or pay for that client group at once and loses it when removed. Entity narrowing
  (`entityIds`) is carried for the portal routes; the decision function decides per client group only.
- **Powers of attorney and KEP.** The service records what the firm did and when; it decides no legal question.
  Whether a power of attorney needs a qualified electronic signature or a notary's certification for the authority
  it is given to is `[verify]` (check against primary sources before any rule depends on it).
- **Events** go through the outbox (`outbox_event`, relay every 2 s, stream `PRACTICE`); access decision records
  (`audit.decision.v1`) use the same outbox. Ids and status codes only. Engagement events carry a period code after
  the service's recurrence (`2026-03`, `2026-Q1`, `2026`): of `from` when created, of `to` (or today) when ended or
  deleted while active.
- **Search feed (AX12).** `SearchFeedRules` wraps the rules of client groups (`client`), entities (`entity`) and contacts
  (`person`) and publishes `search.doc.upserted.v1` through the same outbox, in the transaction of the change (on create
  and when `data.name` or the status changed; `ClientActivation` too), and `search.doc.removed.v1` on delete (entities and
  contacts; client groups are never deleted). The label is `data.name` only: contact details, register numbers and notes
  never go out. Test: `SearchFeedTest`.
- **CRM (AF39).** Flag `firm.crm` (default off, targeting key the firm): off, `/v1/leads` and `/v1/related-people` are 404 (`CrmFlagGate`) and pinned facts have no limit. `referralSource` (client, partner, accountant, web, event, advertising, other) and `referralNote` sit on client groups and leads. No new events: lead moves are history lines (field names only); winning a lead emits only the client's search document. Names, e-mails, notes and fact texts never leave the record. Tests: `CrmTest`, `CrmFlagOffTest`.
- **Ready-made services (TX04).** Flag `firm.service_catalogue` (default off; off, these routes are 404, `ServiceCatalogueFlagGate`,
  and the wider fee units 400 `not_available`). The data is [libs/service-catalogue](../../libs/service-catalogue/README.md), one file per
  country (`taxfiller.practice.country`), shared with work-service. `GET /v1/service-catalogue` (`group`, `q`; `firmService` says what
  the firm has), `GET /v1/service-catalogue/{key}` (steps, documents, deadline rules, roles), `POST /v1/services/seed` (`firm.manage`;
  existing keys in `skipped`, an unknown key 400 and nothing made; no fee: the firm sets it; `once` and `event` services are
  `recurrence: none` here). `GET /v1/clients/{id}/service-suggestions` applies the catalogue's `suggest` rules to the entities' kind,
  `vatRegistered`, `employees` (new optional field) and dormant status, without what an active engagement covers, and lists
  `missingFacts`; it changes nothing. Code: `ServiceCatalogueLibrary`, `ServiceSuggestionService`, `SuggestionRules`.
- **Fee units (TX04).** Beside `per_period`, `one_off`, `per_hour`: `per_document_band` (`documentBands`, rising `upTo`, the last may be
  open), `per_employee`, `per_return`, `percentage` (`percent` above 0 to 100, `percentOf` in words), with an optional `minimumFee`
  where the sum depends on a quantity. `fee` stays required and is what billing-service bills per unit (the price of one, the agreed band,
  the fixed part of a percentage). A proposal line takes the same fields and its engagement keeps them (`FeeTerms.copy`); lines
  whose sum depends on a quantity give the proposal no `total`; the terms are part of `contentHash` only when there are any, so
  older hashes stay; a renewal and a fee change move bands and minimum like the fee, never the percentage. Checks: `FeeTermsRules`.
  Tests: `ServiceCatalogueSeedTest`, `FeeTermsRulesTest`, `SuggestionRulesTest`, `CrmFlagOffTest`.
- **Flag** `firm.practice` (default off, targeting key = firm id): off, every `/v1` route is 404 (`PracticeFlagGate`,
  before the access check; the sign callback checks it after finding the firm, so an unsigned callback is 401 even
  when off). Until the service can fetch admin-service's snapshot (it needs a service token), an
  environment turns flags on with `PRACTICE_FLAGS_ENABLED=firm.practice`.
- Lists page by offset behind an opaque cursor; `sort` is `name`, `createdAt`, `updatedAt` or `status` (`-` for
  descending); `q` matches the name (entity: also register number, contact: also e-mail, fact: text).

## Tests

- Event contract (TP05, `src/test/kotlin/.../contract/EventContractTest.kt`, no Spring context): the `practice.*` events, the search feed and notify.requested from `OutboxPracticeEventRecorder` are built with a fixed clock and each payload is validated against its schema in `contracts/asyncapi/events.yaml` (after the `schemaVersion` stamp; a field the schema does not declare fails too). `EventSchemaAssert` needs `libs.json.schema.validator`. The repo-level check is `scripts/event-contracts.mjs`.

- Unit tests (TP04b, `src/test/kotlin/bg/taxfiller/practice/unit/`, no Spring context and no database): `ClientGroupLifecycleTest`
  (prospect, client, leaving, former: offboarding asks for the handover date, a former client is locked and taken back,
  the portal goes with it, lead and restriction shown), `KindsMachinesTest` (every other record type's moves and locks),
  `AssignmentRulesTest` (one per client group, backup is not the lead, only active members, the access projection and its
  event), `ChildRecordRulesTest` (entities, contacts, facts and the pin limit), `EngagementRulesTest` (entity, service and fee
  currency, dates, the period code of the events, activation), `ClientActivationTest`, `PortalAccessRulesTest`,
  `FeesAndLeadsTest` (decimal fee totals, the lead pipeline), `BrandingRulesTest` (AF27: WCAG contrast of the accent, logo
  type, size and pixels from the bytes), `BrandingServiceTest`, `MappersTest`. Concrete repositories and services are
  Mockito mocks, interfaces have small in-memory fakes; `anyK()` and `captureK()` in `UnitFixtures.kt`. SQL, RLS and the
  HTTP layer stay in the Spring tests below.

`ClientGroupTest`, `ChildRecordsTest`, `AssignmentTest`, `IsolationAndEventsTest` (RLS, member events, relay),
`ServiceCatalogueTest`, `EngagementTest`, `ProposalTest` (send, callback, signed lock, engagements, RLS of the new
tables and the callback policy), `PoaTest`, `KepTest`, `IntakeFormTest`, `PortalInviteTest` (who invites, which acceptance counts, the contact's end), `PortalAccessTest` (the decision function's
`portalAccess` through the projection), `AmlGateTest` (the wait for an approved AML file with `firm.aml_required` on),
`FlagOffTest` (also a signed callback with the flag off), `ServedContractTest`,
`ArchitectureTest`. Against the local PostgreSQL `practice` database, each JVM in
a throwaway schema; made-up names and random UUIDs only.

## Contact match for incoming mail (AF14)

`POST /v1/internal/contact-matches` `{firmId, email}` is a machine route (P06, `contracts/service-calls.yaml` hop
`conversation-contact-matches`): only conversation-service's client token with scope `contacts:match` and audience
`practice-service`, no member and no flag interceptor (`/v1/internal/**` is excluded). It answers the firm's active
contacts whose e-mail equals the address (case ignored, at most 10) with `clientId`, `contactId` and the one entity
their roles name (else none); an empty list while `firm.practice` is off for that firm. No address is logged.
conversation-service files a new mail thread to the client only when exactly one client matches.

## Authorities (AF33, flag `firm.authorities`, default off)

Register fields added to `poa` (`holderKind` member or firm, `holderId` an active member: 400 `not_member`,
`capabilities` of `filing`, `eservices`, `representation`) and `kep` (`issuer`, `serial`; never a key or PIN). With the
flag on: `GET /v1/entities/{id}/filing-authority?authority=nra|nssi` (who may file; `FilingAuthorityService`) and the daily
expiry sweep (`AuthoritySweepService`, 07:00 Europe/Sofia, `authority_alert`, `notify.requested` keys
`practice.poa|kep.expiring_30|_7|_expired`, ids only). Rules and sources: [authorities skill](../../skills/tax-law/bg/authorities/SKILL.md).
For work-service only: `GET /v1/internal/entities/{id}/filing-authority?firmId=&authority=` (`FilerDirectoryController`,
scope `filers:read`, call map `work-practice-filers`) answers the same view for the firm named, whatever `firm.authorities`
says; work-service refuses `file` on a job to a member it does not list while `firm.filer_check` is on.
Tests: `AuthoritiesTest` (incl. the service route), `AuthoritiesFlagOffTest`.

## Former clients lose the portal (AF28, flag `firm.data_protection`, default off)

When a client group becomes former (the `handover` move from `leaving`), `FormerClientPortal` (called from
`ClientGroupRules.saved`, same transaction) asks `PortalAccessWriter.clientLeft` to move every portal access of the
client that is not removed to `removed` (the invitation id is dropped), with the partner as actor: each change is a
history line, a `practice.portal.access_changed.v1` (`active: false`) and a new projection for the decision function, so
the contacts lose the portal at once. Off, a handover leaves portal access as it was. `takeback` restores nothing: the
firm invites the contacts again. Test: `DataProtectionTest.kt` (on and off). The export and the checklist are
document-service's and the BFF's.

## Proposals online (AF32, flag `firm.proposals`, default off)

Off, the new routes are 404, sending freezes nothing and the sweep skips the firm; proposals themselves stay behind
`firm.practice` as before. Code: `ProposalLetter`, `ProposalAcceptanceService`, `ProposalFeeChangeService`,
`ProposalSweepService` (+ `ProposalSweepScheduler`), `JdbcProposalFlow`, `PortalProposalController`; migration V7.

- **Letter and hash.** `data.letter` (up to 8000 characters, from the firm's template; blank gets the default Bulgarian
  text) is frozen when `/send` runs with `data.contentHash`, the SHA-256 (hex) of title, letter, `validUntil` and each
  line's service, entity, dates and fee as stored. A `validUntil` before today is refused at send (400 `in_past`). There
  is no PDF: the hashed text is the snapshot (libs/pdf has no letter template yet; the signed letter reaching
  document-service stays `documentId`, later).
- **Portal.** `GET /v1/portal/clients/{id}/proposals`, `GET /v1/portal/proposals/{id}` (the first read of a `sent` one
  moves it to `viewed`, `portal.read`), `POST .../accept` and `.../decline` (`portal.sign`, on the proposal's client
  group). Accept needs `consent: true`, `signerName` (2 to 120), the `contentHash` read (409 `content_changed`), and a
  proposal valid today (409 `proposal_expired`); it writes `proposal_acceptance` (name, tick, time, hash of the address
  made by the BFF, hash of the text) and ends in `ProposalSigningService.apply`, the provider callback's own path, so
  signing, one engagement per line, `ClientActivation` and `practice.proposal.signed.v1` (work-service makes the jobs)
  happen once and a second accept of a signed proposal changes nothing. Decline needs a reason (kept on the proposal,
  `data.declineReason`, never in an event). The simple e-signature only; the qualified one is AF33 phase 2. A prospect
  with no portal account is invited first (portal invitations); a one-time link for a prospect is not built.
- **Expiry and reminders** (`ProposalSweepService`, daily 07:30 Sofia, `taxfiller.practice.proposals.*`): an open
  proposal past `validUntil` becomes `expired` (history `system`; reopens as a draft) and its lead is told
  (`practice.proposal.expired`); an open one is reminded to the client's active portal accounts on day 3, day 7 and then
  weekly, at most `reminder-max` (6) times (`practice.proposal.reminder`, slots in `proposal_reminder`), and never after
  it is signed, declined, withdrawn or expired.
- **Renewal.** An active engagement whose `to` is within `renewal-lead-days` (60) gets one draft `renewal` proposal per
  client group (`proposal_renewal` keeps one per engagement and term): lines from the day after `to` for a year,
  `previousFee` beside `fee`, `renewal-percent` (0) applied, decimal half up; the lead is told
  (`practice.proposal.renewal_ready`). `POST /v1/proposals/{id}/fee-change` (`proposal.write`, `If-Match`, percent -50 to 100) re-prices a draft's lines from `previousFee`. An engagement whose currency differs from the new term's year (the
  euro changeover) is skipped, never converted. Proposal lines take `to`, which `EngagementFactory` copies to
  the engagement, so a signed proposal with terms feeds the next renewal.
- **Fee-change letter** (AF36, `FeeLetterRules`, `FeeLetterService`, table `proposal_fee_letter`, migration V9). The percent change
  (`/fee-change`) drafts, in its own transaction, the client's letter: per line whose fee changed, service, entity, period,
  old fee, new fee and `effectiveFrom` (the line's `from`), each in the currency of the line's year (`wrong_currency` /
  `currency_mismatch` otherwise); one draft per proposal, rewritten by a repeat, removed when nothing changed. A line
  whose `from` is earlier than today (Sofia) plus `taxfiller.practice.proposals.fee-change-notice-days` (14, `[verify]`:
  contract law and the engagement letter decide) is 400 `notice_period` on `lines[i].from` and nothing changes. There
  is no second acceptance: the client accepts the proposal, the letter is its notice. `/send` rebuilds the letter from
  the frozen lines, marks it `sent` (never written again) and asks `notify.requested` (`practice.proposal.fee_letter`,
  refs `proposalId`, `clientId`, `letterId`) for the client's active portal accounts; no amounts or names. Reads:
  `GET /v1/proposals/{id}/fee-letter` (`client.read`, draft or sent; restricted clients are 404 as for the proposal),
  `GET /v1/portal/proposals/{id}/fee-letter` and `GET /v1/portal/clients/{id}/fee-letters` (`portal.read`, sent only).
  Tests: `FeeLetterTest`, `FeeLetterRulesTest`.
- **Billing.** There is no billing schedule: billing-service draws invoice lines from the engagements' fees
  (`HttpEngagementFees`), so a signed proposal reaches billing through its engagements. A scheduled-invoice generator is a
  separate item.
- Tests: `ProposalFlowTest`, `ProposalFlowOffTest`.

## Entities of a portal contact (AF27, AF59)

`GET /v1/portal/clients/{id}/entities` (`portal.read` on the client group): the entities the contact's active accesses name,
all of the group when an access names none, oldest first, with `id`, `clientId`, `name` and `kind` only. The firm's own
`GET /v1/entities` stays 404 to a contact, so the portal (entity switcher, the journey Home of a private person) reads this one.
Code: `PortalEntityController`, `PortalEntityService`, `PortalEntityMapper`; test `PortalAccessTest`.

## Portal branding (AF27, flag `firm.portal_branding`, default off)

One row per firm in `firm_branding` (V8, forced RLS on `firm_id`): `displayName` (≤ 80), `accentColour` (`#rrggbb`, kept
in lower case) with the `onAccentColour` the service picks, and a logo. Code: `BrandingController`, `BrandingService`,
`JdbcBrandingStore`, `model/Branding.kt` (`AccentContrast`, `LogoRules`), `BrandingConfig`.

- `GET /v1/firm-branding` (`firm.read`), `PUT /v1/firm-branding` (`firm.manage`; both values replaced, null clears),
  `PUT|DELETE /v1/firm-branding/logo` (`firm.manage`). Off: 404 (checked in the service, after `PracticeFlagGate`).
- **Contrast.** The accent is the background of the portal header and buttons: the text colour is white or `#111111`,
  whichever contrasts more (WCAG 2.2 relative luminance); a colour on which neither reaches AA 4.5:1 (a narrow band of mid
  tones, e.g. `#777777`) is 400 `validation_failed`, `low_contrast` on `accentColour`.
- **Logo.** JSON `{contentType, data}` (base64). PNG or JPEG only (no SVG: scripts), at most 100 KB decoded, the type read
  from the magic bytes (`type_mismatch`), a PNG at most 2048 px a side from its IHDR (`too_large`); another type is
  `unsupported_type` on `contentType`. Bytes and SHA-256 stay in this service (no object store needed for 100 KB).
- **Tokenless read** `GET /v1/public/branding/{firmId}` (`@NoPermission`, `public-paths` `/v1/public/**`, excluded from
  `PracticeFlagGate`): binds the firm of the path, checks `firm.practice` and `firm.portal_branding` for it, and answers 404
  alike for an unknown firm, a firm that set nothing and a firm with a flag off. `Cache-Control: public, max-age=300`.
  The BFF uses it for the portal header and the invitation landing. A firm's public face only: no client data.
- No events; who changed it last is on the row (`updated_by`), the decision record has the rest.
- Tests: `BrandingTest` (contrast for every grey, AA pick, refusals, logo checks, permission, tokenless read and RLS),
  `BrandingFlagOffTest`.

## Record kinds (AF52)

`GET /v1/record-kinds` (`RecordKindController`, `RecordKindCatalogue`, `firm.read`, any member of the active firm; behind
the `firm.practice` gate like every `/v1` route) serves every kind of `RecordKinds.ALL` with `kind.lifecycle()`: its
statuses (initial first, `terminal` where no move leaves) and its moves, from the machine `/transitions` enforces plus
the kind's `otherMoves`, the machines the service's own logic moves records with: a prospect becoming a client
(`ClientGroupKind.activation`, `ClientActivation`), a portal access joined or removed with its contact or client group
(`PortalAccessKind.automatic`, `PortalAccessWriter`) and a proposal's send, signature outcomes and expiry
(`ProposalKind.commands`, the signing, send and sweep services). Moves only the system makes are `automatic` with what
makes them; the machine refuses them to members. A status change outside these machines is a bug: `RecordKindsTest`
tries every pair of statuses through the machines against the served moves and checks every status is reached from the
initial one.
