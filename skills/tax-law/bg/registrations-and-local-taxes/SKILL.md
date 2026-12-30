---
name: bg-registrations-and-local-taxes
description: Bulgarian registrations and local taxes for an accounting firm — starting, changing and closing an ЕООД, ООД, ЕТ, freelancer, branch or association, Registry Agency application forms with documents, fees and time limits, beneficial owners, liquidation, КЕП, ПИК and access for the firm at the NRA, NRA certificates, property, vehicle, waste, patent, tourist and acquisition tax (ЗМДТ), labour inspectorate, GDPR and other periodic reports (БНБ, excise, packaging, DAC7). Use when building registration jobs, certificate requests, local-tax reminders or their deadline rows.
---

# Registrations, certificates and local taxes

**Status:** engineering reference, not legal advice. Read on 27 December 2026. Anything not confirmed in a primary source is marked
`[verify]` and must be checked before a rule ships.

Amounts printed in leva in the act are converted at 1 EUR = 1.95583 BGN and shown with the original. Texts "from 2027" come from
ДВ бр. 110/2026 and are in force from 1 January 2027. Power-of-attorney records in the product: skill `bg-authorities`. Corporate tax and
accounts: skill `bg-corporate-tax-and-accounts`.

## Which register

| Client                                                                | Register                                                      | Form                        | Term                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------- | ------------------------------------ |
| Sole trader (ЕТ)                                                      | Commercial Register                                           | А1                          | starts to exist as ЕТ with the entry |
| ЕООД, ООД                                                             | Commercial Register                                           | А4                          | company exists from the entry        |
| ЕАД, АД                                                               | Commercial Register, electronic only (ЗТРРЮЛНЦ чл. 17, ал. 2) | А5                          | same                                 |
| Branch of a Bulgarian trader                                          | Commercial Register                                           | Б2                          | 7 days                               |
| Branch of a foreign trader                                            | Commercial Register                                           | А8                          | 7 days                               |
| Association / foundation                                              | Register of ЮЛНЦ                                              | А15 / А16                   | exists from the entry                |
| Freelancer, craftsman (свободна професия)                             | БУЛСТАТ                                                       | application under ЗРБ чл. 9 | **7 days** from the start (чл. 12)   |
| Civil partnership (ДЗЗД), foreign employer, foreign owner of property | БУЛСТАТ                                                       | same                        | 7 days                               |

A company or ЕТ is registered at the NRA **automatically** from the registers (ДОПК чл. 82). Separate steps that stay: VAT
registration (VAT skill), the declaration of the insured self-employed person (ОКД-5, payroll and social security skills), employer
duties, local-tax declarations, a cash register.

## Registry Agency forms (Наредба № 1 of 14 February 2007)

| Form       | Use                                   | Form          | Use                                        |
| ---------- | ------------------------------------- | ------------- | ------------------------------------------ |
| А1         | sole trader                           | Б6            | termination and liquidation                |
| А2, А3     | general, limited partnership          | **Б7**        | beneficial owners                          |
| **А4**     | ООД, ЕООД                             | В1            | transfer of an enterprise                  |
| А5, А6     | АД, КДА                               | В2-1 and next | reorganisation                             |
| А7         | cooperative                           | Г1            | publication of acts                        |
| А8         | branch of a foreign trader            | **Г2**        | annual statements and reports              |
| А15, А16   | association, foundation               | **Г3**        | declaration of no activity                 |
| А17, А18   | community centre, foreign ЮЛНЦ branch | Д1            | reserve a name                             |
| А19        | company with variable capital         | Е1            | certificate of legality                    |
| Б1, Б2     | procurator, branch                    | Ж1            | answer to instructions under чл. 22, ал. 5 |
| Б3, Б4, Б5 | pledges, attachment of a share        | З1            | data of the applicant                      |

ДВ бр. 98/2025 changes several forms (Б6, Б7, Г1, Е1) from the day the Agency's system supports them: check the current version at
filing.

### Common rules

- **Term:** 7 days from the event, unless a law says otherwise (ЗТРРЮЛНЦ чл. 6, ал. 2).
- **Fine for missing it:** 1 000–5 000 лв (€511.29–2 556.46), and **again every month** until it is filed (чл. 40). БУЛСТАТ: up to 1 000 лв
  for persons and 5 000 лв for entities; repeat 5 000–10 000 лв (ЗРБ чл. 45).
- **Who files (чл. 15):** the trader; a procurator; an advocate with an explicit power of attorney; another person with an explicit
  written power of attorney, when the applicant's signature is notarised. The **preparer** may file annual statements only, with a
  notarised power of attorney. An accountant therefore cannot file А4 in the firm's own name.
