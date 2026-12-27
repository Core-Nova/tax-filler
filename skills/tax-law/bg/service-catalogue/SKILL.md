---
name: bg-service-catalogue
description: Catalogue of the services Bulgarian accounting firms sell (personal returns, bookkeeping, VAT, VIES, OSS, Intrastat, payroll, annual accounts, company registrations, certificates, audits, advice, archives, EU projects, AML and GDPR papers), each with a stable key, buyer, scope, recurrence, checklist, documents to request by doc_type, deadline rule keys, price ranges in EUR with source, staff role, review and product records. Use when seeding services and job templates, adding a recurring job, a document request list, a deadline rule or a fee.
---

# Service catalogue

**Status:** engineering reference, not legal advice and not a price recommendation. Written 27 December 2026 from the public price
lists of 29 firms and three more service pages without prices (Sources). The law behind each step is in the topic skills; the documents are in
[bg-document-catalogue](../document-catalogue/SKILL.md).

## How to read an entry

- **Key:** `^[a-z][a-z0-9_]{1,39}$`, never renamed. Keys the 2026 pack's `deadlines.yaml` already holds are kept and marked
  **(pack)**: `vat_monthly`, `payroll`, `self_insured`, `advance_tax`, `personal_return`, `sole_trader_return`, `annual_accounts`,
  `no_activity`. The free-text examples `vat`, `tax_advance` and `advice` in tests and hints are not keys of this catalogue.
- **Recurrence:** month, quarter, year, once, event. `ServiceData` has `none`, `monthly`, `quarterly`, `yearly`: store once and event
  as `none`.
- **Steps** are the checklist of the job template, in order. Steps, roles and reviews are proposals built from the topic skills
  and common practice; no firm publishes its checklist.
- **Request:** `doc_type` keys to ask from the client. The firm produces the other documents itself.
- **Deadlines:** rule keys. **Bold** = in the pack today. Plain = a new row: keys and dates of the corporate and registration
  skills' tables are reused; the others are defined under [New deadline rules](#new-deadline-rules).
- **Price:** EUR without VAT unless said, source in brackets (`[P6]`), date in Sources. Leva are converted at 1.95583 and marked
  "leva list"; those lists are old or undated. "No price found" means none of the pages gives one.
- **Pricing unit** the market uses (per document band, per employee, per return, per hour) is wider than the engagement's `feeUnit`
  (`per_period`, `one_off`, `per_hour`).
- **Who:** preparer, then the review. `second` = a second person, never the preparer (`reviewer_must_differ`; a one-person firm is the
  exception the product already knows). `partner` = a partner approves. `client` = the client approves before filing.
- **Records:** what the product already has for it: `job` (with checklist, approval, time), `request` (document request), `poa`, `kep`,
  `deadline`, `entity`, `engagement`, `proposal`, `file` (firm file), `letter` (NRA letter register), `aml`, `return` (filing-service case),
  `meeting`, `journal` and `statement` (imports), `invoice` (billing).

## 1. Personal returns and personal tax

### `personal_return` (pack)

**Годишна данъчна декларация на физическо лице** · Annual personal return

- **Buyer:** any person with income to declare. **Recurrence:** year.
- **Includes:** form 2001 with the appendices of the profile, reliefs, tax due or refund, filing, proof.
- **Request:** `sb_45_1`, `sb_45_5`, `smetka_izplateni_sumi`, `sb_45_7`, `nra_income_statement`, `donation`, `mortgage_bank_certificate`,
  `voluntary_pension_certificate`, `power_of_attorney`.
- **Deadlines:** **`annual_personal_return`**.
- **Price:** €20 with one appendix, +€10 each further `[P25]`; €50, +€10 `[P15]`; €100 `[P23]` `[P27]`; from €150 `[P6]`. Per return and appendix.
- **Who:** accountant; second. **Records:** return, job, request, poa.
- **Steps:** 1) confirm the profile and last year's return; 2) check the power of attorney or the client's own signature; 3) send the document list; 4) compare every certificate with the NRA income statement; 5) enter income by appendix; 6) check reliefs and their attachments; 7) check
  for public debts before the early-filing discount; 8) second person reviews; 9) client approves; 10) file and store the incoming number; 11) send the payment details or the refund account.

### `rental_income_return`

**Декларация за доходи от наем** · Return for rental income

- **Buyer:** landlords. **Recurrence:** year.
- **Includes:** Appendix 4, who withheld tax, advance payments, short lets and their local duties.
- **Request:** `rental_contract`, `rent_receipt`, `bank_statement`, `sb_45_5`, `platform_seller_report`.
- **Deadlines:** **`annual_personal_return`**; with `advance_tax`: **`advance_tax_quarterly`**.
- **Price:** +€10 on a personal return `[P25]`; €50 for one quarterly declaration `[P22]`.
- **Who:** accountant; second. **Records:** return, job, request.
- **Steps:** 1) list properties, tenants and periods; 2) split tenants into persons and companies; 3) sum rent per tenant from contract and bank; 4) match tax withheld to certificates; 5) check the quarterly declarations of the year; 6) split income between co-owners; 7) fill Appendix 4; 8) review; 9) client approves; 10) file and store the proof.

### `property_sale_return`

**Декларация при продажба на имот, МПС или дялове** · Return for a sale of property, vehicle or shares

- **Buyer:** sellers. **Recurrence:** event (filed in the yearly return).
- **Includes:** exemption test, gain, Appendix 5.
- **Request:** `notary_deed`, `property_acquisition_document`, `vehicle_sale_contract`, `share_transfer_agreement`, `property_valuation_certificate`.
- **Deadlines:** **`annual_personal_return`**.
- **Price:** +€10 on a personal return `[P25]`.
- **Who:** accountant; second. **Records:** return, job, request.
- **Steps:** 1) record what was sold, when and the share; 2) find the acquisition date and price; 3) test the exemption by holding period and number of sales; 4) if exempt, write the conclusion to the file and stop; 5) compute the gain; 6) fill Appendix 5; 7) review; 8) client approves; 9) file.

### `investments_return`

**Декларация за акции, фондове, крипто и дивиденти** · Return for investments

- **Buyer:** investors with foreign brokers or exchanges. **Recurrence:** year.
- **Includes:** trades, foreign dividends, holdings abroad, the national bank's yearly form when over the threshold.
- **Request:** `broker_statement`, `broker_dividend_report`, `crypto_exchange_statement`, `foreign_accounts_summary`, `foreign_tax_proof`, `fund_statement`.
- **Deadlines:** **`annual_personal_return`**; `bnb_annual_report_person`.
- **Price:** no price found; sold as extra appendices or by the hour.
- **Who:** accountant; second. **Records:** return, job, request.
- **Steps:** 1) list brokers, exchanges and accounts; 2) get yearly reports and trade files; 3) separate exempt trades on regulated markets; 4) convert at
  the rate the pack names; 5) compute gains per trade; 6) list dividends with tax withheld; 7) list holdings at 31 December; 8) check the national bank
  threshold; 9) review; 10) client approves; 11) file.

### `foreign_income_return`

**Декларация за доходи от чужбина** · Return for foreign income

- **Buyer:** residents who worked or have income abroad. **Recurrence:** year.
- **Includes:** residence test, treaty method, Appendices 1 and 9.
- **Request:** `foreign_wage_certificate`, `foreign_tax_assessment`, `foreign_tax_proof`, `foreign_pension_statement`, `a1_certificate`, `sworn_translation`.
- **Deadlines:** **`annual_personal_return`**.
- **Price:** from €30 `[P25]`.
- **Who:** accountant; partner when residence is disputed. **Records:** return, job, request.
- **Steps:** 1) record days and ties per country; 2) decide residence and write the reason; 3) find the treaty and its method; 4) get foreign certificates; 5) convert and enter income per country; 6) compute the credit and its cap; 7) attach the proof with a translation; 8) review; 9) client approves; 10) file.

### `farmer_return`

**Декларация на земеделски стопанин** · Farmer's return

- **Buyer:** registered farmers. **Recurrence:** year.
- **Includes:** farm income and subsidies, yearly contributions, choice of the tax regime.
- **Request:** `farmer_registration_card`, `farm_subsidy_notice`, `income_register`, `bank_statement`, `rental_contract`.
- **Deadlines:** **`annual_personal_return`**, **`declaration_6_self_insured_annual`**.
- **Price:** €129.53 `[P26]`.
- **Who:** accountant; second. **Records:** return, job, request.
- **Steps:** 1) check the registration and its renewal; 2) list produce sold and buyers; 3) list subsidies by scheme; 4) separate processed and unprocessed
  produce; 5) apply expenses or the chosen regime; 6) settle contributions; 7) review; 8) client approves; 9) file return and declaration 6.

### `sole_trader_return` (pack)

**Годишна декларация на едноличен търговец** · Sole trader's yearly return

- **Buyer:** sole traders. **Recurrence:** year.
- **Includes:** closing of the books, Appendix 2, statements when required, statistics.
- **Request:** `trial_balance`, `inventory_list`, `bank_statement`, `depreciation_schedule`, `balance_confirmation`.
- **Deadlines:** **`annual_return_sole_trader`**, `annual_activity_report_nsi`.
- **Price:** €400–800 for closing a sole trader or a firm without VAT `[P22]`.
- **Who:** accountant; second. **Records:** return, job, request, journal.
- **Steps:** 1) close the accounting year; 2) agree bank, cash and stock; 3) adjust for tax; 4) settle advances paid under the corporate-tax dates; 5) settle
  the owner's contributions; 6) fill Appendix 2; 7) prepare statistics; 8) review; 9) client approves; 10) file and store the proofs.

