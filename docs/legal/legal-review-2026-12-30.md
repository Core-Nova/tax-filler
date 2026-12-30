# Internal legal review of the documents and the logic (30 December 2026)

> **Engineering-side legal reference, not legal advice.** The documents and the rules in the code were compared with the text of the acts. This does not replace the review and sign-off by a qualified Bulgarian lawyer (to-do V21), and tax points marked for an accountant need an accountant's answer. No personal data appears here.

It continues the [review of 20 December](legal-review-2026-12.md), which corrected the wording of the documents and left tax law out. Much was built after it, so this review asks two questions: do the documents still describe the product, and does the logic follow the law.

## 1. Scope and method

Five areas were read separately, and most serious findings were then checked a second time against the act and the code before anything was changed.

| Area                                                                  | Prefix | Findings: must / should / note |
| --------------------------------------------------------------------- | ------ | ------------------------------ |
| Contracts with users, consumer law, e-commerce, anti-money-laundering | L1     | 15 / 8 / 4                     |
| Data protection, cookies, electronic communications                   | L2     | 6 / 12 / 3                     |
| Personal income tax, returns for 2025 and 2026                        | L3     | 11 / 6 / 7                     |
| Payroll, insurance, deadlines, 2026 and 2027                          | L4     | 6 / 6 / 6                      |
| VAT, company tax, accounting, invoices                                | L5     | 8 / 13 / 9                     |

Severity: **must** = unlawful, harmful or a wrong amount that somebody would rely on; **should** = fix before the feature is used by real people; **note** = information.

