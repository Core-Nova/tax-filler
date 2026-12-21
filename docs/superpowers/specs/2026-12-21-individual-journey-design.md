# Individual client journey: contract additions (AF55)

Date: 2026-12-21. Status: design, nothing built. Build items AF56 to AF63 add each part to its contract file together
with its code. The served-contract tests (Kotlin `ServedContractTest`, `apps/bff/test/firmContract.test.ts`) would fail on
routes that are not served yet, so nothing below is in `contracts/` today.

The journey and the owner-approved picture: [demo design](2026-12-19-individual-client-demo-design.md) and
`docs/demo/firm-workspace-v2.html` (view Individual). Rules that hold throughout:

- Money is a decimal string (`"1234.50"`), with `currency` from `pack.yaml` of the year.
- Questions, document rules, deadlines and payment details come from the tax-engine rule pack of the year.
- Services authorize on the token `sub` and audit on `act`. Each service checks for itself.
- Events and notices carry ids, states and keys only. No names, amounts, answers or file names.
- Every new behaviour is behind a flag, off by default (list at the end).
- Legal and tax facts marked `[verify]` stay so until checked against a primary source.

## Decisions taken here

| Question                                    | Picked                                                                                                    | Why                                                                                                                                                                |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Where the answers live                      | A filing-service case owned by her own account, shared with the firm by a firm grant (AX04)               | The interview, answer checks, computation, prepare and approve steps already exist there. A copy in practice-service would duplicate the interview.                |
| How the firm reads them                     | Token exchange under the firm grant (`grantee_kind firm`), as for any delegated case                      | Existing path for one person's tax data. Workspace taxpayers (custodian) are for people without an account.                                                        |
| When the grant is made                      | When she starts the questionnaire, on one screen that says what the firm will see                         | A grant is always created by the taxpayer. The firm must see progress before the fee is signed (AF62).                                                             |
| Who records her approval                    | filing-service (`awaiting_client_approval` to `approved`, in person); work-service follows by event       | The legal approval is the case's. Approval in person is already enforced there. work-service keeps its job and approval record in step.                            |
| Where the document list is kept             | One work-service document request per return, synced by work-service from filing's required list          | Requests, uploads, reminders and "Do this first" already run on work-service requests. The client must not be able to drop lines, so the sync is server to server. |
| How self sign-up gets her name to the firm  | identity-service keeps the sign-up; practice-service pulls name and e-mail over HTTP with a service token | Events carry no personal data.                                                                                                                                     |
| Who holds the optional news consent         | practice-service, per firm and contact                                                                    | The firm sends its own news. identity-service has no news purpose and its SKILL forbids adding one unchecked.                                                      |
| Where the NRA receipt number lives          | work-service job (`nraNumber`, `filedAt`, existing)                                                       | filing-service `filed` is in person only. The firm files under the power of attorney.                                                                              |
| Where payment details for the NRA come from | A new `payment.yaml` in the rule pack, served by tax-engine                                               | Bank accounts and payment codes change by year and are tax data `[verify]`.                                                                                        |
| How "Ask about this" links a chat message   | A new optional `about` field on a conversation message (`RecordRef`)                                      | One chat thread per client stays. The firm sees which line the question is about.                                                                                  |

## Rule pack additions (tax-engine, AF58 and AF60)

### documents.yaml: four new optional fields per document type

```yaml
- docType: sb_45_1
  # existing: title, help, when, required, count, scanned, repeatable, labelField, satisfiedBy
  why: { bg: '…', en: 'Shows your salary and the tax your employer withheld.' }
  where: { bg: '…', en: 'Ask your employer. It is issued after the year ends.' }
  availableFrom: { monthsAfterPeriod: 1, day: 31 } # [verify] ЗДДФЛ чл. 45
  portalKind: certificate # groups lines on the portal: id, certificate, contract, statement, relief, other
```

- `why` and `where` are `LocalText`. Absent: the portal shows `help` alone.
- `availableFrom` uses the deadline date shape of `deadlines.yaml`, counted from the end of the tax year.
  Absent: available at once. Non-working days do not move it.
- `portalKind` is a display group only. Absent: `other`.
- The pack linter refuses `why` or `where` that hold placeholders or amounts, as for notice texts.
- `CHANGELOG.md` gets a minor version. `schemaVersion` of the documents contract stays 1 (additive).

