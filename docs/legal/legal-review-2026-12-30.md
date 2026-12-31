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
- **Data processing addendum and accountant terms:** employees, payroll, books and bank data (L2-10); retention of anti-money-laundering files (L1-11). Drafting notes name what is not built (L1-15). The deletion of a firm or a client (7.2, 10.1 to 10.3) is described as built (L2-01).
- **[Impact assessment](dpia-draft.md)** and [data-subject requests](../operations/data-subject-requests.md): bookkeeping and payroll added, state of the health-data consent corrected (L2-11, L2-18).

## 3. Corrected in the code

- **Annual return:** L3-01 to L3-05, L3-07 to L3-11, L3-13 to L3-19, L3-21, L3-23. L3-06 (employed and self-insured in one year): the insurable income from employment is asked by month; without it the figure stays marked as an estimate. L3-13 and L3-14 change texts only.
- **Payroll and deadlines:** L4-01, L4-02, L4-03 (occupational fund), L4-04 (warning), L4-05, L4-06, L4-08 to L4-15.
- **VAT and company tax:** L5-01 to L5-06 (L5-05 as a warning), L5-08, L5-10, L5-13 to L5-16, L5-21.
- **Health data:** withdrawal also cleans abandoned returns and prepared copies, and papers known to prove a disability (L2-04); a deleted draft takes its prepared copy with it (L2-09).
- **Consumers:** the order button names the obligation to pay (L1-01); the withdrawal statement and its receipt are complete (L1-04); every change of the terms is announced, in the app too, and nobody is asked to accept before the month to object has passed (L1-06, L1-07, L1-20).
- **Anti-money-laundering:** a politically exposed person is always high risk (L1-10); a partner can keep a file longer or hold it (L1-11); earlier reviews are kept and superseded owners and documents are marked, not removed (L1-12).

Built after the review (items V42 to V52). "Screens to follow" means that the server part is committed and the screens are not yet:

- **L1-02:** a paid plan says what it includes, its final price with VAT, how it ends and who sells it, or the service does not start.
- **L1-03:** the full confirmation is stored with the purchase and can be read; the e-mail links to it.
- **L1-05:** a plan for a period is performed when the period ends, a plan for one return when that return is prepared.
- **L1-09:** a plan can be ended apart from deleting the account, with its refund, and a deleted account keeps what an owed refund and the books need.
- **L1-12:** evidence of an anti-money-laundering file is held until that file is deleted, then deleted with it.
- **L1-13:** a proposal to a private person carries the consumer information, the early-start statements, online withdrawal and a confirmation.
- **L1-14:** a power of attorney is approved on its full text, with a copy and withdrawal; it is an approval, not yet a signature for the NRA.
- **L1-15:** a firm or accountant profile is created only with its contract documents accepted.
- **L1-16:** with `firm.aml_required` on, no proposal is sent and no engagement or job starts without a clearance.
- **L1-17, L2-16:** a public page opens only with the firm's legal details and privacy information and shows fees with VAT.
- **L1-23:** a file rejected for a prospect, or of a prospect closed as lost, has an end of retention.
- **L2-01:** a partner can have the whole firm or one client group deleted: a second partner confirms, a waiting time runs, every service answers first and confirms afterwards, with a record per service (`firm.data_erasure`, off; [ADR 0007](../adr/0007-deletion-of-a-firm-and-of-a-client-group.md)). Screens to follow. Open before it is switched on: the waiting times and the period of backups (owner), keeping sealed anti-money-laundering files after a firm left (counsel, addendum 10.2a), and a tool that repeats deletions after a restore.
- **L2-08:** a person can delete one own draft (`privacy.draft_delete`, off).
- **L2-14:** accounts that never confirmed their address are deleted by a job (`privacy.unconfirmed_purge`, off).
- **L2-06:** the export adds the Google link, the accountant profile, access given, acceptances, case history, document requests, support messages and paid plans.
- **L5-07, L5-18 to L5-20:** firm invoices take the currency of their issue date and carry both parties, a ground for no VAT and the tax event date; credit notes for paid invoices and in part, and debit notes.
- **L5-17:** "other" client files are kept 5 years.