### `patent_tax`

**Патентен данък** · Patent tax

- **Buyer:** small trades in the statutory list. **Recurrence:** year, paid in four parts.
- **Includes:** eligibility test, declaration to the municipality, payment dates.
- **Request:** `bulstat_card`, `patent_tax_declaration`, `telk_decision`, `rental_contract`, `local_tax_receipt`.
- **Deadlines:** `patent_tax_declaration`, `patent_tax_instalment`, `patent_change`.
- **Price:** €23.32 `[P26]`; €5.11 (leva list) `[P30]`. Per declaration.
- **Who:** assistant; second. **Records:** job, deadline, request.
- **Steps:** 1) check that the activity is in the list; 2) check turnover and VAT registration; 3) collect facts per object (seats, area, zone); 4) apply reliefs; 5) fill and file the declaration; 6) note the four payment dates; 7) tell the client the discount date; 8) watch for changes in the year.

### `advance_tax` (pack)

**Авансов данък на физически лица (чл. 55)** · Quarterly advance tax of persons

- **Buyer:** freelancers, landlords. **Recurrence:** quarter (first three).
- **Includes:** income of the quarter, contributions, declaration, payment details.
- **Request:** `income_register`, `invoice`, `rent_receipt`, `smetka_izplateni_sumi`, `contribution_payment_order`.
- **Deadlines:** **`advance_tax_quarterly`**. Sole traders' business income follows the corporate-tax dates (corporate skill), so the pack's
  `sole_trader` link needs a correction.
- **Price:** €5 `[P18]`; €50 `[P22]`. Per declaration.
- **Who:** assistant; second. **Records:** job, deadline, request.
- **Steps:** 1) collect income of the quarter; 2) leave out income taxed at source; 3) deduct expenses and contributions; 4) compute the advance; 5) review; 6) client approves; 7) file; 8) send the payment details; 9) store the proof.

### `self_insured` (pack)

**Осигуряване на самоосигуряващо се лице** · Self-insured person, monthly

- **Buyer:** freelancers, sole traders, owners. **Recurrence:** month, with a yearly settlement.
- **Includes:** declaration 1, payment amounts, yearly settlement, and the sick-note certificate the person files for themselves.
- **Request:** `self_insured_registration`, `contribution_payment_order`, `sick_note`, `insurable_income_statement`.
- **Deadlines:** **`declaration_1_monthly`**, **`declaration_6_self_insured_annual`**, `contributions_payment_monthly`, `noi_certificates_monthly`.
- **Price:** €51.81 a month `[P26]`; €5.11 a declaration (leva list) `[P17]`; yearly settlement €10.74 (leva list) `[P16]`.
- **Who:** assistant; second. **Records:** job, deadline, poa.
- **Steps:** 1) confirm the chosen income and cover; 2) check whether work was interrupted; 3) check other insurance in the month; 4) prepare declaration 1; 5) check minimum and maximum of the month; 6) file; 7) send the amounts and codes; 8) match the payment; 9) in the spring, settle the year.

### `freelancer_registration`

**Регистрация на свободна професия или ЕТ** · Registration of a freelancer or sole trader

- **Buyer:** people starting work for themselves. **Recurrence:** once; also on interruption, resumption and closing.
- **Includes:** the register entry, the declaration to the NRA, the choice of cover, a first-month plan.
- **Request:** `power_of_attorney`, `activity_licence`, `bulstat_card`, `beneficial_owner_declaration`.
- **Deadlines:** `bulstat_registration`, `self_insured_event`.
- **Price:** €100 `[P8]`; €103.62, foreigners €259.06 `[P26]`; €10.23 (leva list) `[P17]`.
- **Who:** assistant; second. **Records:** entity, job, poa, aml.
- **Steps:** 1) run the client checks; 2) choose the form and explain the costs; 3) prepare the register application; 4) get the number; 5) file the start declaration
  with the cover; 6) check the VAT and patent-tax position; 7) add the monthly service; 8) hand over a calendar of duties.

### `pension_file`

**Документи за пенсия, УП-2 и УП-3** · Pension file

- **Buyer:** people near retirement; employers asked for old records. **Recurrence:** event.
- **Includes:** certificates from pay records, a check of the service record, gaps.
- **Request:** `work_book`, `employment_contract`, `termination_order`, `payroll`, `insurable_income_statement`, `up2_certificate`, `up3_certificate`.
- **Deadlines:** none in a rule; a promised date on the job.
- **Price:** €10.23 a certificate (leva list) `[P17]`; no current euro price found.
- **Who:** accountant; second. **Records:** job, request, file.
- **Steps:** 1) list employers and periods; 2) compare the work book with the register; 3) find the pay sheets; 4) fill income by year; 5) check each year's sum
  against the sheets; 6) second person signs off; 7) have the employer sign; 8) hand over and note the date.

### `a1_certificates`

**Удостоверение А1** · A1 certificate for work abroad

- **Buyer:** employers who post workers, freelancers with work abroad. **Recurrence:** event.
- **Includes:** test of the applicable law, request to the NRA, end-date watch.
- **Request:** `employment_contract`, `business_trip_order`, `service_contract`, `self_insured_registration`, `power_of_attorney`.
- **Deadlines:** `a1_expiry`.
- **Price:** €409.03 a person `[P14]`.
- **Who:** accountant; second. **Records:** job, poa, file.
- **Steps:** 1) record person, country, dates and employer; 2) choose posting or work in several countries; 3) test the conditions; 4) check the contributions paid; 5) fill the request; 6) review; 7) file; 8) store the certificate and its end date; 9) remind before it ends.

### `local_taxes`

**Местни данъци и декларации към общината** · Municipal taxes and declarations

- **Buyer:** owners of property and vehicles, accommodation providers. **Recurrence:** year and event.
- **Includes:** declarations on purchase, notices checked, payment dates, tourist tax.
- **Request:** `notary_deed`, `vehicle_registration_certificate`, `local_tax_notice`, `local_tax_property_declaration`, `local_tax_vehicle_declaration`,
  `tourist_tax_declaration`.
- **Deadlines:** `property_declaration`, `vehicle_declaration`, `property_tax_first_instalment`, `property_tax_second_instalment`,
  `vehicle_tax_first_instalment`, `vehicle_tax_second_instalment`, `tourist_tax_monthly`, `waste_fee_exemption_declaration`.
- **Price:** €25.90 to €31.08 a declaration `[P26]`.
- **Who:** assistant; second. **Records:** entity, job, deadline.
- **Steps:** 1) list objects with municipality; 2) check that each is declared; 3) file missing declarations; 4) compare the notice with the objects; 5) check reliefs; 6) send amounts and dates; 7) store the receipts; 8) in autumn, check the waste-fee choice for next year.

### `corrective_filing`

**Корекция или подаване за минали години** · Correction or late filing

- **Buyer:** people and firms with an error or a missed year. **Recurrence:** event.
- **Includes:** what was wrong, the route open for that year, interest, the letter to the authority.
- **Request:** `nra_mismatch_notice`, `nra_income_statement`, `declaration_receipt_protocol`, `sb_45_1`, `power_of_attorney`.
- **Deadlines:** `corporate_return_correction`, `letter_response`.
- **Price:** old periods 50% of the monthly fee for each month `[P26]`.
- **Who:** accountant; partner. **Records:** return, job, letter, poa.
- **Steps:** 1) get the return as filed; 2) name the difference and its proof; 3) check whether the year is still open; 4) choose correction or letter; 5) compute tax and
  interest; 6) explain the cost to the client; 7) partner reviews; 8) client approves; 9) file; 10) check the tax account afterwards.

## 2. Bookkeeping

### `bookkeeping_monthly`

**Месечно счетоводно обслужване** · Monthly bookkeeping

- **Buyer:** companies, sole traders, associations. **Recurrence:** month.
- **Includes:** posting of sales, purchases, bank, cash and expense reports; trial balance; questions to the client.
- **Request:** `invoice`, `credit_note`, `foreign_invoice`, `fiscal_receipt`, `bank_statement`, `cash_register_daily_report`, `pos_settlement_report`,
  `expense_report`, `cash_book`, `contract`.
- **Deadlines:** none of its own; an internal date before the VAT return.
- **Price:** by documents. Up to 20: €85–200, with VAT €180–250 `[P1]` `[P15]` `[P23]`. About 80 to 120: €300–480, with VAT €400–550 `[P9]` `[P15]` `[P23]`.
  Digital tiers from €25 `[P18]` or €29 `[P12]`. Surcharges: second bank account +20%, import and export +30% `[P15]`; some trades +50% `[P24]`.
- **Who:** assistant posts; accountant reviews. **Records:** job, request, file, statement, journal, engagement.
- **Steps:** 1) send the monthly request; 2) check that own invoice numbers have no gap; 3) sort and name the files; 4) post purchases and sales; 5) import and match the bank; 6) post cash and expense reports; 7) list payments without a document and ask; 8) post payroll and depreciation; 9) read the trial balance for odd balances; 10) accountant reviews; 11) lock the month.

### `ecommerce_accounting`