- **How:** form, declaration that the data is true, documents, and a second copy of articles without personal data (чл. 13).
- **Decision:** first registration of a trader by the end of the next working day (чл. 19, ал. 3); changes after three working days
  (ал. 2). БУЛСТАТ: next working day.
- **Deficiency:** the officer gives instructions (чл. 22, ал. 5); the answer goes with Ж1. Watch the case daily until the entry.

### State fees (Tariff of the Registry Agency, чл. 16а to 16в)

Leva amounts from the tariff text, euro from a secondary table `[verify against the current tariff]`. Electronic filing costs at most half of
the paper fee (ЗТРРЮЛНЦ чл. 12, ал. 2).

| Application                                          | Paper            | Electronic |
| ---------------------------------------------------- | ---------------- | ---------- |
| ЕТ, first registration                               | €15.34 (30 лв)   | €7.67      |
| ЕООД, ООД, first registration                        | €56.24 (110 лв)  | €28.12     |
| АД, first registration                               | €184.07 (360 лв) | €92.03     |
| Branch of a foreign trader                           | €173.84 (340 лв) | €86.92     |
| Association, foundation                              | €25.56 (50 лв)   | €12.78     |
| Change of capital, manager, address, owners          | €15.34 (30 лв)   | €7.67      |
| Other facts entered for the first time               | €20.45 (40 лв)   | €10.23     |
| Publication of other acts (Г1)                       | €20.45 (40 лв)   | €10.23     |
| Reserving a name (Д1)                                | €20.45 (40 лв)   | €10.23     |
| Annual statements (Г2), no-activity declaration (Г3) | none             | none       |

Fees belong in configuration with a date of validity, not in code. Notary fees are extra.

## Starting

### ЕООД and ООД (form А4)

Minimum capital is **€1**, a share at least 1 cent (ТЗ чл. 117). Before the entry all capital is paid; above the minimum, at least 70%
(чл. 119).

| Document                                           | Note                                                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Articles (учредителен акт) or partnership contract | standard texts exist as annexes 4 and 5 of the Наредба                                                   |
| Copy without personal data                         |                                                                                                          |
| Decision appointing the manager                    |                                                                                                          |
| Manager's consent with specimen signature          | **notarised** (ТЗ чл. 141, ал. 3)                                                                        |
| Manager's declaration under чл. 141, ал. 8 and 9   | not bankrupt, no managed company ended by unpaid insolvency in the last two years, no fuel-stock penalty |
| Proof of paid capital                              | bank document; contribution in kind needs three experts (чл. 72)                                         |
| Beneficial-owner declaration (Б7)                  | only when needed, see below                                                                              |
| Licence                                            | when the activity needs one                                                                              |
| Power of attorney, fee                             |                                                                                                          |

### Sole trader (А1)

Specimen signature; declaration under ТЗ чл. 57 and чл. 58; licence where needed; fee. A person can have one ЕТ. The owner is
liable with all property, and business income is taxed at 15%.

### Freelancer (БУЛСТАТ)

Application, proof of the activity (diploma, register entry, contract), fee; notarised explicit power of attorney when a representative files
(ЗРБ чл. 9, 11). Then the insurance declaration to the NRA within its own 7-day term (ОКД-5).

### Branch

Decision to open, manager's notarised consent with specimen, professional documents where a law asks (Наредба № 1, чл. 36). A
foreign trader adds proof of its existence and representation with translation `[verify list for А8]`.

### Association (А15)

Statute and its redacted copy; decision of founding with a signed list of founders; decisions choosing the managing body and the
representative; specimen signatures; data for legal-person founders (чл. 33п). At least three founders; for public-benefit status seven
natural or three legal persons (ЗЮЛНЦ чл. 19).

## Changing

| Change                      | Decision                                                                                                    | Form                | Special documents                                                                                                   |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Manager                     | general meeting or sole owner; notarised minutes unless the articles allow written form (ТЗ чл. 137, ал. 4) | А4                  | notarised consent of the new one; declaration under чл. 141                                                         |
| Manager resigns             | written notice; the company has **1 month** to file, after it the manager files alone (чл. 141, ал. 5)      | А4                  | the notice and proof of receipt                                                                                     |
| Address, name, activity     | more than 3/4 of the capital (чл. 137, ал. 3)                                                               | А4                  | new articles and redacted copy                                                                                      |
| Capital                     | all partners (чл. 137, ал. 3)                                                                               | А4, group "Capital" | bank document, experts, or balance sheet; for a decrease proof under чл. 150 and 151                                |
| New partner, sale of shares | more than 3/4; contract with **notarised signatures and content** (чл. 129)                                 | А4                  | request, decision, contract, declaration of no unpaid wages and contributions; new Б7 when the owner is not visible |
| Procurator                  | owner's decision                                                                                            | Б1                  | notarised authority and specimen                                                                                    |
| Sale of the enterprise      |                                                                                                             | В1                  | NRA certificate of notice under ДОПК чл. 77                                                                         |

