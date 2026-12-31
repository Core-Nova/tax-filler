---
name: bg-accountant-workflows
description: What a Bulgarian accounting practice does for its clients (personal returns, bookkeeping, VAT, payroll with declarations 1 and 6, annual accounts and their publication, corporate tax, NSI, Intrastat and VIES, NRA letters and audits, registrations), the legal basis and deadline of each, a month-by-month compliance calendar, who does what in a firm and how that maps to the product's firm roles. Use when designing firm features, service catalogue keys, deadline rules or firm-role permissions.
---

# Accountant workflows in a Bulgarian practice

**Status:** engineering reference, not legal advice. Every date and article must be re-checked against the current
law before a rule pack or a reminder relies on it. Items marked `[verify]` were not confirmed against a primary source
when written (December 2026). "Confirmed" below means the article text was read in the consolidated law on lex.bg (or
the source named in the row) on 2026-12-18; it is still not a legal opinion.

Dates that fall on a non-working day move to the next working day (see `bg-deadlines-and-penalties`). The engine gives
the statutory date only.

**Euro.** Bulgaria uses the euro from 1 January 2026. Returns for periods up to 2025 are in BGN, from 2026 in EUR
(1 EUR = 1.95583 BGN); the corporate return form for 2026 periods is filled in euro (NRA, form published in ДВ бр. 22
of 24.02.2026). Thresholds that the consolidated texts still show in лева (for example the 3 000 000 лв net-sales
threshold for monthly corporate advances, ЗКПО чл. 84) are `[verify EUR]`. ДВ бр. 110 of 2026 amends ЗДДС (чл. 89,
96, 125), ЗКПО (чл. 93) and ЗДДФЛ (чл. 73) with effect from 1.01.2027 or 1.07.2028; the content of those changes was not
reviewed here `[verify 2027]`.

## Services of a practice

Each block: what the firm does · what the client gives · what goes out · legal basis · deadline.

### 1. Personal annual returns (form 2001)

- **Work:** collect income documents, reliefs, foreign income; prepare and file the Art. 50 return; Art. 55 quarterly
  declarations for rent and freelance income; Declaration 6 for the self-insured. Detail in the other `bg-*` skills.
- **From the client:** employer certificates, civil-contract statements, rent contracts, broker statements, relief
  proofs, power of attorney or КЕП for filing.
- **Out:** form 2001 with appendices, payment instructions, the NRA incoming number.
- **Basis and deadline:** ЗДДФЛ чл. 50, чл. 53: 10 January to 30 April of Y+1; sole traders 1 March to 30 June
  (`bg-deadlines-and-penalties`). Art. 55 declarations by the end of the month after Q1 to Q3 (ЗДДФЛ чл. 55, 67,
  confirmed for чл. 67).

### 2. Bookkeeping (текущо счетоводство)

- **Work:** post purchase and sales invoices, bank and cash, fixed assets, payroll entries; keep the ledgers; monthly
  close; year-end stock count and reconciliations.
- **From the client:** invoices issued and received, bank statements, cash book or POS reports, contracts, stock
  movements, by an agreed day each month (practice: by the 5th to 10th, so VAT can be filed by the 14th; a firm
  convention, not law).
- **Out:** ledgers, trial balance, management reports; the inputs of every return below.
- **Basis:** Закон за счетоводството (ЗСч): enterprises keep accounts on accrual basis and prepare annual statements
  (ЗСч чл. 3, чл. 26 `[verify article numbers]`); inventory of assets at year end (ЗСч чл. 28). Who may
  compile statements and the qualification requirement for an accountant (ЗСч чл. 18) `[verify]`.
- **Deadline:** none of its own; driven by VAT (14th) and payroll (25th).

### 3. VAT returns and VIES

- **Work:** sales and purchase ledgers, the VAT return (справка-декларация), the VIES declaration for intra-EU
  supplies of goods and services, payment of VAT due; VAT refund follow-up.
- **From the client:** the month's invoices and credit notes, customs documents, intra-EU contracts.
- **Out:** справка-декларация, дневник покупки, дневник продажби, VIES-декларация (electronic files in the NRA format),
  payment order.