**Счетоводство на онлайн магазин** · Accounting for an online shop

- **Buyer:** e-shops, marketplace sellers. **Recurrence:** month.
- **Includes:** orders, payouts, cash on delivery, refunds, sales per country.
- **Request:** `online_payout_report`, `cod_transfer_report`, `alternative_sale_document`, `cash_register_daily_report`, `storno_receipt`, `foreign_invoice`,
  `waybill`.
- **Deadlines:** those of `vat_monthly` and `oss_quarterly`.
- **Price:** €300 a month `[P6]`.
- **Who:** assistant; accountant reviews. **Records:** job, request, file, journal.
- **Steps:** 1) export orders and refunds; 2) match payouts to orders less fees; 3) match courier transfers; 4) split sales by country and rate; 5) watch the distance-sales
  threshold; 6) post fees, with reverse charge for foreign platforms; 7) agree cash register and shop totals; 8) review; 9) pass figures to VAT and OSS.

### `stock_accounting`

**Складово отчитане и инвентаризация** · Stock accounting and stocktaking

- **Buyer:** traders and producers. **Recurrence:** month; the count yearly.
- **Includes:** receipts and issues by item, cost of sales, the yearly count and its differences.
- **Request:** `stock_receipt`, `stock_issue`, `delivery_note`, `inventory_list`, `asset_disposal_protocol`.
- **Deadlines:** `inventory_annual`.
- **Price:** +100% of the monthly fee `[P15]`; help with a count €10.23 an hour (leva list) `[P17]`.
- **Who:** assistant; accountant reviews. **Records:** job, request, file.
- **Steps:** 1) load the opening stock; 2) post receipts at cost; 3) post issues by the chosen method; 4) check for negative stock; 5) agree with the ledger; 6) once a year, plan
  the count and the committee; 7) compare counted and booked; 8) decide shortages and their tax; 9) review; 10) client signs the lists.

### `fixed_assets_monthly`

**Дълготрайни активи и амортизации** · Fixed assets and depreciation

- **Buyer:** firms with vehicles, machines, property. **Recurrence:** month.
- **Includes:** asset register, accounting and tax depreciation, purchase, sale, scrapping.
- **Request:** `invoice`, `asset_commissioning_protocol`, `vehicle_registration_certificate`, `asset_disposal_protocol`, `lease_contract`.
- **Deadlines:** `vehicle_declaration`, `property_declaration`.
- **Price:** an extra to the monthly fee, amount not published `[P3]`; part of the service `[P12]`.
- **Who:** assistant; accountant reviews. **Records:** job, file, entity.
- **Steps:** 1) find purchases above the threshold of the policy; 2) open the asset card with date and life; 3) set accounting and tax rates; 4) run the month's charge; 5) post
  sales and scrapping; 6) check business use of vehicles; 7) agree the register with the ledger; 8) review.

### `loan_lease_schedules`

**Кредити и лизинги** · Loans and leases

- **Buyer:** firms with bank credit or leased assets. **Recurrence:** month.
- **Includes:** schedules, split of principal and interest, year-end balances, loans from owners.
- **Request:** `loan_agreement`, `loan_schedule`, `lease_contract`, `lease_schedule`, `bank_statement`, `insurance_policy`.
- **Deadlines:** `bnb_declaration` for loans from abroad.
- **Price:** an extra to the monthly fee, amount not published `[P3]`.
- **Who:** assistant; accountant reviews. **Records:** job, file, statement.
- **Steps:** 1) file the contract; 2) load the schedule; 3) match each payment; 4) split principal, interest, fee and VAT; 5) check a changed rate against a new schedule; 6) flag loans between related parties or from abroad; 7) at year end, agree the balance with the bank.

### `management_reports`

**Управленски и междинни отчети** · Management and interim reports

- **Buyer:** owners, banks, foreign parents. **Recurrence:** month or quarter.
- **Includes:** result, cash, receivables, comparison with a budget; also in English.
- **Request:** `trial_balance`, `bank_statement`, `inventory_list`, `loan_schedule`.
- **Deadlines:** none; a date agreed in the engagement.
- **Price:** 50% of the monthly fee, at least €51.81 `[P26]`; 30% `[P4]` `[P17]`; €50 a report `[P27]`.
- **Who:** accountant; second or partner. **Records:** job, journal, engagement.
- **Steps:** 1) lock the period; 2) post estimates for missing documents; 3) build result, balance and cash; 4) compare with last period and budget; 5) list overdue receivables; 6) write three to five comments; 7) review; 8) send and discuss.

### `past_records_restoration`

**Възстановяване на счетоводство за минали периоди** · Restoring past records

- **Buyer:** firms with missing or wrong books. **Recurrence:** once.
- **Includes:** inventory of what exists, rebuilding of ledgers, corrective filings.
- **Request:** `bank_statement`, `invoice`, `sales_ledger`, `purchase_ledger`, `vat_return`, `trial_balance`, `declaration_receipt_protocol`.
- **Deadlines:** by the missed filings.
- **Price:** 50% of the monthly fee for each month `[P26]`; by assessment `[P8]`.
- **Who:** accountant; partner. **Records:** proposal, job, request, file.
- **Steps:** 1) list periods and what was filed; 2) get bank statements for the whole time; 3) ask suppliers and the client for copies; 4) agree a price per month; 5) post month by
  month; 6) agree with VAT returns filed; 7) list differences and their cost; 8) partner decides the corrections; 9) file; 10) hand over the restored books.

### `accounting_takeover`

**Поемане от друго счетоводство** · Takeover from another accountant

- **Buyer:** firms changing accountants. **Recurrence:** once.
- **Includes:** handover protocol, opening balances, rights at the NRA, health check.
- **Request:** `trial_balance`, `journal_export`, `depreciation_schedule`, `sales_ledger`, `purchase_ledger`, `payroll`, `nra_obligations_statement`,
  `nra_eservices_authorisation`, `corporate_tax_return`.
- **Deadlines:** the client's running obligations from day one.
- **Price:** the review is free at one firm `[P10]`; otherwise no price found.
- **Who:** accountant; partner. **Records:** proposal, engagement, entity, poa, aml, journal, job.
- **Steps:** 1) run the client checks and sign the engagement; 2) agree the date of the change; 3) get books, assets and pay data by protocol; 4) move the authorisation at the NRA; 5) import opening balances; 6) agree them with bank and tax account; 7) list missing filings; 8) report risks to the client; 9) set the recurring jobs; 10) partner closes.

### `eu_project_accounting`

**Счетоводство и отчитане на европроект** · Accounting for an EU-funded project

- **Buyer:** firms and associations with grants. **Recurrence:** event, for the project's life.
- **Includes:** separate analytic accounts, eligible costs, reports for payment, evidence file.
- **Request:** `eu_grant_contract`, `invoice`, `payment_order`, `acceptance_protocol`, `timesheet`, `company_status_certificate`.
- **Deadlines:** reporting dates of the grant contract, entered by hand.
- **Price:** by agreement `[P13]` `[P26]`.
- **Who:** accountant; partner. **Records:** proposal, engagement, job, file.
- **Steps:** 1) read the contract for eligible costs and dates; 2) open separate accounts; 3) mark each document with the project number; 4) check payment by bank; 5) split shared pay by
  timesheet; 6) build the financial report; 7) check against budget lines; 8) second person checks the evidence; 9) client signs; 10) answer questions; 11) keep the file for the period in
  the contract.

## 3. VAT, trade in the Union and customs

### `vat_monthly` (pack)

**Месечно ДДС обслужване** · Monthly VAT

- **Buyer:** firms registered for VAT. **Recurrence:** month.
- **Includes:** both ledgers, the return, protocols for reverse charge, a nil return when there is no activity.
- **Request:** `invoice`, `credit_note`, `debit_note`, `foreign_invoice`, `customs_import_declaration`, `cash_register_daily_report`, `sales_report_art119`,
  `utility_bill`.
- **Deadlines:** **`vat_return_monthly`**, `vat_payment_monthly`.
- **Price:** usually inside the bookkeeping tier; the return alone €30 `[P15]`; +€30 a month for VAT `[P10]`. Nil return: €6 `[P18]`, €25.56 `[P24]`, €30 `[P15]`, €50 `[P6]`,
  €80 `[P1]`.
- **Who:** assistant; second; client. **Records:** job, deadline, request, file, poa, kep.
- **Steps:** 1) collect documents by the 5th; 2) check gaps in own numbers; 3) find foreign suppliers without a protocol; 4) check customs VAT is paid; 5) decide the credit for cars and
  entertainment; 6) build the ledgers; 7) compare totals with the return's cells; 8) check partners' numbers; 9) second person reviews; 10) client sees the amount; 11) file by the 14th; 12) store the proof and send the payment details.

### `vies_monthly`

**VIES-декларация** · Recapitulative statement

- **Buyer:** firms selling goods or services to businesses in the Union. **Recurrence:** month with such supplies.
- **Includes:** check of numbers, totals per partner, proof of transport.
- **Request:** `invoice`, `cmr`, `ics_receipt_confirmation`, `delivery_note`.
- **Deadlines:** `vies_declaration_monthly`.
- **Price:** an extra to the monthly fee, amount not published `[P3]`.
- **Who:** assistant; second. **Records:** job, deadline, file.
- **Steps:** 1) list zero-rated supplies to the Union; 2) check each VAT number and keep the result; 3) check the transport proof; 4) sum per partner and kind; 5) compare with the cells of
  the return; 6) review; 7) file with the return; 8) store the proof.