- Changes of manager, capital and partners work from the entry, not from the decision (чл. 140, ал. 4).
- **From 2 April 2027** a sale of shares is entered only after the register checks with the NRA that the company and the seller have no
  enforceable public debts (чл. 129, ал. 2, ДВ бр. 69/2026). Add a debts check before the notary date.
- No manager for three months is a ground for the court to dissolve the company (чл. 155, т. 3).
- **Follow-up jobs after a change of manager or owner:** bank, КЕП, access at the NRA, notarised power of attorney for the accounts,
  insurance declaration of the person, beneficial owner, AML file of the firm.

### Capital in euro

The register converted capital by itself from 1 January 2026. The articles must be changed too; the term was extended from 12 to **36 months**,
to 31 December 2028 (ЗВЕРБ чл. 32, ал. 1, ДВ бр. 82/2026), without a state fee. The new articles go with the next filing for another reason. Read only in
secondary sources `[verify text, fines of чл. 59 and the later change in ДВ бр. 92/2026]`. Every older company client needs this, so keep
a flag "articles in euro".

## Beneficial owners (ЗМИП чл. 61 to 63а)

- Declaration under чл. 63, ал. 4 with form **Б7**, within 7 days of founding or change.
- **Not needed** when the owners are natural persons already entered as partners or sole owner. Sole traders are outside it.
- Needed when a company, a foreign entity, a nominee or an association stands in between. Without a representative who lives in Bulgaria the
  company also names a contact person, with notarised consent.
- Fine: 5 000 лв (€2 556.46), and again when it is still missing a month later (чл. 118, ал. 4, 5).
- The accounting firm is itself an obliged person (чл. 4, т. 13): it identifies clients and must report a mismatch between its data and
  the register (чл. 63а). Selling addresses or company formation as a business needs entry in a register of the Ministry of
  Justice (чл. 4, т. 16; чл. 9б); without it the fine is 5 000–75 000 лв (€2 556.46–38 346.89, чл. 116а).

**Check for code:** `needs_b7` = any direct owner that is not a natural person entered in the register, or a declared indirect controller.

## Closing

### Ordinary liquidation (ТЗ чл. 266 to 273)

1. Notice to the NRA and its certificate **before** the filing (ДОПК чл. 77, ал. 1); the certificate is a condition for the entry.
2. Decision to dissolve, liquidator and term; Б6 with the liquidator's notarised consent.
3. Invitation to creditors, published in the register (чл. 267). Property is divided not earlier than **6 months** after it
   (чл. 272).
4. Opening balance, collection and payment of debts, ending of labour contracts, VAT deregistration.
5. Payroll records go to the НОИ; its certificate is needed (КСО чл. 5, ал. 10).
6. Closing balance, report, declaration under чл. 273, ал. 1; А4 application for deletion.
7. Return for the last period and tax within **30 days** of deletion (ЗКПО чл. 162, 163); keep the documents 5 years or longer by type.

### Fast procedure (ТЗ чл. 274а)

For a company with no activity, no staff and no VAT registration for more than 12 months (or never), no public debts, no open NRA proceedings,
and not a defendant or debtor. One application with a declaration; the NRA answers the register within 30 days (ДОПК чл. 77б);
property may be divided **3 months** after the invitation. A good offer for dormant companies: the six conditions make a checklist.

### Sole trader and freelancer

ЕТ: deletion on А1 with the НОИ certificate (Наредба № 1, чл. 10, т. 3); return for the year in the normal term. Freelancer: deletion
in БУЛСТАТ and ending of the insurance, 7 days each.

### Insolvency, in outline

A debtor that is insolvent or over-indebted must petition the court within **30 days** (ТЗ чл. 626); the NRA is notified first (ДОПК
чл. 78). Small-company procedure, stabilisation and the manager's liability need a lawyer. Product: warn when equity is negative or public debts
are overdue, and give no legal conclusion.

## Access to the NRA for the firm