`POST /v1/{country}/{year}/documents/required` answers each document with the new fields resolved:

```json
{
  "documents": [
    {
      "docType": "sb_45_1",
      "required": true,
      "count": 1,
      "title": { "bg": "…", "en": "Employer certificate" },
      "help": { "bg": "…", "en": "…" },
      "because": ["S1", "E1"],
      "why": { "bg": "…", "en": "…" },
      "where": { "bg": "…", "en": "…" },
      "availableFrom": "2027-01-31",
      "portalKind": "certificate"
    }
  ]
}
```

### payment.yaml: new file per year (AF60)

```yaml
annualReturn:
  payee: { bg: 'НАП', en: 'National Revenue Agency' }
  iban: 'BG00XXXX00000000000000' # placeholder; real value [verify] per territorial directorate
  paymentCode: '110000' # вид плащане [verify]
  due: { deadline: annual_personal_return } # the date from deadlines.yaml
  discount: { rule: early_filing_discount } # optional, from parameters.yaml [verify]
  refund:
    {
      text:
        { bg: '…', en: 'The NRA pays a refund to the account you gave, within 30 days [verify].' },
    }
```

New route `GET /v1/{country}/{year}/payment` (`@NoPermission`, rule-pack data, bearer token) answers
`{taxYear, currency, packVersion, annualReturn: {payee, iban, paymentCode, due, discount, refundText}}` with `due` as a date.

## identity-service: self sign-up from a firm's page (AF56)

`POST /v1/users` (existing `registerUser`) takes two optional fields:

```json
{
  "email": "person@example.test",
  "password": "…",
  "acceptTerms": true,
  "channel": "web",
  "origin": { "kind": "firm_page", "firmId": "uuid", "pageVersion": 3 },
  "displayName": "Placeholder Person"
}
```

- Same answer in every case: 202 `{status: verification_sent}`.
- Unknown address: the account is made as today. Table `signup_origin(id, user_id, firm_id, page_version,
display_name_enc, display_name_kid, created_at, joined_at)` keeps the origin until verification.
- Known unverified address: the link is sent again and the origin is updated.
- Known verified address: no account change. The mail `firm_join_existing` says "sign in to join" and links to
  `/firms/{slug}/join`.
- Terms and privacy: two `consent_record` rows at sign-up (`purpose terms|privacy`, versions from
  `docs/legal/versions.yaml`, `channel`), as V06 and V15.
- `POST /v1/users/verify` (existing): with an open origin, it also writes `identity.firm.self_signup_verified.v1`
  through the outbox in the same transaction.

New routes:

| Route                                      | Caller                          | Body / answer                                      | Checks                                                                      |
| ------------------------------------------ | ------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------- |
| `POST /v1/firm-self-joins`                 | BFF with her token (signed in)  | `{firmId, pageVersion}` → 202 `{status: pending}`  | `firm.join`; verified e-mail; 409 `already_member` for a member of the firm |
| `GET /v1/internal/self-signups/{signupId}` | practice-service, service token | → `{signupId, userId, firmId, email, displayName}` | scope `signups:read`; once joined, 410 `gone`                               |

- `firm-self-joins` writes a `signup_origin` row for the signed-in account and the same event at once.
- Consumes `practice.portal.access_changed.v1` with `origin: self_signup` and `status: active`. It writes
  `portal_contact(firm_id, portal_access_id, account_id, active)` and sets `signup_origin.joined_at`.
  The next token refresh carries `ws` and `ws_roles: [contact]`, as after an invitation.
- No e-mailed code without a password is built (owner, 2026-12-21).

## practice-service: public page, self-joined prospects, POA signing (AF56, AF59, AF62)

### Tables

```sql
firm_public_page(firm_id pk, enabled bool, slug text unique, intro jsonb, how_it_works jsonb,
                 service_ids uuid[], lead_owner_id uuid null, notify_member_ids uuid[], poa_with_proposal bool,
                 version int, updated_at, updated_by)
self_signup(id pk, firm_id, signup_id unique, account_id, client_id, lead_id, contact_id, portal_access_id,
            status pending|joined|refused, created_at)          -- idempotency of the consumer
contact_consent(firm_id, contact_id, purpose 'firm_news', decision given|withdrawn, text_version, decided_at)
```