- **Basis:** ЗДДС чл. 87 (tax period = calendar month, confirmed), чл. 125, ал. 1 and 2 (return and VIES declaration,
  confirmed), чл. 89 (payment within the filing deadline, confirmed). Mandatory registration above the national
  threshold of **€51 130** of turnover (ЗДДС чл. 96 and its transitional rule, confirmed); application within
  **7 days** of reaching it; €60 000 from 2027, €70 000 from 2028, €75 000 from 2029 ([bg-vat-and-ledgers](../vat-and-ledgers/SKILL.md)). Fines ЗДДС чл. 179-180 (no amounts here).
- **Deadline:** **14th of the month after the period**, including (ЗДДС чл. 125, ал. 5, confirmed); payment by the same
  day. Monthly for every registered person.

### 4. Payroll and declarations 1 and 6

- **Work:** contracts and their NRA notifications, monthly payroll, sick leave, contributions and withheld tax,
  Declaration 1 (data per insured person) and Declaration 6 (amounts due), payments; annual tax reconciliation for
  employees; annual income statements.
- **From the client:** new hires and leavers, attendance and leave, sick notes, bonuses, salary changes.
- **Out:** payroll, payslips, Declarations 1 and 6, payment orders, employment-contract notifications, annual
  справки under ЗДДФЛ чл. 73.
- **Basis:** КСО чл. 5, ал. 4 (data to the NRA) and чл. 7, ал. 1 (employer contributions by the 25th, confirmed);
  ЗДДФЛ чл. 42 (employment tax withheld; the text "се внася до 25-о число на месеца, следващ месеца, през който
  данъкът е удържан" was read, чл. 65, ал. 11 ЗДДФЛ);
  ЗДДФЛ чл. 49 (annual reconciliation by 31 January, confirmed); ЗДДФЛ чл. 73, ал. 1 and 6 (annual справки, by
  28 February, confirmed). Declarations 1 and 6: **Наредба Н-13 of 17.12.2019** (чл. 4 deadlines). Наредба Н-8 was
  repealed (ДВ бр. 1 of 2020); source: kik-info.com handbook on social security 2026, sheet IV.I.3 (secondary, the
  ordinance itself not read `[verify Н-13 чл. 4]`). Employment-contract notification within 3 days, Кодекс на труда
  чл. 62, ал. 3 (since 1 June 2025 an electronic record in the employment register, which replaced the Наредба № 5 notification: [bg-payroll-and-insurance](../payroll-and-insurance/SKILL.md), section 2.1).
- **Deadlines:** Declarations 1 and 6 and contributions **by the 25th of the month after the month worked**; tax under
  ЗДДФЛ чл. 49, ал. 5 declared with Declaration 6 by 25 February; Declaration 1 for past periods after 30 April of the
  next year only after an NOI prescription (2026 change, kik-info sheet IV.I.3) `[verify]`.

### 5. Annual financial statements (ГФО) and their publication

- **Work:** year-end close, ГФО (balance sheet, income statement, notes; activity report where required), auditor
  liaison where an audit is mandatory, publication in the Commercial Register; for dormant companies the
  no-activity declaration.
- **From the client:** inventory results, confirmations of balances, owners' decisions (approval of the ГФО,
  distribution of profit), the manager's signature or КЕП.
- **Out:** signed ГФО, filing with the Registry Agency (Агенция по вписванията), the owners' decision.
- **Basis and deadline:** ЗСч чл. 38, ал. 1: traders publish **by 30 September** of the next year through the
  Commercial Register; non-profit entities by 30 September in their register; others online by 30 September.
  ЗСч чл. 38, ал. 9, т. 2: an enterprise with no activity publishes a declaration **by 30 June**. Sole traders not
  subject to audit are exempt from publication (ал. 9, т. 1). Source: consolidated text at kik-info.com (version
  ДВ бр. 113 of 16.12.2026), not read in the State Gazette `[verify on dv.parliament.bg]`. Fine for not publishing:
  ЗСч чл. 74 `[verify amount]`.
- **Note for the product:** fixed in BG/2026 2026.0.22 and BG/2025 2025.1.3: `financial_statements_publication` is
  30 September; only `no_activity_declaration` is 30 June.

### 6. Corporate tax return (ЗКПО)

- **Work:** tax adjustments to the accounting result, the annual return (ГДД по чл. 92), payment, advance instalments
  and their declaration, withholding tax on payments abroad and on dividends.
- **From the client:** the closed books, the ГФО, owners' decisions on dividends, contracts with foreign parties.
- **Out:** annual return with the annual activity report for the NSI attached, payment order, advance-instalment
  declaration, withholding-tax declarations.