| Means                         | What                                                                                                                             | Form                                                                                         | Time, fee                                                                             | Source                        |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------- |
| КЕП of the client or the firm | signs returns and opens the portal; companies' returns are electronic only                                                       | provider's contract                                                                          | bought                                                                                | —                             |
| Authorising a КЕП holder      | the client gives the firm rights for chosen e-services and documents, full or partial, with a term and an option to re-authorise | **ОКд-203** application, **ОКд-286** notice, ОКд-201 generated by the system (2024 versions) | at once, free                                                                         | service 759                   |
| Withdrawing or changing it    |                                                                                                                                  | form 402                                                                                     | at once, free                                                                         | service 402                   |
| ПИК                           | 12-digit code for a person; not enough for corporate filings                                                                     | form 1498                                                                                    | at once, free; collected in person or with a **notarised explicit** power of attorney | service 1498                  |
| Ordinary power of attorney    | representation in proceedings                                                                                                    | written (ДОПК чл. 10, ал. 4)                                                                 |                                                                                       | notarised where a law says so |

Access starts only after the authorisation and the proof of authority (contract, power of attorney) reach an NRA office or the portal. After
taking on a client: check that access works, store the scope and the end date, and set a renewal 30 days before.

## Certificates from the NRA

| Certificate                             | Basis                                            | Form                                                                             | Term                                   | Who gets it                                                                                                       |
| --------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Debts or no debts                       | ДОПК чл. 87, ал. 6                               | "Искане за издаване на документи", ОКд-51 `[verify current number]`; service 560 | **7 days**; 14 at another office; free | the person; someone named before the NRA; holder of a notarised power of attorney; electronically (чл. 87, ал. 7) |
| Resident of Bulgaria under a tax treaty | ЗДДФЛ чл. 4, ЗКПО чл. 3; ДОПК чл. 88             | ОКд-273 `[verify version]`; service 2634                                         | **7 days**; 14 at another office; free | one request per country and per calendar year; the foreign form may be attached                                   |
| Tax registration, declared data, income | ДОПК чл. 88 to 90                                | same request `[verify]`                                                          | **7 days**; 14 at another office       | the person                                                                                                        |
| Applicable insurance law (A1)           | ДОПК чл. 88, ал. 2                               | payroll skill                                                                    | 30 days; 45 at another office          | employer or person                                                                                                |
| Insurance income                        | НОИ УП-2, УП-3 from the employer; УП-15 from НОИ | payroll skill                                                                    | 14 and 30 days `[verify]`              | the person                                                                                                        |

- The debts certificate shows debts due at its date. Debts that are deferred, secured or under acts not in force are left out. The law sets no
  validity; the receiver decides, often one month.
- Job rule: request at least 14 days before the client needs it; first check the account and pay small balances.

## Local taxes (ЗМДТ)

Municipal councils set rates within the law, so **rates are data per municipality and year**. The product should store amounts from the
municipality's notice, not compute them.

| Tax                      | Who                          | Basis and range                                                                                               | Pay                                       | Discount                                                                |
| ------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| Property                 | owner of buildings, plots    | companies: the **higher** of book value and tax valuation, homes by tax valuation (чл. 21); 0.1–4.5‰ (чл. 22) | 30 June, 31 October (чл. 28)              | 5% when the whole year is paid by 30 April; **for 2027 by 31 May 2027** |
| Waste fee                | same                         | council's basis and rates (чл. 62 to 71)                                                                      | dates of the council (чл. 69)             | council                                                                 |
| Vehicle                  | owner                        | power, age, eco class; from the police register (чл. 54)                                                      | 30 June, 31 October (чл. 60)              | 5% by 30 April                                                          |
| Patent                   | persons, ЕТ in listed trades | fixed amount per object (annex 4)                                                                             | 31 January, 30 April, 31 July, 31 October | 5% when all is paid by 31 January                                       |
| Tourist                  | accommodation providers      | 0.20–3.00 лв (€0.10–1.53) a night (чл. 61с)                                                                   | the 15th of the next month                | —                                                                       |
| Acquisition, for payment | buyer                        | 0.1–3% of the price or tax valuation                                                                          | at the transfer                           | —                                                                       |
| Acquisition, gift        | receiver                     | siblings and their children 0.4–0.8%; others 3.3–6.6%                                                         | at the transfer; movables within 2 months | —                                                                       |
| Taxi                     | licensed carrier             | 300–1 000 лв (€153.39–511.29) a car                                                                           | before the permit is received (чл. 61х)   | —                                                                       |

### Property tax and waste fee

- **Declaration within 2 months** of buying, building or changing (чл. 14). Companies also declare the book value (ал. 4): a purchase of
  a building or land in the ledger should create this job. Improvements that raise the book value count too.
