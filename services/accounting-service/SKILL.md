---
name: svc-accounting-service
description: Contract and rules for accounting-service, the bookkeeping data a firm keeps for its client companies (TX09) — accounting profiles with their history by date (VAT registration, period kind, partial credit, branches, representative, payroll and company facts), VAT ledgers, months with check, approval, close, filing and reopening, close snapshots with files, imports and postings from confirmed documents; and payroll (TX12) — people of client employers, contracts with dated terms, absences, civil payments, payroll months, payslips, declarations 1 and 6 as data, corrections, sealed personal data; and the double-entry books (TX24) — chart of accounts, journal, posting rules and proposals, bank matching, fixed assets, trial balance, ledgers, open items, month and year close; and company tax (TX13, TX19) — the tax years of a company with the registers carried from year to year and the working paper of every close. It never computes tax, tax-engine's rule pack does. Read before touching ledgers, VAT or payroll months, people, accounts, journal entries, bank movements, fixed assets, company tax years, accounting profiles or their events.
---

# accounting-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `accounting`), NATS JetStream. Port 8097.

**Builds alone:** `.\gradlew.bat :services:accounting-service:check`; `libs/*` only, never another service.

Contract: [openapi/accounting.yaml](../../contracts/openapi/accounting.yaml) (the spec; `ServedContractTest` compares what
springdoc sees with it). Events: `accounting.*` in [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Tax law:
[vat-and-ledgers](../../skills/tax-law/bg/vat-and-ledgers/SKILL.md),
[payroll-and-insurance](../../skills/tax-law/bg/payroll-and-insurance/SKILL.md),
[corporate-tax-and-accounts](../../skills/tax-law/bg/corporate-tax-and-accounts/SKILL.md).

## Why it exists, and what it must never do

It owns the bookkeeping data an accounting firm keeps for its client companies; no other service has it. It **never
computes tax**: rates, columns, formulas, file formats and checks come from tax-engine's rule pack through the ports
`VatEngine`, `PayrollEngine` and `CorporateEngine`. No column number, rate, minimum, threshold or deadline may appear in this service's code.
The only arithmetic is the plain sum of a ledger's columns and of the payslips' amounts, counting days by the pack's
calendar, the average basic pay of a month with a raise in it (see Payroll), and the sums and equal monthly parts of the books
(see Books).

**Which fact wins.** The dated `vatRegistrations` of the profile win wherever VAT is computed or filed. practice-service's
`vatRegistered` is a simple flag for lists; it is not read here and nothing keeps the two in step.

## Records

| Record (`type`, table)         | Statuses and moves (action key)                                                                                                                                                                                              | Write permission                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Profile (`accounting_profile`) | active → archived `archive`, archived → active `restore`                                                                                                                                                                     | `accounting.write`                                                          |
| VAT month (`vat_period`)       | open → checked `check`; checked, approved → open `back_to_open`; checked → approved `approve`; approved (or checked, when the firm needs no approval) → closed `close`; closed → filed `file`; closed, filed → open `reopen` | `accounting.write`; approve, close, file and reopen also `accounting.close` |
| Ledger entry (`vat_entry`)     | draft, ready, excluded in any direction                                                                                                                                                                                      | `accounting.write`                                                          |

Reads need `accounting.read`. Roles: partner and accountant all three, assistant read and write, read-only reads;
reception and portal contacts nothing. Settings need `firm.manage`, an erasure `client.offboard`.

## Rules

- **Record pattern** (libs/records), as in work-service: envelope, `ETag` / `If-Match` (428 missing, 409
  `record_changed`), merge patch, `Idempotency-Key` on creates, history lines with field names only.
- **Profile.** One per entity. The client group comes from practice-service with the caller's token, so practice decides
  who may see the entity. Lists of facts may not overlap. The representative's personal number is never stored: a close
  takes it as `declarantId` and it ends up only inside the files.
- **Months.** One per entity and month, only with an active profile and a VAT registration on a day of it. A month that is
  not `open` is locked, with its entries (`vat_period_checked`, `vat_period_closed`).
- **Check and close** ask tax-engine outside a transaction, then take the month's row again and compare its version and a
  stamp of its entries (409 `entries_changed`). A close numbers the entries, keeps the computed return, the files, their
  checksums and the pack's version, all in one transaction. A reopening needs a reason, keeps every snapshot, clears the
  order numbers and, when the month was filed, tells tax-engine so (`alreadyFiled`).
- **Second person.** On by default (`accounting-settings`). The checker does not approve (`reviewer_must_differ`), except as
  the firm's only active member (history note `no_second_reviewer`), as in work-service.
- **Twins.** Same entity, ledger, partner, type and number (leading zeros, spaces and case ignored). A twin is not marked
  ready until a person sets `acceptDuplicate`. One firm document stands once in each ledger.
- **A document's rows are always drafts.** `needsPerson` carries the reasons; a bulk `mark_ready` skips them, so a person
  opens each one. The caller sends the confirmed document's facts with its id and version.
- **Imports** of another program's files must be of the same month and VAT number; the files are not kept.
- **Carried credit** is the person's figure with the month it is from (`carriedCreditMonth`), else what the last close of the month before carried on, by
  month of origin (`openCredits`), else zero. tax-engine deducts a credit in the next two months only, so the month always goes along.
- **Tenancy.** Every table except `outbox_event` has forced RLS on `firm_id`; `FirmTransactions` binds the token's firm. A
  restricted client's records are 404 and left out of lists.
- **Events** through the outbox (stream `ACCOUNTING`): `accounting.profile.changed.v1`,
  `accounting.vat_period.status_changed.v1`; ids, codes and the month only. Partner names, numbers and amounts are never in
  events, logs, history or metrics.
- **Erasure and export.** `POST /v1/accounting-profiles/{id}/erasure` is a dry run unless told otherwise, and only for a
  `former` client after the retention (10 full years `[verify]`, ЗСч чл. 12). Nothing is erased on its own: a legal hold is
  known only to document-service. An export reads the list endpoints with `client` and the snapshots' files.
- **Flag** `firm.accounting` (default off, targeting key = firm id): off, every `/v1` route is 404.

## Payroll

Behind `firm.payroll` as well (off: `/v1/payroll/**` is 404 and `record-kinds` does not name its types).

| Record (`type`)                                                                             | Statuses                                                                | Write permission                                                                            |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Person (`payroll_person`)                                                                   | active, archived                                                        | `accounting.payroll.write`                                                                  |
| Contract, absence, payment (`payroll_contract`, `payroll_absence`, `payroll_civil_payment`) | recorded                                                                | `accounting.payroll.write`                                                                  |
| Payroll month (`payroll_run`)                                                               | those of the VAT month, by the same machine and second person (`month`) | `accounting.payroll.write`; approve, close, file and reopen also `accounting.payroll.close` |

**Permissions.** `accounting.payroll.read`, `.write`, `.close`: partner and accountant only. Salaries, ill health and
personal numbers are more sensitive than ledgers, so an assistant or a read-only member who has `accounting.read` sees
none of it. The accountant keeps `close`, because the second-person rule needs two people who may approve.

### Personal data

| What                                                                   | Why                                           | How it is stored                  | Who sees it                                                               |
| ---------------------------------------------------------------------- | --------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------- |
| Names, birth group (before 1960 or later)                              | payslip and declaration 1; which pension fund | plain, row level security by firm | payroll roles                                                             |
| Personal number and its kind                                           | declaration 1, field 5                        | sealed                            | nobody in full: absent from lists, else the last four digits              |
| Reduced capacity (yes or no), pensioner, pension by choice, notes      | tax relief; insurance of civil contracts      | sealed                            | payroll roles, one person at a time                                       |
| Kind of an absence, its daily pay                                      | pay and insurance of the month                | sealed                            | payroll roles                                                             |
| Contract terms, amounts of civil payments                              | the month is computed from them               | plain, row level security by firm | payroll roles                                                             |
| Bonuses and deductions of a month, payslips, declarations, every close | what was computed, approved and filed         | sealed                            | payroll roles; a payslip and the declarations are read with an audit line |
| Totals of a month for the company                                      | list and view                                 | plain, row level security by firm | payroll roles                                                             |

- **Never stored:** a diagnosis, the number or reason of a sick note, the kind of a disability, a date of birth, an
  address, a bank account. There is no field for them; do not add one.
- **How long:** 50 years from the end of the year `[verify]` (`ACCOUNTING_PAYROLL_RETENTION_YEARS`), then an erasure by hand.
- **Sealed** means AES-256-GCM with a key id in `sealed_content` (one row per record, bound to firm, type and id);
  `KeyRotationConfig` moves old values to the active key (runbook 5.2). `toString` of a person says nothing.
- **Audit.** Every read is a decision record; reading one payslip also names the person it is about (`payroll_person`).

### Rules

- **Terms by date.** A contract holds `terms`, each valid from a day until the next; an amendment is a merge patch over the
  terms of the day before. A month uses the terms valid in it. A **raise inside a month** is sent as the average basic pay by
  days worked, rounded to cents, so it may differ by a cent from two parts rounded apart; the payslip keeps the parts. Any
  other term that changes inside a month (hours, kind of insurance, floor row) stops the month with `terms_changed_mid_month`:
  end the contract and enter a second one `[verify]`.
- **Order of one person's grounds:** main contract, other contracts, civil payments. What one used of the insurable cap goes to
  the next as `earlierInsurable`; what a person entered as `insurableElsewhere` comes first.
- **Absences** are counted in working days of the pack's calendar and never overlap inside a contract. The days of a sick
  note the employer pays and those the state pays are two absences, entered by a person; so is `unpaidDaysBefore`.
- **Seniority** counts full years on the first day of the month `[verify]`.
- **Compute** (`open`, `If-Match`) reads everything, asks tax-engine outside a transaction and stores the whole result only if
  the stamp (ids and versions of all it was made from) is still the same. `check` computes again; `approve` and `close` need the
  same stamp (409 `entries_changed`) and never ask tax-engine. A close keeps the approved result as revision n.
- **Late changes.** A contract, an absence or a payment that would say something else of a month that is not `open` is refused
  (409 `payroll_month_locked`, `months`): reopen the month first. Edits of a person are allowed and show as `stale`.
- **Correction, not overwrite.** A filed month that is reopened keeps every close. The next result is compared with the close
  that was filed: rows to correct (`К`), to delete (`З`) and new ones, and the difference per account. Which column of
  declaration 6 takes the difference, and whether the term has passed, is a person's decision.
- **No file.** tax-engine makes none for declarations 1 and 6 (`fileAvailable: false` and its note are passed on as they are).
  Never call a payroll month "sent": `filed` is a person's statement with the number they got.
- **Order of months.** `previous_month_open` only warns. The gross of the last close of the month before goes along, for the
  engine's check of a large change.
- **Limits.** One call to tax-engine per ground, one after the other; at most 1000 grounds a month (`too_many_people`).
- **Event** `accounting.payroll_run.status_changed.v1`: ids, month and status; never a person, a count or an amount.
- **Erasure.** The same endpoint: after 10 years the books go, after 50 payroll and the profile (`payroll` in the answer).
- **Export** reads the lists with `client`, then each person, the payslips and declarations. It holds masked identifiers: there is
  no endpoint that gives a personal number back.

## Books

Behind `firm.bookkeeping` as well (off: `/v1/books/**` is 404 and `record-kinds` does not name its types). Importing journals of
other programs, exporting to them and reading statements stay in document-service (`firm.bookkeeping_bridges`,
`firm.journal_import`); a caller passes the movements it read.

| Record (`type`)                         | Statuses and moves                                                                              | Write permission                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Account (`book_account`)                | active, closed (only with a balance of nothing)                                                 | `accounting.write`                                                     |
| Entry (`journal_entry`)                 | draft → posted, never back                                                                      | `accounting.write`                                                     |
| Bank movement (`bank_movement`)         | open, ignored by a person; partly, matched follow from the matches                              | `accounting.write`                                                     |
| Fixed asset (`fixed_asset`)             | active, disposed                                                                                | `accounting.write`                                                     |
| Month, year (`book_month`, `book_year`) | those of the VAT month, by the same machine and second person (`month`); only a year is `filed` | `accounting.write`; approve, close, file and reopen `accounting.close` |

The permissions are those of the VAT books: the journal is their next step and the same people keep both. One thing to know: once a
payroll month is posted, its **sums over everyone** are in the journal for everyone with `accounting.read`; never a person. In a
company with one employee that sum is their pay, so the proposal itself needs `accounting.payroll.read` on the client.

- **Double entry.** Debits equal credits to the cent, in the currency of the year (`currency-since`; not the tax pack, which has no
  years before the first one kept here). A read sums one currency only (400 `other_currency`); carrying balances into a new currency
  takes an opening entry by a person.
- **Posted is final.** Number and content never change; database triggers refuse it too, except inside an erasure. A mistake is
  taken back by a reversing entry. Numbers run 1, 2, 3 ... per company and year under a lock, so there are no gaps.
- **One writer at a time per company.** Every write to the books takes `BookLocks` first, then the row; keep that order.
- **Locked days.** From `checked` on nothing dated in or before the month or year is written (`books_checked`, `books_closed`);
  later ones are reopened first (409 `later_period_closed`).
- **The chart** starts from `chart.yaml`. The law asks for each company's own chart, approved by its manager (ЗСч чл. 11), and
  names no compulsory one, so every account comes with `verify` until a person clears it. `role` and `taxTag` drive the reads.
- **Proposals are drafts.** A rule is lines with a side, an account number and the amounts it takes; a company may put its own
  numbers in or switch it off. Nothing is posted by itself. What no rule covers is skipped with a reason, never guessed (for
  example the yearly adjustment of partial credit). VAT with partial credit is split by the profile's coefficient of the year
  (`PartialCredit`): the credit to 4531, the rest into the cost; without one the entry is skipped (`coefficient_missing`). A credit note gets the sides exchanged. Every rule is common practice, `verify` in the data.
- **VAT columns** get a meaning in `posting-rules.yaml` (`ledgers`, by the first year they hold for) until tax-engine's `vat/layout`
  serves one. That file is the only place with column numbers.
- **Payroll** is posted from the kept result of a closed month; the tax is that of the month of payment, as declaration 6 has it.
- **Matching.** Score up to 100: amount 45 (a part 10), document number 30, partner 20, date 5. It is a hint with reasons, and a
  person accepts it. A match makes a draft entry; undoing deletes the draft or reverses the posted entry. Only `undo` takes a bank
  entry back.
- **Assets.** The accounting plan is equal monthly parts from the month entered to the last month of use. The tax plan is kept
  beside it and never posted. The highest tax rate of a category comes from tax-engine's `corporate/layout` through `AssetTaxCaps`
  (`HttpAssetTaxCaps`), asked outside a transaction for the years of the plan that have begun. A rate over it is marked
  (`aboveCap`), never changed; one that only a condition allows (new investment, limited use) gets the note `tax_rate_condition`. No
  answer from tax-engine never fails a plan: it then says `tax_rate_cap`. No rate or category stands in the code.
- **Checklist.** Blocking: drafts, a trial balance that does not balance, negative cash, an earlier period open (year: a month
  open). The rest are reminders; a year also has points only a person can tick (`confirm_*`).
- **Year.** `year_close` proposes to carry income and expense to the account of the result; until it is posted they keep their
  balance. `year-figures` leaves that entry out and sums what a person tagged for the return. No tax is computed.
- **Personal data.** Who paid and why (name, IBAN, reference of a movement) is sealed like payroll. A partner's name stands in the
  journal in plain, as in the VAT ledgers. No event is sent; logs, history and metrics hold codes only.
- **Erasure** takes the books with the VAT months (`bookkeeping` in the answer), after the same years, counted from the last month
  with anything in it.

## Company tax

Behind `firm.corporate_tax` as well (off: `/v1/corporate/**` is 404 and `record-kinds` does not name `corporate_year`).

One record, `corporate_year` (table `corporate_year`, one per company and tax year), with the states, moves, second person and
permissions of the VAT month, by the same machine (`month`). A year needs an active profile and a rule pack with company tax
(422 `corporate_not_defined`).

- **What is stored:** the input of tax-engine's `corporate/return/compute` as a person entered it (statements, adjustments,
  assets, donations, interest, losses, open differences, expense tax, advances, relief), and the last answer as it came. Codes,
  rates, rows, articles and dates are the pack's; a code the pack does not know is refused by the engine, not here.
