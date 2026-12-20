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

There is **no** record kind for a suspicious-activity report to the Financial Intelligence Directorate, and no
"confidential" marker on general firm records. Such a report, or a remark about one, could today be written in an AML
file's `note`, in a firm file's `note`, in a task, a triage item, an internal comment or a firm file.

## Where each could surface

| Record or action                                                        | Taxpayer "who saw my data"                                                                                                                              | Client portal                                                                                                   | Client notifications and e-mails                                                                             | Exports                                                                                                                         |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| AML file, its parts, training log (compliance-service)                  | **Could**: firm records carry no owner, but a delegated or custodian token (`sub` = the taxpayer) reaching compliance-service left a record naming them | No: no portal route reads compliance-service; contacts hold no `aml.*` permission (compliance tests)            | No: the only key, `compliance.aml.rereview_due`, has audience `member` and goes to the preparer and reviewer | No: the client export (AF28) collects practice, work, billing and conversation only; the taxpayer export has no compliance part |
| Compliance events                                                       | n/a                                                                                                                                                     | No: the portal stream reads only the chat subjects (`CHAT_EVENT_SUBJECTS`)                                      | n/a                                                                                                          | n/a                                                                                                                             |
| Access decisions on AML records (`aml.*`, `aml_file`, `training_entry`) | **Could**, as above                                                                                                                                     | n/a                                                                                                             | n/a                                                                                                          | No: audit records are in no export                                                                                              |
| AML gate in practice-service                                            | n/a                                                                                                                                                     | No: the portal's practice routes (proposals, fee letters, branding) carry no gate field                         | No                                                                                                           | No                                                                                                                              |
| Firm file `note` (document-service), e.g. on AML evidence               | n/a                                                                                                                                                     | **Could**: document-service returned the firm's note on a shared file to the contact (the app does not show it) | No                                                                                                           | Client export: files are included with their record                                                                             |
| Firm file used as AML evidence (referenced by an AML file)              | n/a                                                                                                                                                     | **Could**, if a member marks it shared: nothing ties sharing to the AML reference                               | No                                                                                                           | **Could**: the client export zips every file of the client group                                                                |
| Internal tasks, triage items, comments, facts                           | n/a                                                                                                                                                     | No: not served to contacts                                                                                      | No                                                                                                           | **Could**: the client export includes tasks, triage items, threads and facts                                                    |
| Firm reports, Today, search                                             | n/a                                                                                                                                                     | No: firm members only (`report.read`); compliance sends nothing to the search feed                              | n/a                                                                                                          | n/a                                                                                                                             |

## What was changed

1. **audit-service, "who saw my data"** (`GET /v1/audit/me`): records of `compliance-service`, of an `aml.*` permission or
   of the types `aml_file` and `training_entry` are left out in the query (pages stay full), whatever they name as
   subject or owner. They stay in the firm's own log (`/v1/audit/firm`, partners). `model/TaxpayerView.kt` decides the
   visibility of every `firm` permission of the catalogue. No feature flag: this is a confidentiality rule, not a
   behaviour to switch off (the code guidelines keep authorization-like decisions out of flags).
2. **BFF, portal files** (`GET /api/portal/v1/documents` and the upload completion): the firm's `data.note` is removed
   from every file before it reaches a contact (`filesForContact` in `services/portalView.ts`). The contract's
   `RecordPage` is unchanged; the client app never showed the note.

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

## What is left (proposed to-dos)

- **Confidential firm files.** document-service: a firm file referenced by an AML file (or marked confidential) cannot
  be shared with a contact and is left out of the client export; document-service itself should drop `note` for portal
  contacts (today only the BFF does).
- **Client export review.** The AF28 export includes internal tasks, triage items, threads, facts and every file. Decide
  with counsel what a client may receive under GDPR Art. 15 when ЗМИП чл. 80 applies `[verify]`, and add a "never to the
  client" marker (or leave internal records out) before the export is handed to a client.
- **Suspicious-activity reports.** There is no record kind for a report to the Financial Intelligence Directorate. If
  firms need one, it belongs in compliance-service under `aml.*`, so the rules above already hide it.
- **Notification audience guard.** notification-service `CatalogueTest` should assert that every `compliance.*` key has
  audience `member` (true today, not enforced).
- **Client app.** No change needed for this check.