- `intro` and `how_it_works` are firm texts per language (≤ 2000 characters each).
- `service_ids` point at the existing `service` catalogue. Only `live` services are shown, with `defaultFee`.
- `lead_owner_id` null: the lead goes to no one and every member with `firm.manage` gets the notice.
- `REFERRAL_SOURCES` gains `self_signup`. `LeadData` gains `origin: {kind: public_page, pageVersion}`.
- `PortalAccessData` gains `origin: invitation|self_signup` (absent = invitation).

### Routes

| Route                                       | Permission                      | Body / answer                                                                                                                                                                       |
| ------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/public-page`                       | `firm.read`                     | → `FirmPublicPage {enabled, slug, intro, howItWorks, serviceIds, leadOwnerId, notifyMemberIds, poaWithProposal, version}`                                                           |
| `PUT /v1/public-page`                       | `firm.manage`, `If-Match`       | same shape; 409 `slug_taken`; 400 `service_not_live`                                                                                                                                |
| `GET /v1/public/firms/{slug}`               | none (tokenless, like branding) | → `{firmId, name, logoUrl, accent, intro, howItWorks, services[{key, name, description, recurrence, feeFrom{amount, currency}}], signUpOpen, pageVersion}`; 404 when off or unknown |
| `POST /v1/clients/{id}/individual-proposal` | `proposal.write`                | `{year}` → 201 `Proposal` draft: one line per page service for a person, `fee = defaultFee`, default letter; plus a POA draft when `poaWithProposal`                                |
| `GET /v1/portal/poas?client=`               | `portal.read`                   | → `{items[{id, scope, holderKind, status, documentId, contentHash}]}`                                                                                                               |
| `POST /v1/portal/poas/{id}/sign`            | `portal.sign`                   | `{consent: true, signerName, contentHash}` → `Poa`, status `signed`; 409 `content_changed`; same record shape as `proposal_acceptance`                                              |

- The legal form of an NRA power of attorney signed in the portal is `[verify]` (notarised or КЕП). Until checked,
  the portal shows the text and records the acceptance; the firm registers it with the NRA as today.
- Sending a proposal or a POA draft to a portal contact (`POST /v1/proposals/{id}/send`, POA action `send`) sends
  `notify.requested` key `practice.proposal.to_sign` to the contacts with `sign`.

### Consumer: `identity.firm.self_signup_verified.v1` (durable `practice-identity-self-signup`)

1. Skip when `self_signup.signup_id` exists (idempotent) or the firm's page is off (`status refused`).
2. Call identity `GET /v1/internal/self-signups/{signupId}` (service call `practice-identity-self-signup`).
3. In one transaction: `contact` (name, e-mail), `client_group` (`prospect`, `kind person`), `entity`
   (`entityKind person`), `lead` (`new`, `referralSource self_signup`, `ownerId` from the page, `clientId`),
   `client_portal_access` (`active`, `accountId = userId`, rights `sign pay upload approve`, `origin self_signup`).
4. Outbox: `practice.portal.access_changed.v1` (existing, plus `origin`) and `practice.client.self_signed_up.v1`.
5. `notify.requested` key `practice.lead.self_signup` to `lead_owner_id`, else to the `notify_member_ids`.

### Events

`practice.client.self_signed_up.v1` on stream `PRACTICE`:
`{schemaVersion, eventId, occurredAt, firmId, actorId: "system", clientId, leadId, portalAccessId, source: "public_page"}`.

`practice.poa.signed.v1` (existing) is also published by the portal signing route.

## filing-service: questionnaire for a firm's client (AF57, AF60)

- `case` gains `firm_id` and `firm_client_id` (null for self-filing). `case.created` carries them when set.
- `answer` gains `value_enc` and `value_kid`. For a case with `firm_id`, values are sealed with the taxpayer data key
  (V26, `dek:1`) and `value` stays null. Answers never reach logs, events or notices.
- New route `POST /v1/cases/firm-client` (her own token, `case.create` in person):
  `{taxYear, country, firmId, clientId}` → 201 `Case`. 409 `case_exists` answers with the existing case id.
  The BFF makes the firm grant first; the route checks that a live firm grant for the year exists (409 `grant_required`).
- Interview, answers and review use the existing routes (`interview/next`, `PUT answers/{key}`, `If-Match`).
- Lock: on a case with `firm_id`, an answer write by the owner from `awaiting_client_approval` on is refused with
  409 `answers_locked {reason: sent_for_approval|approved|filed}`. The firm's sendback reopens it, as journey 13.
- New route `GET /v1/cases/{id}/progress` (`case.read`, owner or delegate):
  `{blocks[{key, state: done|current|todo}], answered, total, submittedAt, locked, lockReason}`.
- New route `POST /v1/cases/{id}/submit` (owner in person): marks the questionnaire sent to the firm
  (`submittedAt`); 409 `case_not_complete` while a required answer is missing. Answers still change until the lock.
- New route `GET /v1/cases/{id}/summary` (`case.read`): the plain summary of the latest computation.

```json
{
  "caseId": "uuid",
  "taxYear": 2026,
  "currency": "EUR",
  "packVersion": "2026.0.24",
  "computedAt": "2027-02-10T09:00:00Z",
  "incomes": [{ "kind": "employment", "label": { "bg": "…", "en": "Salary" }, "amount": "0.00" }],
  "withheld": "0.00",
  "reliefs": [{ "key": "children", "label": { "bg": "…", "en": "Children" }, "amount": "0.00" }],
  "result": { "kind": "to_pay|refund|nothing", "amount": "0.00" },
  "verify": ["…"]
}
```

- New route `POST /v1/cases/{id}/paid-note` (owner in person): `{paidOn}` → 204. Her own note; nothing checks the NRA.
- Service call `work-filing-required-documents`: work-service calls the existing
  `GET /v1/cases/{id}/documents/required` with a service token (scope `documents:required`) for cases with `firm_id`.
- New consumer of `work.job.status_changed.v1` with `caseId` and status `filed`: sends `notify.requested` key
  `case.tax_to_pay`, `case.refund_due` or nothing, from the sign of `result` (no amount in the event or notice).
- `case.status_changed` and `case.awaiting_approval` / `case.approved` (existing) carry `firmId` when set.

## work-service: the return's document request and job (AF58, AF59, AF60)

### Data

`RequestData` gains `caseId` (the return's case) and `kind: return|general` (absent = general).
`RequestItem` gains:

| Field           | Shape                                                                                   | Notes                                                                        |
| --------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `docType`       | rule-pack doc type                                                                      | null for lines the firm adds by hand                                         |
| `copy`          | integer ≥ 1                                                                             | the n-th document of a `count` (employer 1, employer 2)                      |
| `source`        | `rules` or `firm`                                                                       | the sync touches `rules` lines only                                          |
| `why`, `where`  | `LocalText`                                                                             | copied from the pack at sync                                                 |
| `availableFrom` | date                                                                                    | from the pack, or the client's date for "not available yet"                  |
| `state`         | `needed`, `not_available_yet`, `dont_have`, `sent`, `accepted`, `rejected`, `withdrawn` | replaces the meaning of `received`; `received` stays as `sent` or `accepted` |
| `stateNote`     | ≤ 500 characters                                                                        | her note for `dont_have`; sealed like other client text                      |
| `rejectReason`  | `{code: unreadable\|wrong_document\|wrong_year\|incomplete\|other, note ≤ 500}`         | shown to her, never in a notice                                              |

Line state moves:

| From                             | To                  | Who and how                                                                                           |
| -------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------- |
| `needed`                         | `sent`              | an upload (`document.received`, existing consumer)                                                    |
| `needed`                         | `dont_have`         | client, `POST /v1/portal/requests/{id}/items/{itemId}/dont-have {note}`                               |
| `needed`                         | `not_available_yet` | client, `POST …/later {until}`; or the sync when `availableFrom` is in the future                     |
| `not_available_yet`              | `needed`            | the reminder sweep on `availableFrom`; sends `work.request.item_available`                            |
| `dont_have`, `not_available_yet` | `needed`            | client, `POST …/reopen`; or the firm, `POST /v1/requests/{id}/items/{itemId}/reopen`                  |
| `sent`                           | `accepted`          | firm, `POST /v1/requests/{id}/items/{itemId}/accept`                                                  |
| `sent`, `accepted`               | `rejected`          | firm, `POST /v1/requests/{id}/items/{itemId}/reject {code, note}`; sends `work.request.item_rejected` |
| `rejected`                       | `sent`              | a new upload; the rejected file stays in Documents                                                    |
| any `rules` line                 | `withdrawn`         | the sync, when the pack no longer needs it; a file already sent stays                                 |

- Client routes need `portal.upload` on the client. Firm routes need `job.write`. All take `If-Match`.
- `until` is at most 12 months ahead; 400 `until_too_far`.
- Request status: `complete` when every required line is `accepted`, `sent`, `dont_have` or `withdrawn`.
- Reminders skip lines in `not_available_yet` (until the date), `dont_have`, `sent`, `accepted` and `withdrawn`.
  A request with only such lines gets no reminder.

### Sync (`ReturnRequestSync`)

- Triggers: `case.answered` for a case linked to a client (debounced 60 s per case), `case.created` with `firmId`,
  and the creation of the personal-return job.
- Reads filing `GET /v1/cases/{id}/documents/required`. Keys lines by `(docType, copy)`.
- New required pair: add a `needed` line (or `not_available_yet` when `availableFrom` is later than today).
- Pair no longer required: `withdrawn` when nothing was sent; when a file was sent, `withdrawn` and the file stays.
- Pair required again: back to `needed`, or to `sent` when its file is still there.
- No change while the case is locked. Each change writes `work.request.item_changed.v1`.
- One return request per `(firm_id, client_id, caseId)` (unique index on `data->>'caseId'`).

### Jobs

- `JobData` gains `caseId` and `holds: [aml]`.
- `JobFactory`, on `practice.proposal.signed.v1`: for `serviceKey personal_return` it sets `due` from
  `TaxEngineDeadlineSource` (rule `annual_personal_return`, period = the year) and `caseId` from its own
  `client_case` table.
- `client_case(firm_id, client_id, tax_year, case_id)` is filled from `case.created` with `firmId`.
- AML: when the client is still a prospect at signing (gate `firm.aml_required`), the job is made with
  `holds: [aml]`. It cannot `start` (409 `job_on_hold`). New consumer of `practice.client.status_changed.v1`
  (`to: client`) clears the hold.
- New consumers of `case.awaiting_approval` and `case.approved` for a case with a job:
  - `case.awaiting_approval`: opens an `approval` (existing kind, `documentIds` empty, `caseId` set), moves the job to
    `client_approval`, sends `work.approval.requested` (existing key).
  - `case.approved`: answers that approval `approve` (actor = the case owner from the event) and moves the job to
    `ready_to_file`.
- Her question on the summary uses the existing `POST /v1/approvals/{id}/answer {answer: question, question}`.
- After `file {nraNumber, filedAt}` (existing), `work.job.status_changed.v1` carries `caseId`; the notice
  `work.return.filed` goes to the contacts with `approve`.

### Portal route for the return (new)

`GET /v1/portal/returns?client=` (`portal.read`) →
`{items[{jobId, caseId, year, status, due, nraNumber, filedAt, approvalId, holds}]}`.

### Events (stream `WORK`)

`work.request.item_changed.v1`:
`{schemaVersion, eventId, occurredAt, firmId, actorId, requestId, clientId, itemId, from, to, reason: upload|client|firm|sync|sweep}`.

Optional `caseId` is added to `work.request.sent.v1`, `work.approval.requested.v1`, `work.approval.answered.v1` and
`work.job.status_changed.v1`.

## conversation-service: "Ask about this" (AF58)

- `MessageData` gains optional `about: RecordRef`, e.g. `work:request_item:<itemId>`.
- `POST /v1/messages` accepts it from a portal contact (`portal.message`). The service checks only the format.
- The firm inbox shows a chip; the BFF resolves the line title. The message body is the question, as today.

## notification-service: catalogue keys and the portal Notifications page (AF61)

### New catalogue keys

Texts carry no names, amounts or quoted content (`CatalogueLinter`). SMS and Viber send only `texts.yaml` `notice`.

| Key                           | Audience | in_app | push | email | sms | viber | Sent by          | When                                                                                            |
| ----------------------------- | -------- | ------ | ---- | ----- | --- | ----- | ---------------- | ----------------------------------------------------------------------------------------------- |
| `practice.lead.self_signup`   | member   | yes    | yes  | no    | no  | no    | practice-service | a self sign-up became a prospect (`updates: clients`)                                           |
| `practice.proposal.to_sign`   | contact  | yes    | yes  | yes   | no  | no    | practice-service | a fee agreement or POA was sent to her                                                          |
| `work.request.item_rejected`  | contact  | yes    | yes  | yes   | no  | no    | work-service     | the firm rejected a file                                                                        |
| `work.request.missing`        | contact  | yes    | no   | yes   | no  | no    | work-service     | weekly while required lines are `needed` (replaces `work.request.reminder` for return requests) |
| `work.request.item_available` | contact  | yes    | yes  | yes   | no  | no    | work-service     | a `not_available_yet` line reached its date                                                     |
| `work.return.filed`           | contact  | yes    | yes  | yes   | no  | yes   | work-service     | the job moved to `filed`                                                                        |
| `case.tax_to_pay`             | account  | yes    | yes  | yes   | no  | yes   | filing-service   | filed with tax to pay                                                                           |
| `case.refund_due`             | account  | yes    | yes  | yes   | no  | no    | filing-service   | filed with a refund due                                                                         |
| `billing.invoice.issued`      | contact  | yes    | no   | yes   | no  | no    | billing-service  | a firm invoice was issued to the client                                                         |

- "Return ready to approve" is the existing `work.approval.requested`.
- Defaults follow the demo (`v2-individual.js`, `NEV`). The person changes them on the settings page.

### Portal Notifications page

- New route `GET /v1/notifications/sent?limit=&before=` (her own account):
  `{items[{eventId, eventKey, at, readAt, link, channels[{channel, status, at}]}]}`, grouped from
  `notification_delivery`. Delivery rows still hold no text and no address.
- New route `GET /v1/notifications/catalogue?audience=contact|account&locale=bg|en` (any signed-in account):
  `{keys[{key, label, title, body, smsText, channels{…defaults}}]}`. The page shows the text per channel from it.
- Read state: existing `POST /v1/notifications/inbox/{id}/read`.
- Settings and quiet hours: existing `GET|PUT /v1/notifications/preferences` (AF20).

## billing-service (AF61)

- On `issue`, behind `billing.invoice_notice`, send `notify.requested` key `billing.invoice.issued` to the client's
  contacts with `pay`. Online payment is AF40 as built.

## BFF (apps/bff): routes

Public routes are anonymous, CSRF-exempt (`ANONYMOUS_POSTS`, and `NO_CSRF` in `test/csrfRoutes.test.ts`) and rate
limited with `RateLimiter.hit`. Public routes go in `contracts/openapi/bff.yaml`; portal routes in `bff-firm.yaml`.

| Route                                                                                               | Calls                                                                            | Rate limit / checks                                                                                                              |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/firms/{slug}`                                                                          | practice public page + branding                                                  | 60/min per IP; 404 when the flag or the page is off                                                                              |
| `POST /api/v1/firms/{slug}/sign-up`                                                                 | identity `POST /v1/users` with `origin`, `displayName`                           | 5 per 10 min per IP, 3 per day per e-mail hash; always 202 `{status: verification_sent}`                                         |
| `POST /api/v1/firms/{slug}/join`                                                                    | identity `POST /v1/firm-self-joins` (her token)                                  | signed in; 202                                                                                                                   |
| `GET /api/portal/v1/journey?client=`                                                                | filing progress, work requests and returns, practice proposals and POAs, billing | → `{steps[{key: questionnaire\|documents\|signatures\|return\|payment, state: todo\|current\|done\|waiting}], first, firmDoing}` |
| `POST /api/portal/v1/return/start`                                                                  | identity grant (firm, the year), then filing `POST /v1/cases/firm-client`        | `{year}`; she confirms the sharing sentence                                                                                      |
| `GET /api/portal/v1/return/interview` · `PUT …/answers/{key}`                                       | filing interview (her token)                                                     | as the questions contract; 409 `answers_locked`                                                                                  |
| `POST /api/portal/v1/return/submit`                                                                 | filing submit                                                                    |                                                                                                                                  |
| `POST /api/portal/v1/requests/{id}/items/{itemId}/dont-have`, `…/later`, `…/reopen`                 | work portal routes                                                               | `portal.upload`                                                                                                                  |
| `GET /api/portal/v1/poas` · `POST /api/portal/v1/poas/{id}/sign`                                    | practice portal POA routes (replaces the 501 `NOT_OFFERED`)                      | `portal.sign`                                                                                                                    |
| `GET /api/portal/v1/return?year=`                                                                   | filing summary, work returns, tax-engine payment                                 | → summary + `{nraNumber, filedAt, pay: {iban, paymentCode, due, amount}, refund}`                                                |
| `POST /api/portal/v1/return/approve`                                                                | filing transition to `approved` (her token, in person)                           | `If-Match`                                                                                                                       |
| `POST /api/portal/v1/return/question`                                                               | work approval answer `question`                                                  | `portal.approve`                                                                                                                 |
| `POST /api/portal/v1/return/paid`                                                                   | filing paid-note                                                                 |                                                                                                                                  |
| `GET /api/portal/v1/notifications` · `POST …/{id}/read` · `GET …/catalogue` · `GET\|PUT …/settings` | notification-service                                                             |                                                                                                                                  |
| `GET /api/firm/v1/clients/{id}/questionnaire`                                                       | filing progress and answers under the firm grant (token exchange)                | `client.read`; answers only with a live grant                                                                                    |
| `GET\|PUT /api/firm/v1/settings/public-page`                                                        | practice public page                                                             | `firm.manage` for PUT                                                                                                            |
| `POST /api/firm/v1/clients/{id}/individual-proposal`                                                | practice                                                                         | `proposal.write`                                                                                                                 |
| `POST /api/firm/v1/requests/{id}/items/{itemId}/accept`, `…/reject`, `…/reopen`                     | work firm routes                                                                 | `job.write`                                                                                                                      |