- **Basis and deadlines (all confirmed in ЗКПО):** rate 10% (чл. 20). Annual return **1 March to 30 June** of Y+1
  (чл. 92, ал. 2), filed together with the annual activity report (чл. 92, ал. 3). Tax paid by **30 June** (чл. 93).
  Advance instalments declared 1 March to 15 April (чл. 87а); monthly instalments for January to March by 15 April,
  April to November by the 15th of the same month, December by 1 December (чл. 90, ал. 1); quarterly instalments for
  Q1 and Q2 by the 15th of the month after the quarter, Q3 by 1 December, none for Q4 (чл. 90, ал. 2); request to
  change the instalments by 15 November (чл. 88). Withholding tax (чл. 194, 195): declared by the end of the month after
  the quarter (чл. 201, ал. 1), dividend tax paid by the end of the month after the quarter of the distribution
  decision (чл. 202, ал. 1). Dividend tax rate 5% `[verify article]`.
- **Not 31 March:** the corporate return deadline is 30 June (changed by ДВ бр. 104 of 2020 from 1 January 2021).

### 7. NSI reports

- **Work:** the annual activity report (годишен отчет за дейността, ГОД) in the NSI system ИСБС; short-term
  statistical surveys when the NSI selects the enterprise (quarterly employment and wages, structural surveys)
  `[verify which and when]`.
- **From the client:** nothing new; the data come from the ledgers and payroll.
- **Out:** ГОД filed with КЕП in isbs.nsi.bg before the annual tax return is filed (NRA/NSI single entry point).
- **Basis and deadline:** Закон за статистиката чл. 20 `[verify]`; for companies the ГОД goes with the ЗКПО return,
  so by **30 June** (ЗКПО чл. 92, ал. 3, confirmed); sole traders with their ЗДДФЛ return by 30 June; persons with no
  tax return but a ГОД duty file in ИСБС or at an NSI office `[verify deadline]`. Sources: nra.bg / NSI joint notice
  as reported by kik-info.com ("Годишна отчетна дейност на предприятията 2025"); NSI reported 484 201 non-financial
  enterprises filed for 2025 (nsi.bg press release).

### 8. Intrastat and VIES

- **Work:** monthly Intrastat declarations (arrivals and dispatches) for companies above the threshold; VIES as in
  block 3.
- **From the client:** intra-EU invoices with commodity codes, weights, delivery terms.
- **Out:** Intrastat declaration in the NRA Intrastat system.
- **Basis and deadline:** Закон за статистиката на вътрешнообщностната търговия със стоки `[verify article]`;
  thresholds for 2026 set by NSI order РД-05-665/14.10.2025: arrivals €899 874, dispatches €1 150 407 (nra.bg,
  Intrastat page). Monthly declaration **by the 14th of the month after the reference period**; the first period
  after the obligation arises by the 20th (nra.bg).

### 9. NRA letters, checks and audits

- **Work:** read the NRA's secure-inbox messages for each client, answer requests for documents and explanations,
  represent the client in a check (проверка) or audit (ревизия), prepare objections and appeals.
- **From the client:** the documents requested, a power of attorney, explanations.
- **Out:** answer letters, document sets, objection to the audit report, appeal of the audit act.
- **Basis and deadlines (ДОПК, confirmed):** duty to give written explanations on request (чл. 56); audit lasts up to
  three months from service of the order (чл. 114, ал. 1); objection to the audit report within **14 days** (чл. 117,
  ал. 5); appeal of the audit act within **14 days** (чл. 152, ал. 1); NRA notice of mismatches in a return (чл. 103).
  The time given in a request letter is set in the letter itself.

### 10. Registrations and changes

- **Work:** company formation and changes in the Commercial Register (manager, address, capital, owners); VAT
  registration and deregistration; registration of sole traders and the self-insured; БУЛСТАТ for non-traders;
  beneficial-owner data; КЕП and powers of attorney for filing.
- **From the client:** decisions, IDs, address documents, signatures.
- **Out:** applications to the Registry Agency and the NRA, updated registers.
- **Basis and deadlines:** ЗТРРЮЛНЦ (Commercial Register Act) for changes `[verify time limit]`; ЗДДС чл. 96 and
  the registration application rules `[verify time limit]`; КСО registration of the self-insured `[verify]`;
  ЗМИП for beneficial owners `[verify]`. Not encoded in the product.

## Compliance calendar (tax year Y, statutory dates)

