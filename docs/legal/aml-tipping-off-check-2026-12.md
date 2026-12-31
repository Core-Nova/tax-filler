# No tipping-off: check of the client-facing views, December 2026 (V22)

Engineering reference, not legal advice. Legal statements carry `[verify]` and must be checked by counsel (V12, V21).

## Why

Accounting firms are obliged entities under the Anti-Money Laundering Measures Act (ЗМИП чл. 4, т. 13 `[verify]`) and
must not let a client or a third party learn that information about them was disclosed to the Financial Intelligence
Directorate, or that a check is under way (ЗМИП чл. 80 `[verify]`). The [terms for accountants and
firms](accountant-terms.en.md) (5.5, 5.7, 8.3) put that duty on the firm; the internal [legal
review](legal-review-2026-12.md) (finding AT1) asked for this check of the platform (to-do V22): the taxpayer's "who saw
my data", the client portal, client notifications and e-mails, and the exports must show nothing of a firm's
anti-money-laundering work.

## What was checked

Searched `services/`, `apps/bff`, `apps/client`, `contracts/` and `libs/` for `aml`, `kyc`, `ЗМИП`, due diligence,
beneficial owners, risk ratings, PEP and screening, internal notes, visibility markers, record kinds and document kinds,
then followed every path by which such a record could reach a client.

## What exists

The firm's anti-money-laundering work lives in one service, **compliance-service** (AX09, flag `firm.compliance`):

- **AML file** (`aml_file`): one per client group and review round, with risk answers, the rating and its reasons, the
  checks (identity, register extract, beneficial owners, source of funds, PEP and sanctions screening, rating, partner
  approval), beneficial owners, references to firm files in document-service, a header `note`, and a rejection
  `comment`. Answers and owners are sealed at rest.
- **Training log** (`training_entry`).
- **Events** `compliance.aml.submitted.v1`, `.high_risk.v1`, `.approved.v1`, `.rereview_due.v1` (ids and the rating).
- **Notification** `compliance.aml.rereview_due` (re-review reminder).
- **Access decision records** (`audit.decision.v1`) for every read and change, permissions `aml.read`, `aml.write`,
  `aml.approve` (catalogue audience `firm`; held by partner, accountant and assistant; never by reception or a portal
  contact).

Elsewhere: practice-service's AML gate (`client_aml_gate`, flag `firm.aml_required`) keeps a prospect from becoming a
client until an AML file is approved; insights-service counts files due for review on the firm's Today screen; the BFF
proxies `/api/firm/v1/aml-files` and relays the compliance events to the firm's event stream.

There is **no** record kind for a suspicious-activity report to the Financial Intelligence Directorate. Firm files have
a confidential mark since V23 (below); other firm records (tasks, triage items, comments) still have none. Such a report, or a remark about one, could today be written in an AML
file's `note`, in a firm file's `note`, in a task, a triage item, an internal comment or a firm file.

## Where each could surface

| Record or action                                                        | Taxpayer "who saw my data"                                                                                                                              | Client portal                                                                                               | Client notifications and e-mails                                                                             | Exports                                                                                                                         |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| AML file, its parts, training log (compliance-service)                  | **Could**: firm records carry no owner, but a delegated or custodian token (`sub` = the taxpayer) reaching compliance-service left a record naming them | No: no portal route reads compliance-service; contacts hold no `aml.*` permission (compliance tests)        | No: the only key, `compliance.aml.rereview_due`, has audience `member` and goes to the preparer and reviewer | No: the client export (AF28) collects practice, work, billing and conversation only; the taxpayer export has no compliance part |
| Compliance events                                                       | n/a                                                                                                                                                     | No: the portal stream reads only the chat subjects (`CHAT_EVENT_SUBJECTS`)                                  | n/a                                                                                                          | n/a                                                                                                                             |
| Access decisions on AML records (`aml.*`, `aml_file`, `training_entry`) | **Could**, as above                                                                                                                                     | n/a                                                                                                         | n/a                                                                                                          | No: audit records are in no export                                                                                              |
| AML gate in practice-service                                            | n/a                                                                                                                                                     | No: the portal's practice routes (proposals, fee letters, branding) carry no gate field                     | No                                                                                                           | No                                                                                                                              |
| Firm file `note` (document-service), e.g. on AML evidence               | n/a                                                                                                                                                     | No (V23): document-service and the BFF both leave the note out of a contact's view and history              | No                                                                                                           | No: the client export zips the files' bytes, never their record or note                                                         |
| Firm file used as AML evidence (referenced by an AML file)              | n/a                                                                                                                                                     | No (V23): attached through the BFF it is marked confidential first, cannot be shared and is 404 to contacts | No                                                                                                           | No (V23): the client export leaves confidential files out                                                                       |
| Internal tasks, triage items, comments, facts                           | n/a                                                                                                                                                     | No: not served to contacts                                                                                  | No                                                                                                           | **Could**: the client export includes tasks, triage items, threads and facts                                                    |
| Firm reports, Today, search                                             | n/a                                                                                                                                                     | No: firm members only (`report.read`); compliance sends nothing to the search feed                          | n/a                                                                                                          | n/a                                                                                                                             |

## What was changed

1. **audit-service, "who saw my data"** (`GET /v1/audit/me`): records of `compliance-service`, of an `aml.*` permission or
   of the types `aml_file` and `training_entry` are left out in the query (pages stay full), whatever they name as
   subject or owner. They stay in the firm's own log (`/v1/audit/firm`, partners). `model/TaxpayerView.kt` decides the
   visibility of every `firm` permission of the catalogue. No feature flag: this is a confidentiality rule, not a
   behaviour to switch off (the code guidelines keep authorization-like decisions out of flags).