Acts read on [lex.bg](https://lex.bg) on 30 December 2026: ЗЗП, ЗЕТ, ЗЕС, ЗЗД, ГПК, ЗЕДЕУУ, ЗЗЛД, ЗМИП, ДОПК, ЗДДФЛ, КСО, КТ, ЗЗО, ЗДДС, ЗКПО, ЗСч, ЗМДТ; the GDPR through the EU Publications Office.

What was read only through a secondary source, so it stays open for confirmation: the State Gazette issues of 2026 (a private reprint), the State Budget Acts and the euro act, ППЗМИП, the 2026 wording of ЗКПО where lex.bg already shows 2027. The NRA site refuses automated reading, so its forms, file specifications and instructions were not compared. No form edition for 2026 was read.

## 2. Corrected in the documents

- **Terms of service:** the two ways to refuse a change and the full month for it (L1-06); no more keeping of unused prepaid money after a breach (L1-08); clients who use a firm's portal are covered (L1-19); the statutory withdrawal form (L1-21); what full performance of a plan means (L1-05); what the service does when it cannot handle a case (L3-10); currency of a 2025 return (L3-16); descriptions of features that are built (L1-18).
- **Privacy notice:** the statement that every ЕГН is encrypted per field was untrue and is corrected (L2-05); recognised text, phone, sign-up through a firm, support, paid plans and server error reports are described (L2-02, L2-17); what the export lacks (L2-06), when deletion is refused and what stays (L2-07); invoices are kept 10 years (L2-13); ЗЕС чл. 261 on marketing (L2-15).
- **Data processing addendum and accountant terms:** employees, payroll, books and bank data (L2-10); retention of anti-money-laundering files (L1-11). Drafting notes name what is not built (L1-15, L2-01).
- **[Impact assessment](dpia-draft.md)** and [data-subject requests](../operations/data-subject-requests.md): bookkeeping and payroll added, state of the health-data consent corrected (L2-11, L2-18).

## 3. Corrected in the code

- **Annual return:** L3-01 to L3-05, L3-07 to L3-11, L3-13 to L3-19, L3-21, L3-23. L3-06 (employed and self-insured in one year) is partly solved: the figure is marked as an estimate. L3-13 and L3-14 change texts only.
- **Payroll and deadlines:** L4-01, L4-02, L4-03 (occupational fund), L4-04 (warning), L4-05, L4-06, L4-08 to L4-15.
- **VAT and company tax:** L5-01 to L5-06 (L5-05 as a warning), L5-08, L5-13 to L5-16, L5-21.
- **Health data:** withdrawal also cleans abandoned returns and prepared copies, and papers known to prove a disability (L2-04); a deleted draft takes its prepared copy with it (L2-09).
- **Consumers:** the order button names the obligation to pay (L1-01); the withdrawal statement and its receipt are complete (L1-04); every change of the terms is announced, in the app too, and nobody is asked to accept before the month to object has passed (L1-06, L1-07, L1-20).
- **Anti-money-laundering:** a politically exposed person is always high risk (L1-10); a partner can keep a file longer or hold it (L1-11); earlier reviews are kept (L1-12, the part in compliance-service).

## 4. Open: must be built before the feature is switched on

| Id                         | What                                                                                                                                                                                                                                                                                            | Before                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| L1-02, L1-03, L1-05, L1-09 | Paid plans: description, final price with VAT and trader details at the button and in the confirmation; a plan states what its full performance is (today any prepared return ends the right of withdrawal of every plan); ending the contract apart from deleting the account, with the refund | the first paid plan (`billing.withdrawal`)      |
| L1-12                      | Evidence files of an anti-money-laundering file are held until it is deleted, and deleted with it                                                                                                                                                                                               | `firm.compliance` with real clients             |
| L1-13                      | Consumer information, withdrawal and confirmation when a private person accepts a firm's proposal                                                                                                                                                                                               | proposals to private clients                    |
| L1-14                      | The full text of a power of attorney is shown before it is signed                                                                                                                                                                                                                               | powers of attorney in the portal                |
| L1-15                      | A firm sees and accepts the accountant terms and the addendum                                                                                                                                                                                                                                   | the first firm                                  |
| L1-16, L1-17, L1-23        | No work before the anti-money-laundering check; the firm's legal details on its public page; deletion of files of people who never became clients                                                                                                                                               | the first firm                                  |
| L2-01                      | Deletion of a whole firm or client group in every service                                                                                                                                                                                                                                       | the first firm                                  |
| L2-06, L2-08, L2-14        | A complete export; deleting one draft; deleting accounts that never confirmed their e-mail                                                                                                                                                                                                      | launch                                          |
| L2-16                      | The firm's own privacy information on its sign-up page                                                                                                                                                                                                                                          | `portal.public_page`                            |
| L3-06                      | Insurable income from employment by month                                                                                                                                                                                                                                                       | nothing blocks; until then an accountant checks |
| L5-07, L5-17 to L5-20      | Firm invoices: euro for every document issued from 2026, parties and ground for no VAT, tax event date, credit notes for paid invoices and in part; "other" client files kept 5 years, not 3                                                                                                    | invoices and retention for firms                |
| L5-10                      | Reverse charge for waste and grain: the row of the received invoice and the seller's side                                                                                                                                                                                                       | clients who trade in them                       |

## 5. Decisions

### For the lawyer (with V21, V24 and V36)

1. How long a contract runs on the old terms after a consumer objects, and whether the operator may then end it (L1-06).
2. Whether the values of an employer's certificate that show a disability relief need the health-data consent. Row 7, the person's own reduced capacity, is new next to V36 (L2-03).
3. The wording of the health-data consent: the controller's name, a child's data, and that an accountant with access sees the answer (L2-12).
4. The list of high-risk countries and who counts as senior management in a small firm (L1-10); whether a hold needs a maximum (L1-11); when the period starts for somebody who never became a client (L1-23).
5. The form a power of attorney needs before the NRA (L1-14).
6. Legal bases for portal users and accountant profiles, and whether the operator is a sub-processor for payroll (L2-02, L2-10).
7. Whether the operator's invoices are "documents for tax control" (L2-13).

### For an accountant

1. Which home is exempt when several meet the same condition (L3-02).
2. How the remainder of the children's relief passes to the other parent (L3-14).
3. Farming together with another activity (L3-04), and whether the minimum insurable income applies in a month with employment (L3-06).
4. Regular social expenses and the minimum insurable income (L4-01); the 3 extra pension points of civil servants in category I or II from August to December 2026 (L4-03).
5. How a VAT credit under чл. 92, ал. 1, т. 5 is presented (L5-01); the month of the protocol for an acquisition (L5-09); 9 % on self-charged VAT (L5-11).

### For the owner

1. What a paid plan includes, its price and VAT status, and the refund when a contract ends early (L1-02, L1-05, L1-09).
2. Whether children's reliefs reduce the quarterly advance tax in the calculator, as the law allows for 2026 (L3-11), and whether contributions paid directly and through the employer are added up (L3-12).
3. Whether the 2027 tax on excess profits (L4-07) and cash accounting for VAT (L5-12) are in scope, or named as not covered.
4. The contact address in section 1.1 of the terms: e-mails and screens send people there, and it is still a placeholder.

## 6. What this review did not do

- Only a part of the medium and minor findings was checked a second time.
- Automation rules, chat, booking, direct debit and most notice texts were only skimmed.
- Excise, Intrastat limits, Наредба Н-18, farmers' registration and garnishment limits were not checked.
- Nothing was checked in a deployed environment.