### `intrastat_monthly`

**Интрастат** · Intrastat

- **Buyer:** firms over a flow's threshold. **Recurrence:** month.
- **Includes:** threshold watch, commodity codes, mass, the declaration, nil declarations.
- **Request:** `foreign_invoice`, `invoice`, `cmr`, `delivery_note`.
- **Deadlines:** `intrastat_declaration_monthly`.
- **Price:** by rows: nil €15.34 (leva figure in a 2026 list), up to 2 €50, 5 €75, 10 €120, +€5 each more `[P15]`; €40 for up to 10 documents `[P27]`; €10.23–51.13 `[P24]`.
- **Who:** assistant; second. **Records:** job, deadline, file.
- **Steps:** 1) check both running totals against the threshold; 2) list arrivals and dispatches; 3) give each line a commodity code; 4) add mass, unit, country and transport; 5) compare with the VAT ledgers; 6) review; 7) file; 8) store the proof; 9) answer the authority's questions.

### `oss_quarterly`

**Режим в Съюза, OSS** · One-stop shop

- **Buyer:** shops and digital sellers to consumers in the Union. **Recurrence:** quarter.
- **Includes:** registration, sales per country and rate, return, payment in euro.
- **Request:** `online_payout_report`, `invoice`, `alternative_sale_document`, `waybill`.
- **Deadlines:** `oss_return_quarterly` (does **not** move for a non-working day).
- **Price:** registration €100, return €100 for up to 100 documents `[P27]`; registration €100 `[P28]`.
- **Who:** accountant; second. **Records:** job, deadline, poa.
- **Steps:** 1) check the threshold and the registration; 2) sum sales per country; 3) apply the rate of each country; 4) convert other currencies at the last-day rate; 5) add corrections of old
  quarters; 6) review; 7) file, also when nil; 8) send the payment details with the return's number; 9) keep the records for the long period the regime asks `[verify]`.

### `vat_registration`

**Регистрация и дерегистрация по ЗДДС** · VAT registration and deregistration

- **Buyer:** firms and persons near the threshold, buying services from abroad, or leaving. **Recurrence:** event.
- **Includes:** the right ground, turnover statement, application, the authority's check, the first or last return.
- **Request:** `sales_ledger`, `bank_statement`, `rental_contract`, `service_contract`, `foreign_invoice`, `power_of_attorney`, `vat_registration_act`.
- **Deadlines:** `vat_registration_application`.
- **Price:** free for clients `[P9]`; €71.81–103.63 `[P26]`; €80 `[P10]`; €100 `[P8]`; €130 `[P27]`; €260 `[P22]`; €400 voluntary `[P21]`.
- **Who:** accountant; second. **Records:** entity, job, poa, letter.
- **Steps:** 1) compute the turnover of twelve months; 2) pick the ground; 3) prepare the application and statement; 4) review; 5) file in 7 days; 6) prepare papers for the check; 7) answer the
  request; 8) receive the act and set the date on the entity; 9) list assets for the credit; 10) start or stop `vat_monthly`.

### `vat_refund`

**Възстановяване на ДДС, местно и от чужбина** · VAT refund, domestic and foreign

- **Buyer:** exporters, investors, carriers with foreign invoices. **Recurrence:** event.
- **Includes:** the refund path, papers for the check, the claim through the portal for tax paid in other states.
- **Request:** `purchase_ledger`, `invoice`, `foreign_invoice`, `payment_order`, `nra_document_request`, `customs_export_declaration`, `nra_offset_act`.
- **Deadlines:** `foreign_vat_refund_claim`, `letter_response`.
- **Price:** preparation of a check €50 `[P27]`; 3% of the refund `[P26]`; foreign refund €102.26 + 4%, and €51.13 a country `[P14]`.
- **Who:** accountant; partner. **Records:** job, letter, file, poa.
- **Steps:** 1) name the reason for the refund; 2) check debts that will be set off; 3) prepare invoices and payments in order; 4) review the largest suppliers; 5) answer the request in time; 6) follow the term; 7) check the act; 8) match the money; 9) for foreign tax, file one claim per state.

### `customs_import_file`

**Внос, износ и EORI** · Import, export and EORI

- **Buyer:** importers and exporters outside the Union. **Recurrence:** event.
- **Includes:** the EORI number, landed cost, VAT at import, proof of export. The customs declaration itself is an agent's work.
- **Request:** `customs_import_declaration`, `customs_payment_document`, `customs_export_declaration`, `foreign_invoice`, `cmr`, `eori_certificate`.
- **Deadlines:** those of `vat_monthly`.
- **Price:** EORI €100 `[P8]` `[P28]`; import and export +30% of the monthly fee `[P15]`.
- **Who:** assistant; accountant reviews. **Records:** entity, job, file.
- **Steps:** 1) check or request the EORI number; 2) collect declaration, invoice and transport; 3) check the importer's name; 4) check duty and VAT are paid; 5) compute the landed cost; 6) enter the declaration in the purchase ledger; 7) for export, get the exit confirmation; 8) review.

## 4. Payroll and personnel

### `payroll` (pack)

**ТРЗ и месечни осигуровки** · Payroll and contributions

- **Buyer:** employers. **Recurrence:** month.
- **Includes:** pay sheet, payslips, declarations 1 and 6, payment amounts, garnishments.
- **Request:** `timesheet`, `leave_order`, `sick_note`, `employment_contract`, `employment_amendment`, `bailiff_garnishment`, `management_contract`.
- **Deadlines:** **`declaration_1_monthly`**, **`declaration_6_monthly`**, `contributions_payment_monthly`.
- **Price:** per employee a month: €8.18–10.23 `[P14]`, €12 `[P22]`, €15–25 `[P15]`, €16–18 and €100 a year `[P8]`, €18–27 `[P23]`, €20 `[P13]` `[P27]`. Often one to five employees are in the
  bookkeeping tier.
- **Who:** assistant (payroll); second; client. **Records:** job, deadline, request, file, poa.
- **Steps:** 1) ask for timesheets and changes; 2) check that each new contract is entered in the register; 3) enter leave and sick days; 4) apply garnishments within the limit; 5) compute; 6) check
  minimum and maximum insurable income; 7) compare with last month; 8) second person reviews; 9) client approves; 10) send payslips and payment list; 11) file both declarations; 12) match
  the payments.

### `civil_contracts`

**Граждански договори** · Civil contracts

- **Buyer:** firms paying people without employment. **Recurrence:** event.
- **Includes:** contract, contributions and tax, statement of paid sums, declarations.
- **Request:** `civil_contract`, `contractor_insurance_declaration`, `acceptance_protocol`, `payment_order`.
- **Deadlines:** **`declaration_1_monthly`**, **`declaration_6_monthly`**, `withholding_tax_declaration`.
- **Price:** €15.34 a contract, €35.79 with statement and declarations (leva list) `[P20]`; €5.11 `[P30]` (leva list).
- **Who:** assistant; second. **Records:** job, file, request.
- **Steps:** 1) check that the work is not employment; 2) get the contractor's insurance declaration; 3) draw up the contract; 4) on payment, compute contributions and tax; 5) issue the
  statement; 6) review; 7) include it in the declarations; 8) send the payment amounts; 9) keep the data for the yearly report.

### `employment_contract_docs`

**Назначаване, промяна и освобождаване** · Hiring, change and termination papers

- **Buyer:** employers. **Recurrence:** event.
- **Includes:** contract, additional agreement, termination order, entry in the employment register, foreigners' permits.
- **Request:** `employment_contract`, `employment_amendment`, `termination_order`, `work_fitness_certificate`, `foreign_worker_permit`, `job_description`,
  `employment_record_protocol`.
- **Deadlines:** `employment_record_change`, `employment_record_termination`, `permit_expiry`.
- **Price:** €5 a case `[P18]`; €25.56 (leva list) `[P20]`; foreign workers +€75 a month `[P8]`.
- **Who:** assistant (payroll); second for termination. **Records:** job, file, request, poa.
- **Steps:** 1) collect data without copying the identity card; 2) check permit and medical note; 3) check pay against the minimum; 4) prepare the document; 5) have both sign; 6) enter it in the register
  **before the first working day**; 7) store the accepted protocol; 8) on termination, compute the compensation and check the ground; 9) update payroll.

### `hr_files`

**Трудови досиета и вътрешни правила** · Personnel files and internal rules

- **Buyer:** employers, often before an inspection. **Recurrence:** once, then year.
- **Includes:** complete files, internal labour rules, pay rules, leave schedule.
- **Request:** `internal_labour_rules`, `job_description`, `employment_contract`, `leave_request`, `work_book`, `work_fitness_certificate`.
- **Deadlines:** none; a yearly review job.
- **Price:** €7.67 a set of rules (leva list) `[P17]`.
- **Who:** assistant; accountant reviews. **Records:** job, file, request.
- **Steps:** 1) list employees and required papers; 2) mark what is missing; 3) ask for it; 4) prepare the rules from the firm's template; 5) client adopts them; 6) employees sign; 7) restrict access to the
  files; 8) check retention, 50 years for pay records; 9) repeat yearly.

### `sick_leave_processing`

**Болнични, майчинство и НОИ** · Sick notes, maternity and the insurance institute