Every month: **14th** VAT return, VIES and payment; Intrastat. **15th** monthly corporate advance (April to November).
**25th** Declarations 1 and 6, contributions, employment tax withheld.

| Month     | Dates                                                                                                                                                                                                             |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| January   | 10 Jan personal filing opens; 31 Jan employer annual reconciliation (ЗДДФЛ чл. 49); 31 Jan Q4 withholding-tax declaration (ЗКПО чл. 201)                                                                          |
| February  | 25 Feb tax under ЗДДФЛ чл. 49, ал. 5 with Declaration 6; 28 Feb annual справки ЗДДФЛ чл. 73, ал. 1 and 6                                                                                                          |
| March     | 1 Mar corporate and sole-trader return window opens; 1 Mar to 15 Apr advance-instalment declaration (ЗКПО чл. 87а); 31 Mar personal 5% discount                                                                   |
| April     | 15 Apr monthly advances Jan to Mar, Q1 quarterly advance; 30 Apr personal returns, Declaration 6 of the self-insured, Q1 Art. 55 declarations and Q1 withholding-tax declaration; local taxes discount `[verify]` |
| May       | 15 May monthly advance                                                                                                                                                                                            |
| June      | 30 Jun corporate return and payment with the ГОД; sole-trader return; no-activity declaration (ЗСч чл. 38, ал. 9); first local-tax instalment `[verify]`                                                          |
| July      | 15 Jul Q2 quarterly advance; 31 Jul Q2 Art. 55 and withholding-tax declarations                                                                                                                                   |
| August    | monthly items only                                                                                                                                                                                                |
| September | 30 Sep ГФО publication (ЗСч чл. 38, ал. 1); personal return correction limit (ЗДДФЛ чл. 53, ал. 2 `[verify]`)                                                                                                     |
| October   | 31 Oct Q3 Art. 55 and withholding-tax declarations; second local-tax instalment `[verify]`                                                                                                                        |
| November  | 15 Nov request to change advance instalments (ЗКПО чл. 88)                                                                                                                                                        |
| December  | 1 Dec December monthly advance and Q3 quarterly advance (ЗКПО чл. 90); year-end inventory and engagement renewals                                                                                                 |

Local taxes (ЗМДТ: property and vehicle tax, two instalments by 30 June and 31 October, 5% discount when paid in
full by 30 April) are `[verify]`: the act was not read.

## Who does what in a firm

| Firm person                                   | Typical work                                                                                                                         | Product firm role | Holds (catalogue `firmRoles`)                                                                                                                                                                                                      | Does not hold                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Partner (управител, chief accountant)         | Signs engagements, approves high-risk AML files, reviews and signs returns and ГФО, credits invoices, approves time, manages members | `partner`         | everything below plus `firm.manage`, `firm.members.manage`, `client.assign`, `client.offboard`, `client.restricted.read`, `aml.approve`, `invoice.issue`, `invoice.credit`, `time.approve`, `automation.manage`, `audit.read.firm` | —                                                                       |
| Accountant (счетоводител, payroll specialist) | Books, VAT, payroll, returns; reviews juniors; files with the NRA; talks to clients                                                  | `accountant`      | `client.write`, `proposal.write`, `poa.write`, `job.write`, `job.review`, `job.file`, `aml.write`, `mail.send`, `triage.manage`, `report.read`                                                                                     | firm settings, AML approval, invoicing, time approval                   |
| Assistant (младши счетоводител, operator)     | Collects documents, enters invoices, chases clients, keeps tasks moving, books meetings                                              | `assistant`       | `job.write`, `meeting.write`, `aml.write`, `mail.send`, `triage.manage`, `invoice.read`                                                                                                                                            | `job.review`, `job.file`, `client.write`, proposals, powers of attorney |
| Reception (front office)                      | Phone, shared inbox triage, meetings, receiving paper documents                                                                      | `reception`       | `client.read`, `job.read`, `meeting.write`, `mail.read`, `mail.send`, `triage.manage`, `comment.write`                                                                                                                             | AML, invoices, job changes                                              |
| Auditor, owner's observer                     | Reads only                                                                                                                           | `read-only`       | `client.read`, `job.read`, `invoice.read`, `report.read`                                                                                                                                                                           | any change                                                              |