- `portalHomeRank.ts`: `TodoKind` gains `questionnaire` and `document_later`; `request_item` covers `needed` and
  `rejected` lines; `approve` is fed from `GET /v1/portal/returns`. Order: `overdue_payment, approve, poa,
request_item, sign, questionnaire, invitation, pay, meeting`.
- Firm live updates (`models/firmEvents.ts`): `practice.client.self_signed_up.v1` → `lead.changed`,
  `work.request.item_changed.v1` → `request.changed`, `case.answered` with `firmId` → `client.changed`
  (the BFF reads stream `FILING` for these only).

## Client app (apps/client): screens

| Screen                                    | Route file                                                                                | Item |
| ----------------------------------------- | ----------------------------------------------------------------------------------------- | ---- |
| Firm public page and sign-up              | `app/firms/[slug]/index.tsx`, `app/firms/[slug]/sign-up.tsx`, `app/firms/[slug]/join.tsx` | AF56 |
| Questionnaire, section by section, review | `app/portal/return/questionnaire.tsx`, `app/portal/return/review.tsx`                     | AF57 |
| Document list with line states            | `app/portal/documents.tsx` (existing, extended)                                           | AF58 |
| Home with stepper for one person          | `app/portal/index.tsx` (existing; no entity switcher with one entity)                     | AF59 |
| Power of attorney to sign                 | `app/portal/poas/[id].tsx`                                                                | AF59 |
| Return summary, approval, payment         | `app/portal/return/index.tsx`                                                             | AF60 |
| Notifications and settings                | `app/portal/notifications.tsx`, `app/portal/notification-settings.tsx`                    | AF61 |
| Firm: public page settings                | settings tab `portal` (existing tab, new section)                                         | AF62 |
| Firm: questionnaire on the client page    | `features/firm/components/ClientQuestionnaire.tsx` in `clients/[id].tsx`                  | AF62 |