- **Buyer:** employers, self-insured persons. **Recurrence:** month with such cases.
- **Includes:** certificates to the institute, corrections, the answers received.
- **Request:** `sick_note`, `noi_annex_1`, `maternity_application`, `child_birth_certificate`, `bank_account_certificate`.
- **Deadlines:** `noi_certificates_monthly`.
- **Price:** no separate price found; part of payroll.
- **Who:** assistant (payroll); second. **Records:** job, file (restricted), deadline.
- **Steps:** 1) register the paper and its date; 2) check number, dates and employer without reading the diagnosis; 3) check whether it continues an earlier one; 4) pay the employer's days; 5) build
  the certificate; 6) review; 7) file by the 10th; 8) read the answer and correct within 3 working days; 9) store the number.

### `employer_annual_reports`

**Годишни задължения на работодателя** · Employer's yearly reports

- **Buyer:** everyone who paid people. **Recurrence:** year.
- **Includes:** yearly tax reconciliation, income reports, certificates on request.
- **Request:** `sb_45_1`, `donation`, `voluntary_pension_certificate`, `telk_decision`, `children_relief_declaration`.
- **Deadlines:** `employer_annual_reconciliation`, `declaration_6_reconciliation`, `income_report_art73`.
- **Price:** €5 a yearly declaration `[P18]`; €40 a declaration `[P15]`.
- **Who:** assistant (payroll); second. **Records:** job, deadline, file.
- **Steps:** 1) ask employees for relief papers in December; 2) check where each has the main contract; 3) recompute the yearly tax; 4) withhold or return the difference; 5) file declaration 6 for it; 6) build both income reports; 7) agree them with the declarations of the year; 8) review; 9) file; 10) issue certificates on request within 14 days.

### `health_and_safety_file`

**Документи по безопасност и здраве при работа** · Health and safety papers

- **Buyer:** small employers. **Recurrence:** year and event.
- **Includes:** yearly declaration, briefing records, link to the occupational health service, accident papers.
- **Request:** `osh_declaration`, `safety_briefing_record`, `service_contract`, `work_accident_declaration`.
- **Deadlines:** `working_conditions_declaration`, `work_accident_report`.
- **Price:** €80 a declaration `[P22]`.
- **Who:** assistant; accountant reviews. The risk assessment is a specialist's work. **Records:** job, file, deadline.
- **Steps:** 1) check for changes since the last declaration; 2) file it if there are any; 3) check the health-service contract; 4) check briefing records per employee; 5) list gaps for the client; 6) for an accident, note the time and start the report; 7) file it within the term; 8) store the decision.

## 5. Year end, corporate tax and reports

### `annual_accounts` (pack)

**Годишно приключване, ГФО и декларация по чл. 92 ЗКПО** · Annual accounts and corporate return

- **Buyer:** companies, associations with trade. **Recurrence:** year.
- **Includes:** closing, statements, corporate return, expense tax, publication in the register.
- **Request:** `trial_balance`, `inventory_list`, `balance_confirmation`, `loan_schedule`, `depreciation_schedule`, `owner_decision`, `insurance_policy`.
- **Deadlines:** **`annual_corporate_return`**, **`financial_statements_publication`**, `annual_corporate_tax_payment`, `expense_tax_annual`.
- **Price:** one monthly fee, €300–1 000 for others `[P8]`; €150–200 with return and statistics `[P15]`; from €150 `[P21]`; from €168.39 `[P26]`; €300 `[P27]`; €400–800 `[P22]`. Publication €40.93 `[P26]`,
  €80 `[P27]`, €100 `[P14]`.
- **Who:** accountant; partner; client. **Records:** job, deadline, request, entity (size class), journal, poa.
- **Steps:** 1) set the size class and the audit duty; 2) send the year-end request; 3) agree bank, tax and loan balances; 4) count stock and cash; 5) review receivables; 6) close the year; 7) adjust for tax; 8) compute the expense tax, also with a loss; 9) build statements and notes; 10) partner reviews; 11) client signs, the return is filed; 12) after approval by the owners, publish.

### `no_activity` (pack)

**Декларация за липса на дейност** · No-activity declaration

- **Buyer:** dormant companies. **Recurrence:** once, for the first inactive year (corporate skill); a yearly check that the firm stayed inactive.
- **Includes:** test that there was no activity, the declaration in the register, what else stays due.
- **Request:** `bank_statement`, `company_status_certificate`, `trial_balance`, `power_of_attorney`.
- **Deadlines:** **`no_activity_declaration`**. The corporate skill reads the duty as not covering sole traders; the pack still lists them.
- **Price:** €77.72 `[P26]`; €115 with NSI `[P1]`; €120 `[P10]`; €25.56 (leva list) `[P30]`.
- **Who:** assistant; second. **Records:** entity, job, deadline, poa.
- **Steps:** 1) check bank, VAT and pay for any movement; 2) check whether an earlier declaration exists; 3) if there was activity, switch to `annual_accounts`; 4) prepare the declaration; 5) client signs; 6) file; 7) store the proof; 8) set next year's check.

### `corporate_advances`

**Авансови вноски за корпоративен данък** · Corporate-tax advances

- **Buyer:** companies over the sales limits. **Recurrence:** month or quarter by class.
- **Includes:** class of the payer, forecast, declaration, reminders, a change in autumn.
- **Request:** `corporate_tax_return`, `trial_balance`, `corporate_advance_declaration`.
- **Deadlines:** `corporate_advance_declaration`, `corporate_advance_monthly`, `corporate_advance_monthly_q1`, `corporate_advance_monthly_december`, `corporate_advance_quarterly`,
  `corporate_advance_quarterly_q3`, `corporate_advance_change`.
- **Price:** no price found; part of the monthly service.
- **Who:** accountant; second. **Records:** entity, job, deadline.
- **Steps:** 1) read net sales two years back; 2) set the class; 3) forecast the profit; 4) file the declaration; 5) send amounts and dates; 6) match the payments; 7) in autumn, compare forecast and result; 8) file a change when it pays.

### `dividend_distribution`

**Разпределяне на дивидент** · Dividend distribution

- **Buyer:** owners. **Recurrence:** event.
- **Includes:** test that profit may be paid out, decision, tax, declaration, payment papers.
- **Request:** `financial_statements`, `owner_decision`, `bank_account_certificate`, `tax_declaration_4001`.
- **Deadlines:** `dividend_tax_payment`, `withholding_tax_declaration`.
- **Price:** no separate price found; a declaration €40 `[P15]`.
- **Who:** accountant; partner. **Records:** entity, job, file, deadline.
- **Steps:** 1) check that the statements are approved; 2) check profit, losses and reserves; 3) draft the decision; 4) compute the tax by kind of recipient; 5) partner reviews; 6) owner signs; 7) pay and
  store the proof; 8) file the declaration; 9) pay the tax; 10) post it.

### `withholding_tax`

**Данък при източника и спогодби** · Withholding tax and treaty relief

- **Buyer:** firms paying foreign persons, or fees and rent to people. **Recurrence:** quarter.
- **Includes:** kind of income, rate, treaty proof, declaration.
- **Request:** `foreign_invoice`, `foreign_residence_certificate`, `service_contract`, `rental_contract`, `payment_order`.
- **Deadlines:** `withholding_tax_declaration`.
- **Price:** €50 a declaration for rent `[P22]`; €40 `[P15]`.
- **Who:** accountant; second, partner when a treaty is used. **Records:** job, deadline, file.
- **Steps:** 1) list payments of the quarter abroad and to people; 2) name the kind of income; 3) check the treaty and the residence certificate; 4) test the limit under which proof is kept and not filed `[verify]`; 5) compute; 6) review; 7) file; 8) send the payment details; 9) give the recipient a certificate.

### `nsi_annual_report`

**Годишен отчет за дейността пред НСИ** · Statistical annual report

- **Buyer:** active companies, sole traders, associations. **Recurrence:** year.
- **Includes:** the forms of the entity's size, staff and activity data, filing.
- **Request:** `trial_balance`, `payroll`, `financial_statements`, `nsi_report`.
- **Deadlines:** `annual_activity_report_nsi`, `consolidated_activity_report_nsi`.
- **Price:** €40 `[P15]`; €25.56 (leva list) `[P17]`; often inside the year-end price.
- **Who:** assistant; accountant reviews. **Records:** entity, job, deadline, file.
- **Steps:** 1) pick the set of forms; 2) fill from the closed ledger; 3) add staff numbers; 4) split sales by activity and place; 5) run the portal's checks; 6) review; 7) file; 8) store the number.

## 6. Company registrations and papers

### `company_formation`

**Учредяване на ЕООД или ООД** · Company formation

- **Buyer:** founders, also foreign. **Recurrence:** once.
- **Includes:** name, documents, application by a person entitled to file, first registrations. Legal drafting belongs to a lawyer.
- **Request:** `beneficial_owner_declaration`, `source_of_funds_declaration`, `power_of_attorney`, `bank_account_certificate`, `articles_of_association`.
- **Deadlines:** `register_change` for the facts that follow.
- **Price:** €150 `[P12]`; €200 sole owner, €220–250 more partners, with fees `[P14]`; from €300 with fees `[P6]`; €499 `[P28]`; from €800 for a foreign founder `[P8]`; €850 `[P10]`; €1 500–2 400 `[P13]`.
- **Who:** accountant; partner; a lawyer files where the law asks. **Records:** proposal, aml, entity, job, poa.
- **Steps:** 1) run the client checks; 2) agree name, seat, activity, capital, manager; 3) check the name; 4) prepare the documents; 5) notary and capital account; 6) pay the state fee; 7) file; 8) answer
  instructions the same day; 9) after the entry, set rights at the NRA; 10) check VAT, contributions of the owner and beneficial owners; 11) sign the monthly engagement.