Source of the bundles: [contracts/permissions/catalogue.yaml](../../../../contracts/permissions/catalogue.yaml)
(`firmRoles`). Workflow guards on top: a reviewer differs from the preparer (work-service), the AML preparer never
approves (compliance-service), a timesheet is never approved by its own member. Payroll specialist and chief
accountant are job titles, not separate product roles.

## Keeping documents: retention periods (AF11)

How long a practice keeps the documents of its clients decides when the document store may destroy a file. The
machine-readable rules are `services/document-service/src/docscan/firmretention/rules/BG/v2.yaml` (one entry per
file kind: `years` after the end of the file's year, the legal basis, `verify`). **Every period below is `[verify]`:** the
primary texts (lex.bg, minfin.bg) could not be read on 2026-12-18, only secondary summaries. In December 2026 the 50 and 11 year rules and the
5 years for other files were compared with the acts on lex.bg; counsel has not confirmed them.

| What                                                        | Period                                                                                                                                                                                   | Basis                    | Source read                                                                                    |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------- |
| Payroll sheets (ведомости за заплати)                       | 50 years                                                                                                                                                                                 | ЗСч чл. 12, ал. 1        | trudipravo.bg article on keeping accounting information; NAP opinion as quoted by kik-info.com |
| Accounting registers and financial statements               | 10 years                                                                                                                                                                                 | ЗСч чл. 12, ал. 1, т. 2  | same                                                                                           |
| Documents for tax and social insurance control              | 5 years after the limitation period of the obligation ends (ДОПК чл. 171: 5 years from 1 January of the year after the due date), so for a year-Y obligation until 31 December of Y + 11 | ДОПК чл. 38, ал. 1, т. 3 | trudipravo.bg (worked example: 2022 documents, until 31.12.2033)                               |
| Tax documents (invoices, debit and credit notes, protocols) | original form, 5 years after the limitation period                                                                                                                                       | ЗДДС чл. 121, ал. 1      | trudipravo.bg                                                                                  |
| Other accounting information carriers                       | 3 years; for tax and insurance control 5 years (ДОПК), which governs                                                                                                                                                                                  | ЗСч чл. 12, ал. 1, т. 3; ДОПК чл. 38, ал. 1, т. 4 | lex.bg, December 2026 |
| Destruction                                                 | only when the period has run **and** the documents are not subject to transfer to the National Archive Fund or the NOI                                                                   | ЗСч чл. 13               | same                                                                                           |

The period of ЗСч counts from 1 January of the reporting period after the one the document belongs to, so a document of
year Y with a 10-year rule is kept until 31 December of Y + 10. Where ЗСч and ДОПК both apply the longer governs (11 years
for invoices, bank statements, NRA letters, filings and contracts). Not read and therefore not modelled: real-estate VAT
adjustment records (ЗДДС чл. 79а, 20 years or more), personnel files (Наредба), electronic-signature
or archive rules. AML evidence (ЗМИП) follows its AML file, not a kind (document-service SKILL, "Held evidence"). The kinds of the store map as: `payroll` 50; `sales_invoices`, `purchase_invoices`, `bank_statements`,
`contracts`, `nra_letters`, `filings` 11; `other` 5 (ДОПК чл. 38, ал. 1, т. 4: a file of 2026 until 31.12.2031); a file without a kind (to sort) has no rule and is not held.
Product rule (a decision, not law): a binned file is purged after 30 days; while its period runs it is archived instead of
deleted.

## What the product covers today

| Service                                                                                    | Covered                                                                                                                                                                                                  | Where                                                                            | Not covered                                                               |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Personal returns                                                                           | Interview, engine, form 2001, PDF, client approval, filing record                                                                                                                                        | tax-engine, filing-service, document-service; firm jobs in work-service          | Direct submission to the NRA (submission-service is design only)          |
| All services: engagements, proposals, powers of attorney, КЕП register, intake             | Yes                                                                                                                                                                                                      | practice-service (`/firm/engagements`, `/firm/registers`, `/firm/intake`)        | —                                                                         |
| All services: jobs, checklists, deadlines, document requests, approvals, time, automations | Yes; deadline generation behind `firm.deadline_generation`, reminders behind `firm.deadline_reminders`                                                                                                   | work-service (`/firm/pipelines`, `/firm/calendar`, `/firm/time`)                 | -                                                                         |
| Bookkeeping                                                                                | Yes, behind `firm.bookkeeping`: accounts, journal, proposed entries, bank matching, fixed assets, month and year close                                                                                   | accounting-service (`/firm/books`)                                               | Accounts and posting rules are `[verify]`; no files                       |
| VAT and VIES                                                                               | Yes, behind `firm.accounting`: ledgers, checks, return, VIES, approval, files                                                                                                                            | accounting-service, tax-engine (`/firm/vat`)                                     | Direct submission to the NRA                                              |
| Payroll, Declarations 1 and 6                                                              | Yes, behind `firm.payroll`: people, contracts, absences, month, payslips, declarations as checked data                                                                                                   | accounting-service, tax-engine (`/firm/payroll`)                                 | Declaration files for the NRA                                             |
| ГФО and publication                                                                        | Deadline record (`financial_statements_publication`, 30 September), no-activity declaration                                                                                                              | tax-engine pack                                                                  | Statements, Registry Agency filing                                        |
| Corporate return                                                                           | Yes, behind `firm.corporate_tax`: a stored tax year with figures (also from the books), adjustments, assets, losses, tax on expenses, instalments and dividends, approved and printed as a working paper | accounting-service, tax-engine (client's Accounting tab, `/firm/corporate/<id>`) | Return file                                                               |
| NSI, Intrastat                                                                             | Catalogue services with checklists and deadlines                                                                                                                                                         | libs/service-catalogue, work-service                                             | The reports themselves                                                    |
| NRA letters and audits                                                                     | Letter record with drafting and approval                                                                                                                                                                 | work-service `nra_letter` (`/firm/nra`)                                          | Reading the NRA inbox                                                     |
| Registrations                                                                              | Yes, behind `firm.registrations`: moves, term, fee, follow-up jobs                                                                                                                                       | work-service                                                                     | Filing in the registers                                                   |
| AML (ЗМИП)                                                                                 | Files, checks, rating, approval                                                                                                                                                                          | compliance-service (`/firm/aml`)                                                 | Rules are placeholders `[verify]`                                         |
| Document store                                                                             | Per client, entity, year and kind; by month; new since my last visit; versions; download; restore and a purge of the bin after 30 days that respects retention (flags `firm.files`, `firm.bin_purge`)    | document-service (`/firm/documents`)                                             | Rules are `[verify]` (above); no automatic destruction when a period ends |
| Client mail and chat                                                                       | Yes                                                                                                                                                                                                      | conversation-service (`/firm/inbox`)                                             | —                                                                         |
| Invoicing the firm's fees                                                                  | Yes                                                                                                                                                                                                      | billing-service (`/firm/billing`)                                                | —                                                                         |
| Workload and reports                                                                       | Yes                                                                                                                                                                                                      | insights-service (`/firm`, `/firm/reports`)                                      | —                                                                         |

## Sources

- lex.bg consolidated texts read 2026-12-18: ЗКПО (https://lex.bg/laws/ldoc/2135540562), ЗДДС
  (https://lex.bg/laws/ldoc/2135533201), ЗДДФЛ (https://lex.bg/laws/ldoc/2135538631), КСО
  (https://lex.bg/laws/ldoc/1597824512), ДОПК (https://lex.bg/laws/ldoc/2135514513).
- ЗСч consolidated text: https://kik-info.com/normativna-baza/zakoni/zsch/ (secondary).
- Retention periods (AF11), read 2026-12-18, secondary only: https://trudipravo.bg/izbrani-statii/sahranyavane-na-schetovodnata-informatziya-pri-spazvane-na-prilozhimoto-zakonodatelstvo/
  and the NAP opinion summary https://kik-info.com/stanovishta-na-nap/8d30b8f77ec2bae866ac9a83698223d7 (quoted in short;
  the full text is behind a subscription). minfin.bg's ЗСч PDF answered 403.
- Declarations 1 and 6 deadlines, Наредба Н-13: https://kik-info.com/trz/naruchnik-osiguriavane/v/2026/FISH-IV.I.3.php
  (secondary).
- Intrastat thresholds and deadline: https://nra.bg/wps/portal/nra/intrastat/intrastat
- Annual activity reports 2025: https://kik-info.com/novini/nap/Godishna-otchetna-deynost-na-predpriyatiyata-2025.15164.php
  and https://www.nsi.bg/en/press-release/deinost-na-nefinansovite-predpriyatiya-9128
- Corporate return form in euro (ДВ бр. 22/2026) and €51 130 VAT threshold: NRA notices as summarised by
  innovires.com and kik-info.com (secondary; the ЗДДС text confirms €51 130).