## Feature flags (all off, `removeBy: '2027-12-31'`)

| Flag                      | Read by                                 | Gates                                                     |
| ------------------------- | --------------------------------------- | --------------------------------------------------------- |
| `portal.public_page`      | practice-service, BFF, client           | public page settings and the public read (AF56)           |
| `portal.self_signup`      | identity-service, practice-service, BFF | `origin` on sign-up, self-joins, the consumer (AF56)      |
| `portal.questionnaire`    | filing-service, BFF, client             | firm-client cases, progress, submit, lock (AF57)          |
| `portal.return_documents` | work-service, BFF, client               | return requests, sync, new line states (AF58)             |
| `portal.journey`          | BFF, client                             | stepper home, POA signing in the portal, job holds (AF59) |
| `portal.return_summary`   | filing-service, tax-engine, BFF, client | summary, payment details, paid note (AF60)                |
| `portal.notices_page`     | notification-service, BFF, client       | sent list and catalogue routes, the new keys (AF61)       |
| `billing.invoice_notice`  | billing-service                         | the `billing.invoice.issued` notice (AF61)                |

Each flag goes in `flags/registry.yaml` with its slice. `portal.questionnaire` needs `privacy.taxpayer_keys` on;
filing-service refuses to start a firm-client case without it (503 `keys_unavailable`).