- A property valued up to 1 680 лв (€858.97) is exempt (чл. 10, ал. 4). A main home of a person gets 50%, or 75% for a disabled owner (чл. 25).
- Bought after the payment dates: tax within 2 months.
- **By 31 October** a separate declaration can stop the waste-collection part for next year: property unused all year, or an own contractor
  (чл. 71, т. 2 and 3). A yearly offer to each client with empty premises.
- **2027 to 2029** (ДВ бр. 110/2026, ЗИД на ЗМДТ, § 14 to 19, read on 27 December 2026): the waste fee is set in the order of § 15, which takes the
  declaration of an unused property **until the end of the year before**; the same act moves the start of the new system from 2026 to 2029
  (§ 17). Which date a municipality applies `[verify]`: until then the pack keeps the earlier one, 31 October, marked `verify`.
- **Property tax for 2027** (same act, § 18): the notice comes by 30 April 2027 and the 5% discount holds for payment of the whole year by
  **31 May 2027**. The two instalments and the vehicle tax do not change.
- The waste fee by quantity ("the polluter pays") is in the law; its start was put off more than once `[verify current date]`.

### Vehicle tax

- No declaration for vehicles in the Bulgarian police register. Declare within 2 months (inherited: 6 months from the death, чл. 54, ал. 4 with чл. 32) when inherited, co-owned, with an owner without address
  here, or when claiming an exemption (чл. 54, ал. 3, 4).
- New vehicles: pay within 2 months, 1/12 for each month left. Electric cars are exempt (чл. 58, ал. 2).
- Unpaid tax blocks the yearly technical inspection (чл. 60, ал. 6).

### Patent tax

Who: persons, including ЕТ, with a listed activity (annex 4: hairdressers, small shops, cafés, rooms, repairs and others), turnover of the previous year up to
100 000 лв (€51 129.19) and **no VAT registration** (чл. 61з). Declaration by **31 January**, or before starting later in the year; changes within 7 days
(чл. 61н). When turnover passes the limit or VAT registration comes, the general regime applies and a declaration is due by the end of the
next month (ал. 4). Patent income is left out of the personal tax base, but the person still files the annual return (ЗДДФЛ чл. 50) and pays
insurance. Check yearly in December: turnover, VAT, activity still listed.

### Tourist tax

The municipality computes it from the unified tourist information system (ЕСТИ), so nights must be entered there daily `[verify Закон за туризма]`. Annual declaration by
31 January. When the year's tax is below 30% of full capacity the difference is due by 1 March (чл. 61с, ал. 4).

### Fines from 2027 (ДВ бр. 110/2026)

| Breach                           | Person  | Company, ЕТ | Article        |
| -------------------------------- | ------- | ----------- | -------------- |
| Property not or falsely declared | €10–400 | €500–3 000  | чл. 123, ал. 1 |
| False data for a lower fee       | €50–200 | €100–500    | чл. 123, ал. 3 |
| Waste-fee duties under чл. 67    | €10–400 | €100–3 000  | чл. 123, ал. 4 |
| Other breaches                   | €20–200 | €100–500    | чл. 127        |

Late payment brings interest, not a fine.

## Labour inspectorate and safety at work

An accounting firm often keeps these for small employers; the payroll skill holds contracts and declarations.

| Duty                                     | Rule                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Yearly declaration on working conditions | by **30 April** to the regional labour inspectorate; **not filed when nothing changed** (ЗЗБУТ чл. 15) |
| Risk assessment and measures             | every employer, and persons working alone (чл. 16)                                                     |
| Occupational health service              | contract with a registered service (чл. 25)                                                            |
| Instructions, training, records          | ordinances under the act `[verify list]`                                                               |

Fines (КТ чл. 413): employer 1 500–15 000 лв (€766.94–7 669.38); repeat 15 000–20 000 лв (€7 669.38–10 225.84). No written contract or
late entry in the employment register: the same range **for each case** (чл. 414, ал. 3).

## GDPR for the firm and its clients

| Duty                              | Rule                                                                                                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract firm–client as processor | Art. 28(3): instructions, confidentiality, security, sub-processors, help with rights, deletion or return, audits. Payroll and bookkeeping: usually processor; AML checks: the firm is controller |
| Records of processing             | Art. 30. The exemption below 250 staff does **not** help when processing is regular, as payroll is                                                                                                |
| Breach                            | controller to the КЗЛД within **72 hours**; processor to the controller without undue delay (Art. 33)                                                                                             |
| Subprocessors                     | the software vendor (this product) is one: list it in the contract                                                                                                                                |

## Other periodic reports

### БНБ statistics (Наредба № 27; Валутен закон чл. 7, 8, 10)