2. **BFF, portal files** (`GET /api/portal/v1/documents` and the upload completion): the firm's `data.note` is removed
   from every file before it reaches a contact (`filesForContact` in `services/portalView.ts`). The contract's
   `RecordPage` is unchanged; the client app never showed the note.

3. **document-service, confidential firm files** (V23): `firm_file.confidential` and `confidential_reason` (migration
   0013). A member marks a file (`POST /v1/files/{id}/confidential`, reason `firm`) and may take the mark away; a file
   attached to an AML file is marked `aml_evidence` and stays confidential (409 `confidential_evidence`). A confidential
   file is unshared, sharing it is 409 `file_confidential`, a portal contact gets 404 for it (read, content, history,
   their own upload too) and never sees it in a list or its counts, and the client export (AF28) leaves it out (the
   firm's own export, AF27, keeps it). document-service itself drops `note`, `confidential`, `confidentialReason` and
   `sorting` from a contact's view and comments and such field names from a contact's history lines; the BFF's
   `filesForContact` drops them again and leaves out any confidential item. No feature flag, as in 1.
4. **BFF, AML evidence** (V23): `POST /api/firm/v1/aml-files/{id}/documents` marks the firm file `aml_evidence` in
   document-service with the member's token, then adds the reference in compliance-service; a refused mark adds no
   reference. compliance-service is reached only through the BFF (no gateway route), so this is the one path by which a
   reference is made; no service calls another and no database is shared. `DELETE .../documents/{documentId}` removes
   the reference only. `POST|DELETE /api/firm/v1/files/{id}/confidential` expose the firm's own mark (no UI yet).

5. **Held evidence** (V43, L1-12): the bin purge and an entity's deletion run leave a file marked `aml_evidence` alone until
   compliance-service releases it (`compliance.aml.evidence_released.v1`, ids and a neutral reason, between services only; the BFF does
   not relay it). What a member sees says only `hold`; a portal contact already gets 404 for the file, so deleting it changes
   nothing they can see. When the evidence only left a draft, it stays confidential until a member unmarks it.
   The question about unconfirmed marks and its answer (`document.evidence_unconfirmed`, `compliance.aml.evidence_checked.v1`) hold ids and
   times only and are not relayed either.

6. **The AML gate** (V47, L1-16): with `firm.aml_required` on, practice-service sends no proposal and starts no work for a client that is
   not cleared. The refusal (`clearance_required`) and the notice `practice.proposal.start_held` go to members only. A client whose
   signed proposal waits sees it as signed, with no word on a hold: the portal's `started` is worked out from the date.
   compliance-service says `compliance.aml.clearance_ended.v1` with ids only, no rating and no reason, between services only; the BFF does
   not relay it.

## Tests

- audit-service `NoTippingOffTest`: AML records naming the taxpayer as subject (delegated token) or owner, and records
  caught by service, permission or type alone, are not in `/v1/audit/me` (with `limit=1` the one visible record still
  comes first); a refused AML read under a grant, as the decision function records it, is not listed; the partner's
  firm log still shows them. `TaxpayerViewGuardTest` fails when a `firm` permission is added to or removed from the
  catalogue without a decision in `TaxpayerView`.
- compliance-service `NoTippingOffGuardTest`: every record kind is written under an `aml.*` permission, every endpoint on
  a record needs `aml.*` only (firm-wide `firm.read` aside), and the service writes its records as `compliance-service`,
  so the audit-service rule keeps catching them.
- BFF `noTippingOff.test.ts`: portal files and a completed upload carry no `note`; no compliance event becomes a portal
  event; the client export never collects compliance records; the taxpayer export has no compliance or audit part.
  V23: a confidential item and the confidentiality and sorting fields never reach a contact; attaching AML evidence
  marks the file before the reference is added, adds nothing when the mark is refused, and removing it calls
  compliance-service only; the firm's own mark and unmark; no client export part reads document-service.
- document-service `tests/service/test_confidential_files.py` (V23): marking unshares and is idempotent, a confidential
  file cannot be shared, `aml_evidence` outranks `firm` and cannot be lifted, a reader or contact cannot mark, a contact
  never sees a confidential file (list, counts, read, content, history, own upload) or the note, a contact's history has
  no comment and no firm field, the client export leaves confidential files out while the firm's export keeps them.

- practice-service `AmlGateTest` (V47): the refusal reaches the member only, the contact gets the ordinary confirmation, and no portal
  answer names a hold; compliance-service `LostProspectTest`: the event of a rejection carries ids only.
- document-service `tests/service/test_evidence_hold.py` (V43): the purge's event, the history, the run's answers and the logs
  name neither the AML file nor the reason of the hold.

## What is left (proposed to-dos)

- **Confidential firm files, what V23 left.** References added before V23 (none could be: the BFF had no route) or by a
  future caller of compliance-service other than the BFF are not marked; if compliance-service gets another caller,
  have it emit an event (`compliance.aml.document_attached.v1`, ids only) that document-service consumes. The firm's
  control to mark a file confidential, and a badge on confidential files, are a client-app follow-up (the API exists).
- **Client export review.** The AF28 export includes internal tasks, triage items, threads, facts and every file. Decide
  with counsel what a client may receive under GDPR Art. 15 when ЗМИП чл. 80 applies `[verify]`, and add a "never to the
  client" marker (or leave internal records out) before the export is handed to a client.
- **Suspicious-activity reports.** There is no record kind for a report to the Financial Intelligence Directorate. If
  firms need one, it belongs in compliance-service under `aml.*`, so the rules above already hide it.
- **Notification audience guard.** notification-service `CatalogueTest` should assert that every `compliance.*` key has
  audience `member` (true today, not enforced).
- **Client app.** No change needed for this check.