### `commercial_register_change`

**Промени в Търговския регистър** · Changes in the Commercial Register

- **Buyer:** companies. **Recurrence:** event.
- **Includes:** manager, address, activity, capital, share transfer, beneficial owners.
- **Request:** `company_status_certificate`, `articles_of_association`, `owner_decision`, `share_transfer_agreement`, `beneficial_owner_declaration`, `register_refusal`.
- **Deadlines:** `register_change`, `beneficial_owner_change`, `manager_resignation`, `articles_in_euro`.
- **Price:** €80 `[P22]`; €81.81–92.03 `[P14]`; €150 `[P28]`; address €250 `[P27]`. Share transfer: legal fee €180 plus notary and €7.67 state fee `[P32]`, €200 `[P28]`.
- **Who:** accountant; partner; a lawyer files where the law asks. **Records:** entity, job, poa, file.
- **Steps:** 1) read the present entry; 2) list the changed facts; 3) prepare decision and declarations; 4) for shares, check unpaid wages and contributions; 5) notary; 6) pay the fee; 7) file in 7 days; 8) watch the case
  daily; 9) answer instructions; 10) update the entity, bank and licences.

### `company_liquidation`

**Ликвидация и закриване** · Liquidation and closing

- **Buyer:** owners who stop. **Recurrence:** once, over months.
- **Includes:** decision, notice to creditors, balance sheets, returns, archive handover, deletion.
- **Request:** `owner_decision`, `trial_balance`, `nra_obligations_statement`, `payroll`, `termination_order`, `register_application`.
- **Deadlines:** `last_period_return`, `register_change`.
- **Price:** €306.78 sole owner, €332.34 more partners `[P14]`; from €1 500 `[P8]`; accounting part from €500 `[P21]`.
- **Who:** accountant; partner; a lawyer for the filing. **Records:** proposal, job, entity, deadline, file.
- **Steps:** 1) check debts, staff and assets; 2) choose the ordinary or the fast way; 3) decision and liquidator; 4) notice to the NRA; 5) invitation to creditors; 6) opening balance; 7) collect, pay, end contracts; 8) hand over pay records to the insurance institute; 9) final balance and returns; 10) deregister VAT and cash registers; 11) ask for deletion; 12) close the engagement and set retention.

### `registered_address`

**Адрес на управление и кореспонденция** · Registered address and mail

- **Buyer:** small and foreign-owned firms. **Recurrence:** year.
- **Includes:** address, receipt of letters, same-day notice.
- **Request:** `accounting_engagement_contract`, `beneficial_owner_declaration`, `power_of_attorney`.
- **Deadlines:** `letter_response` for each letter received.
- **Price:** €360 a year `[P27]`; €660 a year `[P8]`.
- **Who:** reception; partner accepts the client. **Records:** engagement, aml, letter, invoice.
- **Steps:** 1) run the client checks; 2) sign the contract; 3) register the address; 4) scan each letter on the day; 5) note the **date of service**; 6) open a job for letters from authorities; 7) renew or, at the end, ask
  the client to change the address.

### `certificates`

**Удостоверения и справки** · Certificates

- **Buyer:** firms before tenders, credit or work abroad; people. **Recurrence:** event.
- **Includes:** debts, tax residence, register status, turnover and income.
- **Request:** `power_of_attorney`, `nra_obligations_statement`, `foreign_tax_proof`.
- **Deadlines:** a promised date; the authority's 7 or 14 days are in the documents skill.
- **Price:** from €50 `[P8]`; €50 register status, €150 tax residence `[P28]`; residence €150 `[P27]`. State fees apart.
- **Who:** assistant; second for residence. **Records:** job, poa, file.
- **Steps:** 1) ask who needs it and by when; 2) pick the right certificate and year; 3) check the tax account and clear small debts; 4) check the power of attorney; 5) file the request; 6) note the due date; 7) check the text; 8) hand over and store.

## 7. Letters, checks and disputes

### `authority_letters`

**Писма и искания от НАП, НОИ и общината** · Letters from authorities

- **Buyer:** clients of the firm; others by the case. **Recurrence:** event.
- **Includes:** reading, term, answer, proof of sending.
- **Request:** `nra_letter`, `nra_document_request`, `nra_mismatch_notice`, `noi_order`, `municipality_letter`, `power_of_attorney`.
- **Deadlines:** `letter_response`.
- **Price:** cross-check €25.56 (leva list) `[P17]`; otherwise by the hour.
- **Who:** accountant; second. **Records:** letter, job, poa, file.
- **Steps:** 1) register the letter with the date of service; 2) set the term; 3) check who may answer; 4) list what is asked; 5) collect it from the files; 6) draft the answer; 7) second person reviews; 8) client agrees to
  facts and documents; 9) send and store the number; 10) follow the result.

### `authority_inspection`

**Съдействие при проверка на НАП, НОИ или Инспекцията по труда** · Support during an inspection

- **Buyer:** firms being checked. **Recurrence:** event.
- **Includes:** preparation, presence, answers, measures ordered.
- **Request:** `nra_check_order`, `nra_check_protocol`, `labour_inspection_protocol`, `payroll`, `employment_contract`, `cash_register_period_report`.
- **Deadlines:** `letter_response`, `inspection_measure_due`.
- **Price:** labour inspection €155.44 and €25.91 an employee `[P26]`; 20% of the monthly fee, at least €25.56 (leva list) `[P17]`.
- **Who:** accountant; partner. **Records:** letter, job, meeting, poa, file.
- **Steps:** 1) read scope and period; 2) name one contact; 3) collect the papers with a list; 4) look for weak points and tell the client; 5) hand over against a protocol; 6) attend; 7) read the protocol before it is signed; 8) enter each ordered measure with its date; 9) report that it is done.

### `tax_audit_representation`

**Защита при ревизия** · Representation in a tax audit

- **Buyer:** audited firms and people. **Recurrence:** event.
- **Includes:** strategy, documents, explanations, objection.
- **Request:** `nra_audit_order`, `nra_audit_report`, `nra_document_request`, `trial_balance`, `sales_ledger`, `purchase_ledger`, `power_of_attorney`.
- **Deadlines:** `letter_response`, `audit_objection`.
- **Price:** €200–350 `[P15]`; from €153.39 `[P26]` and €102.26 for each audited month `[P17]` (leva figures).
- **Who:** partner; second; a lawyer when needed. **Records:** proposal, letter, job, meeting, poa, file.
- **Steps:** 1) register the order and its term; 2) sign a separate engagement; 3) build the file for the audited period; 4) answer each request in time; 5) keep a list of all papers handed over; 6) review the
  report's findings one by one; 7) write the objection in 14 days; 8) client approves; 9) file; 10) read the act and advise on an appeal.

### `tax_appeal`

**Обжалване на актове и наказателни постановления** · Appeals

- **Buyer:** people and firms with an act or a penalty. **Recurrence:** event.
- **Includes:** term, grounds, papers for the lawyer, security for the debt. Court work belongs to a lawyer.
- **Request:** `nra_audit_act`, `nra_assessment_act`, `penalty_act`, `payment_order`, `power_of_attorney`.
- **Deadlines:** `audit_act_appeal`, `penalty_appeal_term`.
- **Price:** 10–20% of the interest at stake, at least €155.44 `[P26]`; 2.5% of the sum saved, at least €127.82 (leva list) `[P4]`.
- **Who:** partner with a lawyer. **Records:** letter, job, proposal, file.
- **Steps:** 1) note the date of service and compute the last day; 2) read the reasons; 3) estimate chance and cost; 4) client decides in writing; 5) ask for suspension if needed; 6) draft with the lawyer; 7) file through the
  issuing office; 8) store the proof; 9) follow the decision; 10) post the result.

### `tax_account_review`

**Проверка на данъчно-осигурителната сметка и разсрочване** · Tax account review and rescheduling

- **Buyer:** firms, freelancers, people with lapsed health insurance. **Recurrence:** event, or yearly.
- **Includes:** debts by kind, misplaced payments, set-off, missing health contributions, a payment plan.
- **Request:** `nra_obligations_statement`, `health_insurance_status`, `contribution_payment_order`, `nra_payment_invitation`, `power_of_attorney`.
- **Deadlines:** `letter_response`; dates of a payment plan by hand.
- **Price:** no price found.
- **Who:** assistant; accountant reviews. **Records:** job, poa, letter, file.
- **Steps:** 1) get the statement; 2) match it with returns filed; 3) match payments and find wrong codes; 4) list what is truly due; 5) compute missing health contributions; 6) propose payment, set-off or a plan; 7) client decides; 8) file the request; 9) check the account again after 30 days.

## 8. Advice, compliance and archive

### `tax_consultation`

**Данъчна и счетоводна консултация** · Consultation