For companies and ЕТ. Often missed: **a loan from a foreign owner**.

| Report                                                                                                                                               | Threshold                        | Term                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------- |
| Declaration of a transaction: loan to or from abroad; account abroad (any amount); first direct investment abroad; securities without a local broker | loan ≥ €25 000                   | **15 working days** from signing (чл. 6); changes and end: 15 working days (чл. 8) |
| Quarterly: loans                                                                                                                                     | ≥ €250 000 when declared         | 20th of the next month; **Q4 by 25 January** (чл. 12)                              |
| Quarterly: trade receivables, and separately payables, with foreigners                                                                               | total ≥ €100 000                 | same                                                                               |
| Quarterly: direct investment abroad                                                                                                                  | any                              | same                                                                               |
| Yearly: loans                                                                                                                                        | €25 000 to 250 000               | 25 January                                                                         |
| Yearly: accounts abroad                                                                                                                              | total ≥ €25 000 at year end      | 25 January                                                                         |
| Yearly: real estate abroad                                                                                                                           | any                              | 25 January                                                                         |
| **Persons**, yearly: loans, accounts abroad, securities                                                                                              | ≥ €25 000 of claims, or of debts | **31 March** (чл. 13)                                                              |

The bank asks for the certified declaration before it transfers a declared loan. Fine for companies and ЕТ: 2 000–10 000 лв (€1 022.58–5 112.92),
for the person 200–1 000 лв (€102.26–511.29) (Валутен закон чл. 19).

**Checks for code:** a new account of type "loan" with a foreign counterparty and sum ≥ €25 000; the sum of foreign customers, or of foreign suppliers, ≥ €100 000 at
quarter end.

### Others

| Report                                               | Who                                                                                                          | Term                                                                                         | Basis                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Excise declaration, per tax period                   | warehouse keepers, registered persons, small distilleries; also with zero excise                             | 14 days after the period; payment in the same term                                           | ЗАДС чл. 87, 44                                          |
| Packaging and other mass waste                       | who first puts packaged goods, tyres, oils, batteries, electronics or cars on the market, importers included | through a recovery organisation: contract and monthly data by the contract; else product fee | ЗУО чл. 14, 59; ordinances `[verify terms]`              |
| Platform sellers (DAC7)                              | platform operators only                                                                                      | 31 January, to the NRA and to each seller                                                    | ДОПК чл. 143я11                                          |
| Structural and monthly statistics                    | companies in the NSI sample, by letter                                                                       | as in the letter                                                                             | ЗСт чл. 20; fine 200–2 000 лв (€102.26–1 022.58), чл. 52 |
| Tourist register                                     | accommodation                                                                                                | daily                                                                                        | `[verify]`                                               |
| Intrastat, VIES, declarations 1 and 6, sickness data | see the VAT and payroll skills                                                                               |                                                                                              |                                                          |

Clients who **sell on** a platform need their income matched with the operator's copy of the DAC7 data in February.

## Periodic obligations (for the rule pack)

Due = N months after the period, day D (`last` = last day). `Y−1` means dated from the end of the year before. Fines in leva are given with
their euro value.