- **Compute** (`open`, `If-Match`) asks outside a transaction and stores the answer only if the version is unchanged. Any later
  edit marks it `stale`. `check` computes again; `approve` and `close` never ask. `return_blocked`: the answer has a finding that
  blocks. A close keeps year, result, checksum and the pack's version as revision n; a reopening keeps every revision.
- **Registers.** A close hands losses, temporary differences and the depreciation so far to the next year: only when that year is
  open and still has exactly what it was opened with. Otherwise it is left alone and its view says `opening_differs`; a person
  takes the figures over with `POST /{id}/carry` (409 `previous_year_open` while the year before is not closed). A year opened
  after a closed one starts with what that one left. A loss past its last year is not carried; a foreign loss is carried with its
  mark. Accounting depreciation is entered per asset, that of all others in `otherDepreciation`.
- **`previous_year_open`** in a view only warns.
- **Not here:** instalments, withholding tax and the size category. They are answers to a question, nobody stores them, and the BFF
  asks tax-engine itself.
- **No file.** `fileAvailable: false` and the note are passed on; `filed` is a person's statement with the number they got.
- **No event.** Nobody consumes the state of a tax year yet; add one with its first consumer.
- **Free text** (`ref` of a row) may name a contract or an asset. It is never logged and is in no history line, event or metric.
- **Erasure** goes with the books (10 years `[verify]`; `corporateYears` in the answer), export reads the list with `client`.