- **Buyer:** anyone. **Recurrence:** event.
- **Includes:** a meeting and a short written summary.
- **Request:** documents by topic; none by default: `other`.
- **Deadlines:** none.
- **Price:** €80 an hour `[P27]`; €100 `[P6]`; €90 for 30 and €150 for 60 minutes `[P8]`; €120–150 for 60 minutes `[P13]`.
- **Who:** accountant or partner; none. **Records:** meeting, job, invoice.
- **Steps:** 1) take the question in writing; 2) check conflicts and client status; 3) agree fee and time; 4) read the papers and the law in force; 5) hold the meeting; 6) send a summary with facts, answer and limits; 7) invoice; 8) offer the service that follows.

### `tax_planning`

**Данъчно планиране и писмено становище** · Tax planning and written opinion

- **Buyer:** owners before a deal, a move or a new structure. **Recurrence:** once or year.
- **Includes:** compared options with figures, risks, a signed opinion.
- **Request:** `financial_statements`, `corporate_tax_return`, `articles_of_association`, `contract`.
- **Deadlines:** none; the date of the deal.
- **Price:** written opinion €700 `[P13]`.
- **Who:** partner; second. **Records:** proposal, meeting, job, file.
- **Steps:** 1) write down the facts and the goal; 2) check the client's file and aims for red flags; 3) list options; 4) compute tax and cost for each; 5) check anti-abuse rules; 6) note what is uncertain; 7) second person
  challenges it; 8) present; 9) client chooses in writing; 10) open jobs for the steps.

### `bank_credit_file`

**Документи за банков кредит или лизинг** · File for a loan or a lease

- **Buyer:** borrowers. **Recurrence:** event.
- **Includes:** statements in the bank's form, turnover and debt certificates, forecast.
- **Request:** `financial_statements`, `trial_balance`, `corporate_tax_return`, `tax_clearance_certificate`, `company_status_certificate`, `loan_schedule`.
- **Deadlines:** the bank's date.
- **Price:** €51.13 `[P24]`; an extra at others, amount not published `[P3]`.
- **Who:** accountant; second. **Records:** job, file, journal.
- **Steps:** 1) get the bank's list; 2) prepare interim statements; 3) order the certificates; 4) list existing loans and pledges; 5) build the forecast with the client's figures; 6) review; 7) client signs; 8) hand over
  and answer questions.

### `document_digitisation`

**Сканиране и архивиране на документи** · Scanning and archive

- **Buyer:** firms with paper archives, firms closing down. **Recurrence:** once, then month.
- **Includes:** collection, scanning, index, storage, return or destruction.
- **Request:** `invoice`, `payroll`, `contract`, `bank_statement`, `trial_balance`.
- **Deadlines:** `retention_review`.
- **Price:** no price found (`[P33]` sells it on quote); a ten-year electronic archive is inside one monthly fee `[P10]`; collection of papers €10.23–15.34 `[P4]` `[P24]` `[P26]`.
- **Who:** assistant; accountant samples. **Records:** file, job, request.
- **Steps:** 1) count and list the boxes; 2) agree index fields and quality; 3) take over by protocol; 4) scan and read the text; 5) sort by kind, year and party; 6) sample 5% for errors; 7) set retention and access; 8) return the
  paper; 9) destroy only with written consent and after the legal term.

### `aml_onboarding`

**Мерки по ЗМИП: проверка на клиент и вътрешни правила** · AML checks and internal rules

- **Buyer:** the firm itself for each client; clients who are obliged persons buy the rules. **Recurrence:** event, then review by risk.
- **Includes:** identification, owners, risk level, training record, internal rules.
- **Request:** `beneficial_owner_declaration`, `source_of_funds_declaration`, `company_status_certificate`, `articles_of_association`. The identity document is seen in the compliance record, not requested as a file.
- **Deadlines:** `aml_review`.
- **Price:** no price found.
- **Who:** accountant prepares; partner approves, never the same person. **Records:** aml, entity, contact, job.
- **Steps:** 1) identify the person or entity; 2) name the owners; 3) check political exposure and sanctions lists; 4) ask for the origin of funds when the risk asks; 5) set the risk level with a reason; 6) partner approves; 7) set the
  review date; 8) train staff and keep the record; 9) keep the data for five years after the end.

### `gdpr_documentation`

**Документи по защита на личните данни** · Data-protection papers

- **Buyer:** employers, shops, clinics; the firm itself with every client. **Recurrence:** once, then year.
- **Includes:** processor contract, records of processing, notices, breach plan. Legal opinions belong to a lawyer.
- **Request:** `data_processing_agreement`, `service_contract`, `internal_labour_rules`.
- **Deadlines:** `gdpr_yearly_review`; a breach has 72 hours (registrations skill).
- **Price:** no price for the papers found; an older registration service €100 `[P28]`.
- **Who:** accountant; partner. **Records:** job, file, engagement.
- **Steps:** 1) list what data is processed and why; 2) name processors and check contracts; 3) write the records of processing; 4) prepare notices for staff and customers; 5) set access and retention; 6) write the breach
  plan; 7) client adopts; 8) sign the processor contract with the firm; 9) review yearly.

## New deadline rules

Rows for keys used above that no sibling skill's table names. Periodic rows fit `deadlines.yaml`; event rows need the "N days after an event" rule type that
the registration and payroll skills also ask for. Check each date in the skill named before a rule ships.

| Rule key                                               | Kind    | Due                                              | Detail in                             |
| ------------------------------------------------------ | ------- | ------------------------------------------------ | ------------------------------------- |
| `vat_payment_monthly`                                  | month   | 14th of the next month                           | VAT skill                             |
| `vies_declaration_monthly`                             | month   | 14th of the next month                           | VAT skill                             |
| `intrastat_declaration_monthly`                        | month   | 14th of the next month; first one by the 20th    | VAT skill                             |
| `oss_return_quarterly`                                 | quarter | last day of the next month, never moved          | VAT skill                             |
| `contributions_payment_monthly`                        | month   | 25th of the next month                           | payroll skill                         |
| `noi_certificates_monthly`                             | month   | 10th of the next month                           | payroll skill                         |
| `employer_annual_reconciliation`                       | year    | 31 January                                       | payroll skill                         |
| `declaration_6_reconciliation`                         | year    | 25 February                                      | payroll skill                         |
| `income_report_art73`                                  | year    | 28 February                                      | payroll skill                         |
| `foreign_vat_refund_claim`                             | year    | 30 September `[verify]`                          | —                                     |
| `vat_registration_application`                         | event   | 7 days after the threshold; other grounds differ | VAT skill                             |
| `self_insured_event`                                   | event   | 7 days                                           | social-security skill                 |
| `employment_record_change`                             | event   | 3 days, and before work starts                   | payroll skill                         |
| `employment_record_termination`                        | event   | 7 days                                           | payroll skill                         |
| `work_accident_report`                                 | event   | 3 working days                                   | document catalogue `[D14]` `[verify]` |
| `letter_response`                                      | event   | the days printed in the letter, from service     | document catalogue                    |
| `inspection_measure_due`                               | event   | the date in the protocol                         | document catalogue                    |
| `audit_objection`                                      | event   | 14 days from service of the report               | document catalogue `[D23]`            |
| `audit_act_appeal`                                     | event   | 14 days from service of the act                  | document catalogue `[D24]`            |
| `penalty_appeal_term`                                  | event   | `[verify]`                                       | —                                     |
| `a1_expiry`, `permit_expiry`                           | event   | reminder before the end date                     | product rule                          |
| `aml_review`, `gdpr_yearly_review`, `retention_review` | event   | the firm's own cycle                             | product rule                          |

## Build order

1. **The eight pack keys** (`vat_monthly`, `payroll`, `self_insured`, `advance_tax`, `personal_return`, `sole_trader_return`, `annual_accounts`, `no_activity`): rules exist, so services
   and templates work at once.
2. **What every monthly client needs:** `bookkeeping_monthly`, `employment_contract_docs`, `civil_contracts`, `sick_leave_processing`, `authority_letters`, `accounting_takeover`,
   `aml_onboarding`.
3. **Periodic with known dates:** `vies_monthly`, `intrastat_monthly`, `oss_quarterly`, `withholding_tax`, `corporate_advances`, `employer_annual_reports`, `nsi_annual_report`, `patent_tax`, `local_taxes`.
4. **Personal profiles:** `rental_income_return`, `property_sale_return`, `investments_return`, `foreign_income_return`, `farmer_return`, `corrective_filing`.
5. **Event services**, once event deadlines exist: `vat_registration`, `freelancer_registration`, `company_formation`, `commercial_register_change`, `dividend_distribution`, `certificates`, `tax_audit_representation`,
   `authority_inspection`, `tax_appeal`, `company_liquidation`.
6. **The rest** by demand.

## What the product has today and what is missing

**Has:**

- practice-service: a service record per firm (`key`, `name`, `recurrence`, `defaultFee`, `description`), created by hand; engagements and proposals point to it by `serviceKey`. **No built-in services.**
- work-service: job templates (`serviceKey`, `recurrence`, either `dueRule` or `dueDaysAfterPeriod`, `leadDays`, checklist and tasks of up to 50) that generate jobs once per period; and a library of
  templates with a Bulgarian starter set that a firm adds on request with `POST /v1/templates/seed` (task lists for the yearly return and VAT, one checklist, one request list, two messages).
- tax-engine: `deadlines.yaml` links the eight pack keys to ten deadline rules and to entity kinds.