| key                             | Who                                            | Period                  | Due                                       | Article                    | Penalty                                        | State          |
| ------------------------------- | ---------------------------------------------- | ----------------------- | ----------------------------------------- | -------------------------- | ---------------------------------------------- | -------------- |
| property_tax_first_instalment   | owners of property                             | year Y−1                | 6, 30                                     | ЗМДТ чл. 28                | interest                                       | confirmed      |
| property_tax_second_instalment  | same                                           | year Y−1                | 10, 31                                    | ЗМДТ чл. 28                | interest                                       | confirmed      |
| property_tax_discount           | same, optional                                 | year Y−1                | 4, 30                                     | ЗМДТ чл. 28                | loses 5%                                       | confirmed      |
| vehicle_tax_first_instalment    | owners of vehicles                             | year Y−1                | 6, 30                                     | ЗМДТ чл. 60                | interest; no technical inspection              | confirmed      |
| vehicle_tax_second_instalment   | same                                           | year Y−1                | 10, 31                                    | ЗМДТ чл. 60                | same                                           | confirmed      |
| vehicle_tax_discount            | same, optional                                 | year Y−1                | 4, 30                                     | ЗМДТ чл. 60                | loses 5%                                       | confirmed      |
| waste_fee_payment               | owners of property                             | by municipality         | by municipality                           | ЗМДТ чл. 69                | interest                                       | local data     |
| waste_fee_exemption_declaration | unused property, own contractor; for next year | year Y−1                | 10, 31                                    | ЗМДТ чл. 71, т. 2, 3       | pays the full fee                              | confirmed      |
| patent_tax_declaration          | persons, ЕТ on patent tax                      | year Y−1                | 1, 31                                     | ЗМДТ чл. 61н, ал. 1        | €20–200 / €100–500 (чл. 127)                   | confirmed      |
| patent_tax_instalment           | same                                           | 4 dates                 | 31 January, 30 April, 31 July, 31 October | ЗМДТ чл. 61п               | interest                                       | confirmed      |
| tourist_tax_monthly             | accommodation providers                        | month                   | 1, 15                                     | ЗМДТ чл. 61с, ал. 7        | interest                                       | confirmed      |
| tourist_tax_annual_declaration  | same                                           | year                    | 1, 31                                     | ЗМДТ чл. 61р, ал. 5        | €20–200 / €100–500 (чл. 127)                   | confirmed      |
| tourist_tax_capacity_difference | same                                           | year                    | 3, 1                                      | ЗМДТ чл. 61с, ал. 4        | interest                                       | confirmed      |
| working_conditions_declaration  | employers with a change                        | year                    | 4, 30                                     | ЗЗБУТ чл. 15               | 1 500–15 000 лв (€766.94–7 669.38), КТ чл. 413 | confirmed      |
| bnb_quarterly_report            | company, ЕТ over a threshold                   | Q1 to Q3                | 1, 20                                     | Наредба № 27 чл. 12, ал. 2 | 2 000–10 000 лв (€1 022.58–5 112.92)           | confirmed      |
| bnb_quarterly_report_q4         | same                                           | Q4                      | 1, 25                                     | Наредба № 27 чл. 12, ал. 3 | same                                           | confirmed      |
| bnb_annual_report               | company, ЕТ                                    | year                    | 1, 25                                     | Наредба № 27 чл. 12, ал. 4 | same                                           | confirmed      |
| bnb_annual_report_person        | persons ≥ €25 000                              | year                    | 3, 31                                     | Наредба № 27 чл. 13        | 200–1 000 лв (€102.26–511.29)                  | confirmed      |
| excise_declaration              | registered under ЗАДС                          | month `[verify period]` | 1, 14                                     | ЗАДС чл. 87                | `[verify]`                                     | confirmed term |
| dac7_platform_report            | platform operators                             | year                    | 1, 31                                     | ДОПК чл. 143я11            | `[verify]`                                     | confirmed      |
| public_benefit_report           | public-benefit ЮЛНЦ                            | year                    | 9, 30                                     | ЗЮЛНЦ чл. 40, ал. 3        | `[verify]`                                     | confirmed      |

**Event terms** are not periodic. They need a rule "N days or months after an event":

| key                     | Event                                   | Term             | Article                 |
| ----------------------- | --------------------------------------- | ---------------- | ----------------------- |
| register_change         | change of a registered fact             | 7 days           | ЗТРРЮЛНЦ чл. 6, ал. 2   |
| bulstat_registration    | start or change of freelance work       | 7 days           | ЗРБ чл. 12              |
| beneficial_owner_change | new or changed owner                    | 7 days           | ЗМИП чл. 63, ал. 3      |
| manager_resignation     | notice received                         | 1 month          | ТЗ чл. 141, ал. 5       |
| property_declaration    | property bought, built, changed         | 2 months         | ЗМДТ чл. 14             |
| vehicle_declaration     | cases of чл. 54, ал. 3                  | 2 months         | ЗМДТ чл. 54, ал. 4      |
| patent_change           | change of the facts                     | 7 days           | ЗМДТ чл. 61н, ал. 3     |
| bnb_declaration         | loan, account, investment abroad        | 15 working days  | Наредба № 27 чл. 6      |
| insolvency_petition     | insolvency                              | 30 days          | ТЗ чл. 626              |
| last_period_return      | deletion from the register              | 30 days          | ЗКПО чл. 162            |
| articles_in_euro        | once, for companies founded before 2026 | 31 December 2028 | ЗВЕРБ чл. 32 `[verify]` |

## What the product has today

| Has                                                                                                             | Where                                 |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Entities with kind `company`, `sole_trader`, `person`, `association`, register number, VAT flag                 | practice-service                      |
| Powers of attorney with scope, term and statuses; КЕП register with expiry; "who may file" for `nra` and `nssi` | practice-service (`firm.authorities`) |
| Contacts with roles owner, director, manager                                                                    | practice-service                      |
| Jobs, checklists, document requests, templates, recurring work, NRA letters                                     | work-service                          |
| AML files and checks                                                                                            | compliance-service                    |

