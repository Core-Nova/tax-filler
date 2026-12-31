# Data export ("Download my data", M14)

The right of access and portability (GDPR art. 15 and 20) as a screen button: the account owner downloads
everything the platform stores about them as one JSON file. This page is the contract of that flow: who asks
whom, what each part holds, what never goes in, and how it fails.

It is not an event flow. The export is a **synchronous fan-out by the BFF**, chosen because it is the simplest
design that is robust: no new queue, table or job; the person waits a few seconds and either gets a complete
file or a clear failure. (The deletion half of M14 is event-driven, because it must survive a service being
down; an export that cannot be built right now can simply be asked for again.)

## Flow

```
client  --GET /api/v1/account/export-->  BFF
                                          |  (same user token, all at once, 15 s each)
        identity-service      GET /v1/users/me/export
        filing-service        GET /v1/users/me/export
        document-service      GET /v1/users/me/export
        submission-service    GET /v1/users/me/export
        notification-service  GET /v1/users/me/export
        admin-service         GET /v1/users/me/export   (part `support`)
        billing-service       GET /v1/users/me/export   (part `billing`)
                                          |  every part 200 and a JSON object?
                                          +--yes--> one JSON file, attachment taxfiller-export-<date>.json
                                          +--no---> 502 export_incomplete {parts:[...]}, no file
```