**Cheapest way to ship this catalogue:** data, not tables. One YAML file per country and version beside the rule packs, and two seed endpoints that copy the pattern of `POST /v1/templates/seed` (right `firm.manage`, on request,
existing keys skipped): `POST /v1/services/seed` in practice-service and `POST /v1/job-templates/seed` in work-service, both taking the chosen keys. No migration is needed for the services and the periodic templates.
Seed **no price**: show the ranges as help text at most; a fee is the firm's decision.

```yaml
# services/catalogue/BG/v1.yaml (proposal)
- key: vies_monthly
  name: { bg: VIES-декларация, en: Recapitulative statement }
  group: vat
  buyers: [company, sole_trader]
  recurrence: monthly
  jobTemplate:
    dueRule: vies_declaration_monthly
    leadDays: 14
    review: second_person
    checklist: [Списък на доставките към ЕС с нулева ставка, Проверка на ДДС номерата, ...]
    request: [invoice, cmr, ics_receipt_confirmation, delivery_note]
  verify: true
```

The steps above are in English as engineering text; the file needs reviewed Bulgarian and English wording.

**Missing:**

1. Recurrence `once` and `event` for job templates; today a template must be monthly, quarterly or yearly, so services of groups 6 and 7 can only seed the library's task lists.
2. A request list tied to a job template, each item with its `docType` (the request item has the field, but only the server fills it from the yearly pack).
3. The review rule and the preparer's role on a template.
4. Deadline rows: see the table above and the tables of the corporate and registration skills. A template with an unknown `dueRule` cannot be generated, so seed it with `dueDaysAfterPeriod` or wait for the row.
5. Pack corrections found by the corporate skill: `no_activity` must not cover sole traders and is due once; `advance_tax` does not fit a sole trader's business income.
6. Conditions on the entity: VAT registration, employees, sales two years back, Intrastat flows, OSS, vehicles, properties. The catalogue can then propose services to a client.
7. Pricing units: per document band, per employee, per return, percentage, minimum. Today `per_period`, `one_off`, `per_hour`.
8. Automatic generation of jobs on a schedule; today it runs when asked, and only for engagements that already have a job.
9. Firm-file kinds for registrations, personnel and assets. Employment contracts filed as `contracts` are kept 11 years by today's rule, while the payroll skill reads 50 years in the insurance code: decide before seeding
   `hr_files`.
10. A monthly SAF-T service is not in the catalogue, because no price list read offers it; the readiness check of document-service is the start for one.

## To verify

- Prices: every figure is a list price of one firm on one day; leva lists are old. No price was found for `investments_return`, `sick_leave_processing`, `corporate_advances`, `dividend_distribution`, `tax_account_review`,
  `document_digitisation`, `aml_onboarding`, `gdpr_documentation`, and none for the add-ons of `[P3]`.
- Dates marked in the table of new rules; the term for the appeal of a penalty; the limit under which treaty proof is not filed; the retention of OSS records.
- Which registrations an accountant may file alone, and which need an advocate or a notarised power of attorney (registrations skill).
- Checklists: have a practising accountant read each one before it is seeded.

## Sources

Public pages read on 27 December 2026. "Valid" is the date the page itself gives.

| Mark    | Page                                                                                                                                                                                                                                                      | Valid                                      |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `[P1]`  | <https://www.balancebg.com/ceni/>                                                                                                                                                                                                                         | 2027 list, without VAT                     |
| `[P2]`  | <https://schetovodni-uslugi-sofia.com/%D1%86%D0%B5%D0%BD%D0%B8/>                                                                                                                                                                                          | undated, in euro; used for the bands only  |
| `[P3]`  | <https://activplus.bg/%D1%86%D0%B5%D0%BD%D0%B8>                                                                                                                                                                                                           | 2027, with VAT                             |
| `[P4]`  | <https://www.schetovodstvo.bg/cenorazpis.html>                                                                                                                                                                                                            | old leva list (2013)                       |
| `[P5]`  | <https://burgas-consulting.com/prices/>                                                                                                                                                                                                                   | old leva list (2017); scope only           |
| `[P6]`  | <https://tsgaccounting.eu/schetovodni-uslugi-ceni/>                                                                                                                                                                                                       | 2026, without VAT                          |
| `[P7]`  | <https://www.mgisofia.com/prices.html>                                                                                                                                                                                                                    | services and price factors, no prices      |
| `[P8]`  | <https://plameli.com/en/pricing/>                                                                                                                                                                                                                         | 1 January to 31 December 2026, without VAT |
| `[P9]`  | <https://salamar.bg/price-list/>                                                                                                                                                                                                                          | undated, in euro                           |
| `[P10]` | <https://legarithm.io/bulgaria/accounting-services/>                                                                                                                                                                                                      | updated 22 December 2026, without VAT      |
| `[P11]` | <https://pfh.bg/en/>                                                                                                                                                                                                                                      | undated; tiers only                        |
| `[P12]` | <https://buh.bg/en/accounting-services/>                                                                                                                                                                                                                  | undated, in euro                           |
| `[P13]` | <https://www.bulgarian.llc/accounting-services-in-bulgaria-personalized-solutions-and-pricing/>                                                                                                                                                           | reviewed 13 December 2026                  |
| `[P14]` | <https://www.atlasconsult.bg/prices.php>                                                                                                                                                                                                                  | undated, in euro                           |
| `[P15]` | <https://www.tera-bg.com/prices.php>                                                                                                                                                                                                                      | from 1 January 2026, without VAT           |
| `[P16]` | <http://www.accounting-sofia.com/pricing/>                                                                                                                                                                                                                | undated leva list                          |
| `[P17]` | <https://procount.alle.bg/%D1%86%D0%B5%D0%BD%D0%B8/%D1%86%D0%B5%D0%BD%D0%B8-%D0%B7%D0%B0-%D0%B5%D0%B4%D0%BD%D0%BE%D0%BA%D1%80%D0%B0%D1%82%D0%BD%D0%B8-%D1%81%D1%87%D0%B5%D1%82%D0%BE%D0%B2%D0%BE%D0%B4%D0%BD%D0%B8-%D1%83%D1%81%D0%BB%D1%83%D0%B3%D0%B8/> | undated leva list                          |
| `[P18]` | <https://www.online-schetovoditel.bg/%D1%86%D0%B5%D0%BD%D0%B8>                                                                                                                                                                                            | 2026, in euro                              |
| `[P19]` | <https://bgschetovodstvo.com/ceni-za-schetovodstvo>                                                                                                                                                                                                       | leva list of 2012–2013; scope only         |
| `[P20]` | <https://kostelbg.net/bg/ednokratni-shetovodni-uslugi-i-konsultasii>                                                                                                                                                                                      | undated leva list                          |
| `[P21]` | <https://bulgaria-for-business.com/bg/accounting/pricing/>                                                                                                                                                                                                | updated 21 December 2026, without VAT      |
| `[P22]` | <https://aic.bg/tseni/>                                                                                                                                                                                                                                   | 2026, without VAT                          |
| `[P23]` | <https://pmsolutions-bg.com/ceni-na-schetovodni-uslugi/>                                                                                                                                                                                                  | December 2026, without VAT                 |
| `[P24]` | <https://proficenter-bg.com/monthly-fees/>                                                                                                                                                                                                                | 2026, without VAT                          |
| `[P25]` | <https://www.mbbadvice.com/pages/uslugi/danuchni-uslugi-v-pomosht-na-fizicheski-lica>                                                                                                                                                                     | refers to returns for 2025                 |
| `[P26]` | <https://www.elan-consulting-bg.com/en/prices-for-accounting-services-bulgaria>                                                                                                                                                                           | updated 17 August 2024                     |
| `[P27]` | <https://companyinbulgaria.net/product/accounting-services/>                                                                                                                                                                                              | undated, in euro, without VAT              |
| `[P28]` | <https://www.bulgariancompanyformation.com/fees.html>                                                                                                                                                                                                     | undated, in euro                           |
| `[P29]` | <https://kantora.eu/registracii_firmi_chujdenci_angliiski.html>                                                                                                                                                                                           | 2009; scope only                           |
| `[P30]` | <https://commercialdocuments.bg/uslugi/schetovodni-uslugi>                                                                                                                                                                                                | 2026 page, prices in leva                  |
| `[P31]` | <https://schetovoditelibg.com/>                                                                                                                                                                                                                           | services, no prices                        |
| `[P32]` | <https://legalconsult.bg/taksi-targovski-registar-2026/> (state fees) and the share-transfer page cited as `[D16]` in the document catalogue                                                                                                              | October 2026                               |
| `[P33]` | <https://arhivi.net/scan-schetovodni-dokumenti/>                                                                                                                                                                                                          | scanning firm, on quote                    |

- AML papers of a practice: <https://www.innovires.com/blog/zmip-schetovoditeli.html>; data-protection papers: <https://www.innovires.com/en/blog/gdpr-narachnik-biznes.html>.
- Repository: `services/practice-service` (`ServiceCatalogue.kt`), `services/work-service` (`TemplateSeeds.kt`, `RecurringWork.kt`), the 2026 pack's `deadlines.yaml`, `firmretention/rules/BG/v1.yaml`, and the skills
  `bg-vat-and-ledgers`, `bg-payroll-and-insurance`, `bg-corporate-tax-and-accounts`, `bg-registrations-and-local-taxes`, `bg-accountant-workflows`.