None of the obligations in this file is in `rulepacks/BG/2026/deadlines.yaml`. `bg-accountant-workflows`, block 10, says registrations are not encoded.

## What is missing

1. **Local-tax rows** and a list per client of properties and vehicles with municipality; most small companies have at least one vehicle.
2. **Event terms**: a rule type "after an event" next to the periodic one, with working days for БНБ.
3. **Registration jobs**: templates for founding, change of manager, address, capital, share sale, liquidation and fast closing, with the documents above, form codes
   and the follow-up jobs; state of the case at the register (filed, instructions, entered, refused).
4. **Certificates**: a request record with kind, period, country, date asked, date received and file; reminder before a tender or loan.
5. **БНБ watch**: foreign loans, accounts and balances against the thresholds.
6. Authority values for the Registry Agency (notarised power of attorney for the accounts), municipality, НСИ and БНБ; the register knows only NRA and НОИ.
7. Entity facts: municipality, patent activity, accommodation, foreign owner, packaging importer, "articles in euro", public-benefit status, first inactive year.
8. Entity kinds for a freelancer, a branch and a civil partnership; today they fall under `person` or `company`.

## To verify before a rule ships

- Current tariff in euro; the current version of each application form; form numbers ОКд-51 and ОКд-273.
- ЗВЕРБ чл. 32 and 59 in the act itself.
- Start of the waste fee by quantity.
- Terms for packaging reports and the product fee; penalties for excise and DAC7.

## Sources

All read on 2026-12-27.

- Consolidated acts at lex.bg: ЗМДТ <https://lex.bg/laws/ldoc/2134174720> · ЗМИП <https://lex.bg/laws/ldoc/2137182924> · ДОПК
  <https://lex.bg/laws/ldoc/2135514513> · Търговски закон <https://lex.bg/laws/ldoc/-14917630> · ЗЮЛНЦ
  <https://lex.bg/laws/ldoc/2134942720> · ЗЗБУТ <https://lex.bg/laws/ldoc/2134178305> · КТ <https://lex.bg/laws/ldoc/1594373121> · ЗУО
  <https://lex.bg/laws/ldoc/2135802037> · ЗКПО <https://lex.bg/laws/ldoc/2135540562>
- Copies at kik-info.com (secondary site, full text of the act): ЗТРРЮЛНЦ <https://kik-info.com/normativna-baza/zakoni/zrtr/> · ЗРБ
  <https://kik-info.com/normativna-baza/zakoni/zpb/> · Наредба № 1 of 2007 <https://kik-info.com/normativna-baza/naredbi/n-1ztrulnc/> ·
  Наредба № 27 of БНБ <https://kik-info.com/normativna-baza/naredbi/0X2136149379/> · Валутен закон
  <https://kik-info.com/normativna-baza/zakoni/0X-12802047/> · Закон за статистиката
  <https://kik-info.com/normativna-baza/zakoni/0X2134668297/> · ЗАДС <https://kik-info.com/normativna-baza/zakoni/zads/>
- NRA services in the state register of services: 560 debts certificate
  <https://iisda.government.bg/adm_services/services/service_provision/47> · 2634 residence certificate
  <https://iisda.government.bg/adm_services/services/service_provision/83440> · 759 authorising a КЕП holder
  <https://iisda.government.bg/adm_services/services/service_provision/109> · 402 withdrawing it
  <https://iisda.government.bg/adm_services/services/service_provision/40> · 1498 ПИК
  <https://iisda.government.bg/adm_services/services/service_provision/260>
- Form ОКд-51 (note of 2016): <https://kik-info.com/novini/nap/Promeneno-e-iskaneto-za-izdavane-na-dokumenti-po.3337.php>
- Fees: tariff text
  <https://www.ciela.net/index.php/svobodna-zona-darjaven-vestnik/document/2135513326/issue/7507/tarifa-za-darzhavnite-taksi-sabirani-ot-agentsiyata-po-vpisvaniyata>,
  euro table (secondary) <https://mhlegal.eu/bg/blog/tarifa-tyrgovski-registar-euro/>, conversion note of the Agency
  <https://www.registryagency.bg/bg/prestsentar/novini/drzhavni-taksi/>
- Capital in euro (secondary): <https://bia-bg.com/news/view/36648>, <https://www.innovires.com/prevalutirane/vaprosi/>,
  <https://kpmg.com/bg/en/insights/2026/01/currency-conversion-of-share-capital.html> (written before the extension)
- GDPR articles 28, 30, 33 (unofficial reprint): <https://gdpr-info.eu/>