## Deletion of a firm or a client group (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md))

identity-service asks (`identity.firm.erasure_requested.v1`), then announces (`identity.firm.deleted.v1`,
`identity.firm.client_deleted.v1`); this service answers, deletes and confirms through libs/records `erasure`
(`config/FirmErasureConfig`, durables `accounting-identity-firm-erasure-requested`, `-deleted`, `-client-deleted`). No flag here: the
request is behind identity's `firm.data_erasure`.

- **Every table has a rule** in `repository/AccountingErasure.kt`: deleted, goes with its parent, or stays and why. A new table needs
  one, and a firm's table needs `select guard_erased_scope('<table>'[, 'client_id']);` in its migration (from `V6`); without
  them `FirmErasureTest` fails.
- **After the mark** (`scope_erasure`) the database refuses rows of that firm or client group (SQLSTATE `TFERA`): the
  consumer drops the event, a request gets 404. Never set `app.erasure` anywhere else to get around it.
- **Against a client group** (`AccountingErasurePolicy`): `client_active` while it has books and is not `former`, `retention_running`
  until the years of [Rules](#rules) are over for each of its entities, payroll included (`service/profile/Retention`, shared with
  the erasure of one entity). Against a whole firm nothing: those duties are the client's and the firm's `[verify]`.


## Next

Lists of a pack's columns, document types and grounds are not served here: the BFF reads
`GET /v1/{country}/{year}/vat/layout` and `payroll/layout` of tax-engine.