All of it stays behind its feature's flag where there is one, and no flag was switched on.

## 4. Open: must be built before the feature is switched on

| Id         | What                                                                                                                                      | Before               |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| L1-15      | A screen that creates a firm, with both documents to accept; today a firm is made only through the service                                | the first firm       |
| L1-17      | The platform operator's legal details on the public page of a firm: the page links to the terms, whose section 1.1 is still a placeholder | `portal.public_page` |
| V42 to V50 | A run of the new screens in a deployed environment; they were tested without one                                                          | each feature         |

## 5. Decisions

### For the lawyer (with V21, V24 and V36)

1. How long a contract runs on the old terms after a consumer objects, and whether the operator may then end it (L1-06).
2. Whether the values of an employer's certificate that show a disability relief need the health-data consent. Row 7, the person's own reduced capacity, is new next to V36 (L2-03).
3. The wording of the health-data consent: the controller's name, a child's data, and that an accountant with access sees the answer (L2-12).
4. The list of high-risk countries and who counts as senior management in a small firm (L1-10); whether a hold needs a maximum (L1-11); when the period starts for somebody who never became a client (L1-23).
5. The form a power of attorney needs before the NRA (L1-14).
6. Legal bases for portal users and accountant profiles, and whether the operator is a sub-processor for payroll (L2-02, L2-10).
7. Whether the operator's invoices are "documents for tax control" (L2-13).
8. How long the records of paid plans stay after an account is deleted (L1-09; the owner sets it within the answer).
9. Whether an e-mail that links to the stored confirmation is a durable medium, for paid plans and for a firm's contract with a private person (L1-03, L1-13).
10. Whether a client group of kind family is a consumer when it accepts a proposal; today only kind person is treated as one (L1-13).
11. Which legal details of the platform operator a firm's public page must show beside the firm's (L1-17).

### For an accountant

1. Which home is exempt when several meet the same condition (L3-02).
2. How the remainder of the children's relief passes to the other parent (L3-14).
3. Farming together with another activity (L3-04), and whether the minimum insurable income applies in a month with employment (L3-06; the rule packs hold a provisional answer, marked [verify]).
4. Regular social expenses and the minimum insurable income (L4-01); the 3 extra pension points of civil servants in category I or II from August to December 2026 (L4-03).
5. How a VAT credit under чл. 92, ал. 1, т. 5 is presented (L5-01); the month of the protocol for an acquisition (L5-09); 9 % on self-charged VAT (L5-11).

### For the owner

1. What a paid plan includes, its price and VAT status, and the refund when a contract ends early (L1-02, L1-05, L1-09).
2. Whether children's reliefs reduce the quarterly advance tax in the calculator, as the law allows for 2026 (L3-11), and whether contributions paid directly and through the employer are added up (L3-12).
3. Whether the 2027 tax on excess profits (L4-07) and cash accounting for VAT (L5-12) are in scope, or named as not covered.
4. The contact address in section 1.1 of the terms: e-mails and screens send people there, and it is still a placeholder.
5. The refund rule of each kind of plan when its contract is ended. The proposal built: the unused days of a term; for one return the whole price until it is prepared, then nothing (L1-09).
6. Whether 30 days is the period after which an account with an unconfirmed address is deleted (L2-14).
7. How the platform operator is named on a firm's public page, with the details the lawyer asks for (L1-17).

## 6. What this review did not do

- Only a part of the medium and minor findings was checked a second time.
- Automation rules, chat, booking, direct debit and most notice texts were only skimmed.
- Excise, Intrastat limits, Наредба Н-18, farmers' registration and garnishment limits were not checked.
- Nothing was checked in a deployed environment.