1. The client calls `GET /api/v1/account/export` (session cookie or bearer). The BFF refuses without a session
   (401), and after **3 exports per user and hour** answers 429 `export_rate_limited` with `Retry-After`
   (fixed window, the BFF's rate limiter, keyed by the user id; a failed export uses up one try).
2. The BFF calls every service's `GET /v1/users/me/export` with the **user's own access token**, not a service
   token: each service authorizes on the token `sub` and returns only that person's rows. No service can be
   asked for another person's data through this endpoint, and the BFF holds no copy.
3. **Owner only.** A delegated token (an accountant acting for a client, `act` claim) is refused by every
   service with 403 `owner_in_person_required`; the BFF then answers 403 with the same code and no file. A
   person's data is exported by the person.
4. **All or nothing.** A part that is unreachable, times out, answers non-200 or answers something that is not
   a JSON object makes the whole export fail: 502 `export_incomplete` with `parts` naming the services (from
   `identity`, `filing`, `documents`, `submission`, `notifications`, `support`, `billing`). Never a partial file that looks complete.
5. The BFF joins the bodies unchanged into one document and sends it with
   `Content-Disposition: attachment; filename="taxfiller-export-YYYY-MM-DD.json"` and `Cache-Control: no-store`.

## The file

```json
{
  "exportVersion": 1,
  "generatedAt": "2026-11-24T10:00:00.000Z",
  "userId": "<token sub>",
  "identity": { "account": {}, "consents": [], "sessions": [], "mfa": { "enrolled": false } },
  "filing": { "cases": [] },
  "documents": { "documents": [] },
  "submission": { "preparations": [] },
  "notifications": { "messages": [] },
  "support": { "requests": [] },
  "billing": { "planPurchases": [] }
}
```

Additive within `exportVersion` 1: new fields may appear; a removed or renamed field raises the version.

| Section | Service | Holds | Never holds |
| --- | --- | --- | --- |
| `identity` | identity-service | account (id, email, verified, status, roles, created, last sign-in), consent history (purpose as `kind`, version, decision, channel, time; D15), signed-in devices (label and times only), `mfa.enrolled` yes or no, `phone` (AF21); V49: `linkedAccounts` (Google: its id for the person, time of linking), `accountantProfile` or null, `accessGiven` (grants to accountants and firms, also ended), `acceptances` (accountant terms and addendum, V46) | password hash, second-factor secret, recovery codes, tokens, session ids, addresses; grants the person holds (they are the clients' data); which member of staff decided on the profile |
| `filing` | filing-service | every case: year, currency, status, outcome, **answers**, **details opened for the owner** (names, personal number, IBAN, address, phone, email, computation inputs), confirmed document values by document, the last stored computation; V49: `kind`, `originalCaseId` and `originalVersion` (corrections), `statusNote`, `submittedAt`, `filedAt`, `paidOn`, `history` (every change with the value before and after) and `documentRequests` (what an accountant asked for, with the note the person sees) | other people's cases; ciphertext or key ids; who made a change beyond the role (`owner`, `delegate`, `staff`, `system`): only `documentRequests[].requestedBy` is an id, the one the app already shows |
| `documents` | document-service | one entry per document: ids, case, year, status, type, pages, size, content type, times, and a **pre-signed GET link** to the original (valid 15 minutes, `downloadExpiresInSeconds`); V49: `recognisedText`, `pages` (a signed link per page image the scan kept; none for a PDF with a text layer, whose pages are in the original), `extractedValues` (every extraction kept), `leftOut` and, for the whole part, `complete` | the file bytes inline; files a firm keeps (`firm_file`), also the ones the person uploaded there |
| `submission` | submission-service | every preparation: ids, year, currency, version, rule pack, status, time, channels, and `pdfLink` | the stored snapshot (the PDF holds the figures) |
| `support` | admin-service | V49: `requests`, every support request with the person's message, category, status, times and the answers sent to them | who answered or closed a request (staff ids); there are no internal staff notes in the table |
| `billing` | billing-service | V49: `planPurchases`, every paid plan purchase (`PlanPurchase` of billing.yaml): plan, price, times, `earlyStart`, `payment`, `withdrawal` or `ending` with the refund and where paying it back stands | which member of staff settled a refund; the payment provider's references |
| `notifications` | notification-service | the message log of the person: template, language, status, reason, times | the address, the body, provider ids, failure text, anyone else's rows |

### The parts added by V49

All of it is additive within `exportVersion` 1, and every route is `GET /v1/users/me/export` with the person's own token,
`account.export` in person, `no-store`, a JSON object with 200 also when there is nothing, counts only in the log.

| Part | State | Shape |
| --- | --- | --- |
| history, corrections, document requests | served by filing-service in `filing.cases[]` | passes through the BFF unchanged |
| Google link, accountant profile, access given | served by identity-service in `identity` | passes through the BFF unchanged. filing-service holds no grants |
| help-request thread | served by admin-service and in the file | part `support`, base URL the BFF's admin-service URL, body `{ "requests": [] }`. The route answers whatever `support.help_center` says |
| recognised text, page images, unconfirmed values | served by document-service in `documents`, passes through the BFF unchanged | in each `documents.documents[]`: `recognisedText` (as `DocumentText` of document.yaml, or null), `pages` (`[{ "page": 0, "imageUrl": "...", "downloadExpiresInSeconds": 900 }]`, pre-signed as `downloadUrl`) and `extractedValues` (`[{ "version": 1, "current": true, "docType": "...", "fields": [{ "key", "value", "confidence", "page" }] }]`, kept earlier extractions too; confirmed or not, the confirmed ones stay in `filing`) |
| paid plans, withdrawals, refunds | served by billing-service and in the file | part `billing`, base URL the BFF's billing-service URL, body `{ "planPurchases": [] }`, each a `PlanPurchase` of billing.yaml (with `withdrawal` or `ending` and its refund, `earlyStart`, `payment`), all of them and not only the newest 100, whatever `billing.withdrawal` says; never staff ids, nor another holder's rows |

A further part is one entry of `EXPORT_PARTS` (`apps/bff/src/models/account.ts`) with its base URL in `server.ts` and bff.yaml,
released only with or after the service that serves it, because a part that does not answer 200 fails the whole export (rule 4).

Links in the file:

- `submission.preparations[].pdfLink` is a path on the BFF (`/api/v1/cases/<case>/preparations/<id>/form.pdf`)
  and works while the person is signed in. submission-service's own `pdfPath` is replaced and never reaches the
  file.
- `documents.documents[].downloadUrl` works for `downloadExpiresInSeconds` (15 minutes) from the moment the file
  was made, then a new export is needed. The link is bound to one object, GET only, saved as an attachment.
  (This is the one place an original is reachable by a signed URL instead of through document-service's
  authorization check: the URL is the authorization, it is short-lived and it is only issued to the owner.)

### A very large account (V49)

document-service fills in `recognisedText`, `pages` and `extractedValues` for about 8 seconds and up to 20 MB, so that its answer fits
the BFF's 15 seconds and memory. Documents are served oldest first. Past the limit a document names what it lacks in `leftOut`
(`recognisedText`, `pages`, `extractedValues`) and `documents.complete` is `false`: the file says that it is short, it never only looks complete.
Every document, its data and the link to its original are always in. A person whose file is short reads the rest in the app (the
document screen has text, pages and values) or asks for it as in
[data-subject-requests.md](../../docs/operations/data-subject-requests.md). Sealed documents reach the time limit sooner, because each
page is opened and copied for its link.

The BFF then answers with `X-Export-Short: true` and the export screen says so next to the download, without reading the
file.

## Audit and logs

- The BFF logs one line per request: `account data export requested` with the user id (the request id and the
  time are on every line), and `account data export failed` with the failing part names. Each service logs
  `data exported user=<id>` with counts. **No answer, name, amount, address or link is ever logged**; tests
  assert it for the BFF.
- The usage counters do not count exports.

## Where it is built

| Piece | Where |
| --- | --- |
| BFF route, rate limit, orchestration | `apps/bff/src/routes/account.ts`, `services/accountExport.ts`, `services/accountExportShape.ts`, `clients/account.ts` |
| identity | `AccountExportController`, `AccountExportService`, `AccountExportRecords`, `ConsentRepository` |
| filing | `AccountExportController`, `AccountExportService` (opens details with the field cipher), `ComputationRepository.latest` |
| document | `docscan/api/export.py` (router), `docscan/services/export.py` (`ExportService`), `Storage.presign_get` |
| submission | `AccountExportController`, `PreparationExportService`, `PreparationExportRepository` |
| billing (V49) | `AccountExportController`, `PlanPurchaseService.export` |
| admin (V49) | `AccountExportController`, `SupportRequestService.export` |
| notification | `AccountExportController`, `MessageLogExportService`, `MessageLogExportRepository`; the service now verifies bearer tokens (`taxfiller.security.*`), the template preview under `/dev` stays open and exists only in the `dev` and `local` profiles |
| client | `apps/client/src/features/account` (account and privacy screen, route `/account`) |
| HTTP shapes | `contracts/openapi/{bff,identity,filing,document,submission,admin,billing}.yaml`, path `/users/me/export` and `/api/v1/account/*` |
| Tests | each service's `AccountExportTest` (`test_export.py` for document-service), `apps/bff/test/account.test.ts`, `apps/client/test/account.test.tsx`, `packages/e2e/tests/account.spec.ts` |

## Settings

| Setting | Default | Where |
| --- | --- | --- |
| `EXPORT_RATE_LIMIT` | 3 | BFF |
| `EXPORT_RATE_WINDOW_SECONDS` | 3600 | BFF |
| `NOTIFICATION_URL` | `http://localhost:8086` | BFF |
| `export_url_ttl` (document-service `Settings`) | 900 seconds | document-service |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER` | as in the other services | notification-service (new) |

## Not done

- Native phones: the file is handed to the share sheet, but a phone cannot reach the BFF with a session cookie
  until native sign-in sends tokens (see the note in `apps/client/src/providers.tsx`).
- Size: the file is built in memory; it holds text only (documents are links), so a person's export is small.
  If a case ever grows large, stream it or move to an asynchronous export with a download link by e-mail.
