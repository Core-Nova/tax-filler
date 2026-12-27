---
name: bg-document-catalogue
description: Catalogue of the documents Bulgarian taxpayers, small companies and employers hand to an accountant (income, property, investments, reliefs, health, foreign income, social security, invoices, bank and cash, payroll, customs, contracts, assets, registrations, letters and acts), with a stable doc_type, issuer, form number, fields, recognition cues, checks, use, sensitivity, frequency and product state, plus the build order for the next scan templates with synthetic layouts. Use when adding a doc_type, a scan template, a sorting rule, a document request or a synthetic sample.
---

# Document catalogue

**Status:** engineering reference, not legal advice. Written 27 December 2026. The legal detail of each form stays in the
topic skills (`bg-source-documents`, `bg-accountant-workflows` and the VAT, payroll, corporate, registration and obligations skills); this file names
the document, what to read from it and what it is for.

## How to read the tables

- **What is confirmed.** A form number followed by a source mark (`[D1]`) was read on the page listed under Sources. The word
  `[verify]` in the form column covers the **whole row**: number, title strings and fields are then common practice and must
  be checked against the official form or a consented real sample before a template ships. Cues and fields of commercial
  documents have no official layout anywhere, so they are always practice.
- **Frequency** (high, medium, low) is an engineering estimate for a small practice, not a statistic.
- **doc_type** is snake_case and never renamed. Keys already in the product are kept: the 2026 pack's `documents.yaml`, the
  templates, and the sorting rules of `docscan/firmsort/rules/BG/v2.yaml` (`invoice`, `credit_note`, `debit_note`,
  `bank_statement`, `payroll_sheet`, `contract`, `nra_letter`). The sorter's `payroll_sheet` and the template's `payroll` are
  the same document: map one to the other, do not add a third key.
- **Field shorthand.** `doc` = `doc_number:text`, `doc_date:date`. `issuer` = `issuer_name:text`, `issuer_eik:eik`. `client` =
  `recipient_name:text`, `recipient_eik:eik`. `person` = `person_name:text`, `person_id:personal_id`. `period` =
  `period_from:date`, `period_to:date`. `vat3` = `tax_base:money`, `vat_amount:money`, `total_amount:money`. `cur` =
  `currency:text`. Types are those the templates have today (text, money, egn, personal_id, eik, iban, year, date,
  checkbox); `text#` is `text` with a digits or code pattern. There is no percent, quantity or VAT-number type: use
  `text#`.
- **Checks shorthand.** `sum` = total = base + VAT; `eik`, `iban`, `id` = checksum of `bg-identifiers-and-validation`.
  Rates never go in a template beyond what `invoice` has today; they belong to the rule packs.
- **Use:** `D` = values feed a computation, a ledger or a record; `E` = evidence only, kept and never computed from.
- **PII:** `biz` = company data, `pers` = personal data, `third` = also other people's, `spec` = special category (health,
  union, origin) or criminal data: restrict access and read the minimum.
- **Now:** `scanned` = a template exists; `typed` = the person types it; `sorted` = the firm sorter recognises the kind only;
  `missing` = nothing.
- **Feeds** names a filing, or a service key of [bg-service-catalogue](../service-catalogue/SKILL.md).

## 1. Personal income

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `sb_45_1` | Служебна бележка по чл. 45, ал. 1 ЗДДФЛ | Employer | образец № 1 (see `bg-source-documents`) | as in the pack | СЛУЖЕБНА БЕЛЕЖКА; трудови правоотношения; чл. 45, ал. 1 | base, tax ≤ 10% | form 2001 App. 1, 10 | D | pers | high | scanned |
| `sb_45_5` | Служебна бележка по чл. 45, ал. 5 ЗДДФЛ | Paying company | образец № 3 (same skill) | as in the pack | чл. 45, ал. 5; four code columns | tax ≤ 10% per column | App. 3, 4 | D | pers | medium | scanned |
| `smetka_izplateni_sumi` | Сметка за изплатени суми | Paying company | образец № 3а (same skill) | as in the pack | СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ | rows 3, 7, 8, 9 | App. 3, 4 | D | pers | high | scanned |
| `sb_45_7` | Служебна бележка по чл. 45, ал. 7 ЗДДФЛ | Paying company | образец № 4 (same skill) | payer, person, year, rows 601, 603 to 606, tax | чл. 45, ал. 7; други източници | tax ≤ 10% of the sum | App. 6 | D | pers | low | typed |
| `sb_45_4` | (retired, invented type) | — | — | — | — | — | — | — | — | — | retired |
| `nra_income_statement` | Справка от НАП за доходите | NRA portal | none published `[verify]` | up to 8 rows: payer, code, amount, contributions, tax | СПРАВКА ЗА ДОХОДИТЕ | per row | App. 1, 3 to 6 | D | pers | high | scanned (synthetic), typed |
| `own_business_income` | Доход от дейност без документ | The person | — | code, gross, payer | — | — | App. 3 | D | pers | medium | typed |
| `other_income` | Доход от други източници | The person | — | code, gross, payer, tax | — | — | App. 6 | D | pers | low | typed |
| `civil_contract` | Граждански договор | Parties | no official form `[verify]` | doc; issuer; person; subject:text; fee:money; term_to:date | ГРАЖДАНСКИ ДОГОВОР; възложител; изпълнител | id; eik | `civil_contracts`, App. 3 | E | pers | high | scanned (synthetic) |
| `contractor_insurance_declaration` | Декларация на изпълнителя за осигуряване | The contractor | ЗДДФЛ чл. 43, ал. 5 (payroll skill); no fixed layout `[verify]` | person; insured_elsewhere:checkbox; other_income:money; pensioner, self_insured:checkbox; signed_on:date | ДЕКЛАРАЦИЯ; осигуряване; чл. 43, ал. 5 | — | `civil_contracts` | D | spec | high | missing |
| `rental_contract` | Договор за наем | Parties | no official form `[verify]` | doc; landlord, tenant names and ids; property_address:text; monthly_rent:money; cur; period | ДОГОВОР ЗА НАЕМ; наемодател; наемател; наемна цена | id; eik | App. 4, `rental_income_return` | D | third | high | scanned (synthetic) |
| `rent_receipt` | Разписка за платен наем | Landlord | no official form `[verify]` | doc; payer:text; amount:money; month:text# | РАЗПИСКА; наем за месец | — | App. 4 | E | third | medium | missing |
| `dividend_certificate` | Документ за изплатен дивидент | Company | no official form `[verify]` | issuer; person; decision_date:date; gross:money; tax:money; net:money | дивидент; окончателен данък; чл. 38 | net = gross − tax | `dividend_distribution`; App. 8 when foreign | D | pers | medium | missing |
| `bank_interest_certificate` | Удостоверение за лихви по влог | Bank | bank's own `[verify]` | issuer; person; year; interest:money; tax:money | лихви; депозит; удържан данък | — | none for local accounts, App. 8 when foreign | E | pers | low | missing |
| `royalty_statement` | Отчет за авторски възнаграждения | Publisher, collecting society | issuer's own `[verify]` | issuer; person; period; gross:money; tax:money | авторско възнаграждение; отчет | — | App. 3 | D | pers | low | missing |
| `farm_subsidy_notice` | Уведомление за субсидия | State Fund Agriculture | `[verify]` | person or client; scheme:text; year; amount:money | ДЪРЖАВЕН ФОНД „ЗЕМЕДЕЛИЕ“; схема | — | App. 3, `farmer_return` | D | pers | low | missing |
| `income_register` | Книга за приходите на свободна професия | The person | `[verify]` | period; rows: date, document, payer, amount | КНИГА; приходи | sum of rows | App. 3 | D | third | medium | missing |
| `payslip` | Фиш за заплата | Employer | no official form `[verify]` | issuer; person; month:text#; gross, contributions, tax, net:money | ФИШ; за месец; чиста сума | net = gross − deductions | **not a source for the return**; loans, disputes | E | pers | high | missing (by decision) |
| `platform_seller_report` | Справка от платформа за продавач (DAC7) | Platform operator, by 31 January | no official form `[verify]` | person or client; year; quarters: gross, fees; platform:text | DAC7; Reportable seller; gross consideration | quarters sum to the year | App. 3 or 4 | D | pers | medium | missing |

## 2. Property and vehicles

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `notary_deed` | Нотариален акт (sale) | Notary | no fixed layout `[verify]` | deed_number:text#; volume:text; deed_date:date; property:text; price:money; tax_valuation:money; share:text# | НОТАРИАЛЕН АКТ; за покупко-продажба; том; дело | — | App. 5, `property_sale_return` | D | third | medium | typed |
| `property_acquisition_document` | Документ за придобиване на имот | Notary, developer, municipality, court | several `[verify]` | acquisition_basis:text; doc; price:money; share:text# | дарение; делба; наследство; съдебно решение | date before the sale | App. 5 | D | third | medium | typed inside `notary_deed` |
| `property_valuation_certificate` | Удостоверение за данъчна оценка | Municipality | чл. 264, ал. 1 ДОПК; no form number found `[D11]` | doc; property_id:text#; address:text; valuation:money; owners; debts:checkbox; valid_to:date | УДОСТОВЕРЕНИЕ ЗА ДАНЪЧНА ОЦЕНКА; чл. 264 | issued by 30 June → valid to 30 June, else 31 December (year's tax paid: 31 December) `[D11]` | property transfer, `local_taxes` | E | third | medium | scanned (synthetic) |
| `cadastral_sketch` | Скица или схема на имот | Cadastre agency | `[verify]` | property_id:text#; area:text#; address:text; valid_to:date | СКИЦА; СХЕМА; идентификатор | identifier has 5 groups at most | property files | E | third | low | missing |
| `preliminary_sale_contract` | Предварителен договор | Parties, agent | no official form `[verify]` | doc; price:money; deposit:money; deadline:date | ПРЕДВАРИТЕЛЕН ДОГОВОР; капаро | deposit ≤ price | property files | E | third | low | missing |
| `building_completion_document` | Акт обр. 15, 16, разрешение за ползване | Building authorities | акт обр. 15 / 16 `[verify]` | doc; address:text | Констативен акт; Разрешение за ползване | — | asset cost, relief dates | E | biz | low | missing |
| `vehicle_registration_certificate` | Свидетелство за регистрация на МПС, част I и II | Traffic police | EU harmonised codes `[verify]` | plate:text#; first_registration:date (B); vin:text# (E); make:text (D.1); owner_name:text; power_kw:text# | СВИДЕТЕЛСТВО ЗА РЕГИСТРАЦИЯ; EU codes A, B, D.1, E, P | VIN 17 characters without I, O, Q | `local_taxes`, `fixed_assets_monthly`, vehicle sale | D | pers | medium | missing |
| `vehicle_sale_contract` | Договор за покупко-продажба на МПС | Notary | no official form `[verify]` | doc; plate; vin; price:money; seller; buyer | покупко-продажба на МПС; рама № | VIN | App. 5 (vehicles held short), `local_taxes` | D | third | medium | missing |
| `vehicle_insurance_policy` | Полица гражданска отговорност, каско | Insurer | insurer's own `[verify]` | policy_number:text#; plate; period; premium:money | ЗАСТРАХОВАТЕЛНА ПОЛИЦА; Гражданска отговорност | period = 12 months | expense posting | D | pers | medium | missing |
| `local_tax_notice` | Съобщение за данък върху недвижимите имоти и такса битови отпадъци | Municipality | `[verify]` | party_number:text#; year; property_tax:money; waste_fee:money; vehicle_tax:money; iban; payment_code:text# | СЪОБЩЕНИЕ; ДНИ; ТБО; партиден № | instalments sum to the year; iban | `local_taxes` | D | pers | high | scanned (synthetic) |
| `local_tax_receipt` | Приходна квитанция за местни данъци | Municipality | `[verify]` | doc; amount:money; year | ПРИХОДНА КВИТАНЦИЯ; Община | — | `local_taxes` | E | pers | medium | missing |
| `local_tax_property_declaration` | Декларация по чл. 14 ЗМДТ | Owner, to the municipality | чл. 14; form number `[verify]` | doc; property_id; owners; acquired_on:date; areas | ДЕКЛАРАЦИЯ; чл. 14; ЗМДТ | — | `local_taxes` | E | third | medium | missing |
| `local_tax_vehicle_declaration` | Декларация по чл. 54 ЗМДТ | Owner | чл. 54 `[verify]` | doc; plate; power; owner | чл. 54; превозни средства | — | `local_taxes` | E | pers | low | missing |
| `patent_tax_declaration` | Декларация по чл. 61н ЗМДТ | The person | чл. 61н; by 31 January (registrations skill); form number `[verify]` | person; year; activity:text; objects | чл. 61н; патентен данък | — | `patent_tax` | D | pers | medium | missing |
| `tourist_tax_declaration` | Декларация по чл. 61р ЗМДТ | Accommodation provider | чл. 61р; by 31 January (registrations skill); form number `[verify]` | issuer; year; nights:text#; tax:money | чл. 61р; туристически данък; нощувки | tax = nights × rate | `local_taxes` | D | biz | low | missing |

## 3. Investments and crypto

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `broker_statement` | Годишен отчет на брокера | Broker | broker's own | as in the pack: one trade per item | English: Realised gains, ISIN, Proceeds, Cost | gain = proceeds − cost | App. 5 (508, 509), App. 8 | D | pers | high | scanned (synthetic), typed |
| `crypto_exchange_statement` | Отчет от крипто борса | Exchange | exchange's own `[verify]` | period; rows: asset, date, proceeds, cost, fee, cur | Transaction history; Capital gains; BTC, ETH | gain = proceeds − cost − fee | App. 5 (5082), `investments_return` | D | pers | medium | typed as `broker_statement` |
| `crypto_wallet_export` | Извлечение от крипто портфейл | Wallet software | CSV `[verify]` | rows: tx id, date, asset, quantity | tx hash; address | — | proves transfers and cost | E | pers | low | missing |
| `broker_dividend_report` | Отчет за дивиденти от брокера | Broker | broker's own `[verify]` | rows: isin, country, pay date, gross, withheld, cur | Dividends; Withholding tax | net = gross − withheld | App. 8 (8141 and others `[verify]`) | D | pers | high | scanned (synthetic) |
| `fund_statement` | Извлечение за дялове във фонд | Fund manager, bank | manager's own `[verify]` | issuer; person; fund:text; units:text#; value:money | договорен фонд; дялове; обратно изкупуване | value = units × price | App. 5 | D | pers | medium | missing |
| `government_bond_confirmation` | Потвърждение за сделка с ДЦК | Bank | bank's own `[verify]` | isin:text#; nominal:money; price:text#; settlement:date | ДЦК; емисия; номинал | ISIN check digit | App. 5 | D | pers | low | missing |
| `p2p_income_statement` | Отчет от платформа за споделено кредитиране | Platform | `[verify]` | period; interest:money; withheld:money; cur | Interest received; Tax statement | — | App. 6 (603), App. 9 | D | pers | low | missing |
| `share_transfer_agreement` | Договор за продажба на дружествени дялове | Notary, parties | no official form; notarised signatures and content `[D16]` | doc; company_eik:eik; shares:text#; price:money; seller; buyer | прехвърляне на дружествени дялове | eik | App. 5, `commercial_register_change` | D | third | medium | missing |
| `foreign_accounts_summary` | Справка за притежавани акции и дялове в чужбина | Broker, the person | none `[verify]` | rows: isin or company, country, count, acquired_on, cost | Holdings; Positions at 31 December | ISIN check digit | App. 8 Part I | D | pers | high | missing |
| `bnb_spb8` | Форма СПБ-8 | The person, to the Bulgarian National Bank by 31 March | СПБ-8 (obligations skill); layout `[verify]` | person; year; rows: country, kind, amount, cur | СПБ-8; Българска народна банка | rows sum | `investments_return` (side duty) | E | pers | low | missing |

## 4. Reliefs and family

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `donation` | Документ за дарение | Recipient | no official form | as in the pack | дарение; договор за дарение; дарител | eik | App. 10 IV | D | pers | medium | typed |
| `mortgage_bank_certificate` | Удостоверение за лихви по ипотечен кредит | Bank | bank's own | as in the pack | ипотечен кредит; платени лихви; първите 51 129,19 | relief interest ≤ all interest | App. 10 V | D | pers | medium | scanned (synthetic), typed |
| `mortgage_contract` | Договор за ипотечен кредит | Bank | bank's own `[verify]` | doc; issuer; principal:money; term_to:date; borrowers | ДОГОВОР ЗА ИПОТЕЧЕН КРЕДИТ | — | App. 10 V (conditions) | E | third | medium | missing |
| `home_repair_invoice` | Фактура за труд при ремонт на жилище | Contractor | invoice | as in the pack; labour apart from materials | ФАКТУРА; труд; ремонт | labour ≤ total | App. 10 VIII | D | pers | medium | typed |
| `voluntary_pension_certificate` | Удостоверение за вноски в доброволен пенсионен фонд | Pension company | company's own `[verify]` | issuer; person; year; contributions:money | допълнително доброволно пенсионно осигуряване | — | App. 10 (чл. 19) | D | pers | medium | typed (details) |
| `life_health_insurance_certificate` | Удостоверение за премии „Живот“, здравна застраховка | Insurer | insurer's own `[verify]` | issuer; person; year; premium:money; policy_number:text# | застраховка „Живот“; платени премии | — | App. 10 (чл. 19) | D | pers | medium | typed (details) |
| `pension_service_purchase` | Документ за внесени вноски за закупен стаж | NRA, NSSI, bank | `[verify]` | person; year; amount:money | чл. 9а КСО; осигурителен стаж | — | App. 10 (чл. 20) | D | pers | low | typed (details) |
| `child_birth_certificate` | Удостоверение за раждане | Municipality | civil-status form `[verify]` | child_name:text; child_id:egn; born_on:date; parents | УДОСТОВЕРЕНИЕ ЗА РАЖДАНЕ | id; date = ЕГН date | children relief; maternity | E | third | medium | missing |
| `marriage_certificate` | Удостоверение за граждански брак | Municipality | civil-status form `[verify]` | spouses; married_on:date | УДОСТОВЕРЕНИЕ ЗА СКЛЮЧЕН ГРАЖДАНСКИ БРАК | id | young families relief | E | third | low | missing |
| `children_relief_declaration` | Декларации по образци 2005 и 2006 | The claimant | образци 2005, 2006 (`bg-source-documents`) | generated from the details | Образец 2005; Образец 2006 | — | App. 10, attached | D | third | high | generated |
| `parent_declaration` | (retired) | — | — | — | — | — | — | — | — | — | retired |
| `guardianship_order` | Решение за настойничество, приемно семейство | Municipality, court | `[verify]` | doc; child; guardian | настойник; приемно семейство | id | children relief | E | spec | low | missing |

## 5. Health and disability

Read only what the relief or the payroll needs. **Never extract or store a diagnosis, an ICD code or a medical history**; blank
them on the page image where the product shows it to someone other than the person.

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `telk_decision` | Експертно решение на ТЕЛК или НЕЛК | Medical expert board | sample approved by the authorities, number `[verify]` | doc; person; percent:text#; valid_to:date or `пожизнен`:checkbox; onset:date | ЕКСПЕРТНО РЕШЕНИЕ; ТЕЛК; трайно намалена работоспособност | 0 to 100; relief asks ≥ 50 | чл. 18 relief, `payroll`, `patent_tax` | D (4 fields) | spec | medium | scanned (synthetic) |
| `sick_note` | Болничен лист | Doctor | unique number since 2015, register at the NSSI `[D9]` | sick_note_number:text#; person; employer_eik:eik; from:date; to:date; days:text#; continuation:checkbox | БОЛНИЧЕН ЛИСТ; уникален № | days = to − from + 1 | `sick_leave_processing` | D | spec | high | scanned (synthetic) |
| `work_fitness_certificate` | Карта за предварителен медицински преглед | Doctor | `[verify]` | person; fit:checkbox; doc_date | предварителен медицински преглед; годен | — | `hr_files` | E | spec | medium | missing |
| `disability_child_document` | Експертно решение за дете с увреждане | Medical expert board | `[verify]` | as `telk_decision` | вид и степен на увреждане | ≥ 50 | чл. 22г relief | D | spec | low | answers only |

## 6. Foreign income

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `foreign_tax_proof` | Документ за платен данък в чужбина | Foreign authority or payer | per country | as in the pack | tax certificate; income tax paid | tax ≤ income | App. 9, attached | D | pers | medium | typed |
| `foreign_wage_certificate` | Годишно удостоверение от чужд работодател | Foreign employer | per country, for example DE Lohnsteuerbescheinigung, UK P60 `[verify]` | country:text; employer:text; year; gross, tax, social:money; cur | Bruttoarbeitslohn; P60; Annual wage statement | tax ≤ gross | App. 1 or 9, `foreign_income_return` | D | pers | medium | scanned (synthetic) |
| `foreign_tax_assessment` | Чужд данъчен акт за годината | Foreign authority | per country `[verify]` | country; year; income, tax:money; cur | Steuerbescheid; Avis d'impôt; Tax assessment | — | App. 9 | D | pers | medium | missing |
| `foreign_pension_statement` | Удостоверение за чужда пенсия | Foreign pension body | per country `[verify]` | country; year; gross, tax:money; cur | Rente; pension statement | — | `foreign_income_return` | D | pers | medium | missing |
| `foreign_residence_certificate` | Чуждо удостоверение за местно лице | Foreign authority | per country `[verify]` | country; year; person or client; doc_date | certificate of residence; double taxation | — | `withholding_tax` (treaty relief) | E | pers | low | missing |
| `us_form_1042s` | Form 1042-S | US payer | IRS 1042-S `[verify]` | year; income_code:text#; gross, withheld:money | Form 1042-S; Foreign Person's U.S. Source Income | — | App. 8, 9 | D | pers | medium | missing |
| `a1_certificate` | Удостоверение А1 | Social security institution; in Bulgaria the NRA, 30 days `[D8]` `[verify]` | EU portable document A1 `[D10]` | person; period; country; employer:text; doc_number | A1; Координация на системите за социална сигурност | period ≤ 24 months `[verify]` | `a1_certificates`, `payroll` | E | pers | medium | missing |
| `u1_certificate` | Преносим документ U1 | Employment service of the last country `[D10]` | U1 `[D10]` | person; country; period | U1; unemployment benefits | — | unemployment claims | E | pers | low | missing |
| `s1_certificate` | Преносим документ S1 | Social security institution `[D10]` | S1 `[D10]` | person; country; from:date | S1; healthcare cover | — | health insurance status | E | pers | low | missing |
| `sworn_translation` | Заверен превод | Translator | — | language:text; doc_date; of_document:text | Превод от; заклет преводач | — | attached to foreign papers | E | pers | medium | missing |

## 7. Social security

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `self_insured_registration` | Декларация за регистрация на самоосигуряващо се лице | The person, to the NRA | образец ОКд-5 `[D6]`; within 7 days `[D7]` | person; bulstat:eik; event:text (starts, interrupts, resumes, ends); event_date:date; cover:text | ОКд-5; самоосигуряващо се лице; прекъсвам дейността | — | `freelancer_registration`, `self_insured` | D | pers | medium | missing |
| `declaration_1_file` | Декларация образец № 1 | Employer or person | образец № 1, Наредба Н-13 `[verify]` | person or employer; month; insurable_income:money; insured_type:text# | Декларация образец № 1; осигурен по код | month within year | `payroll`, `self_insured` | D | third | high | missing |
| `declaration_6_file` | Декларация образец № 6 | Employer or person | образец № 6 `[verify]` | issuer; month; rows: code, amount | Декларация образец № 6; дължими вноски | sum of rows | `payroll`, `self_insured` | D | biz | high | missing |
| `declaration_receipt_protocol` | Протокол за приета декларация | NRA portal | none found `[verify]` | incoming_number:text#; filed_at:date; form:text; result:text | входящ номер; протокол; приета | — | closes any filing job | D | biz | high | scanned (synthetic) |
| `insurable_income_statement` | Справка за осигурителния стаж и доход | NRA or NSSI | none found `[verify]` | person; year; rows: month, insurer, income, days | осигурителен доход; осигурителен стаж | days ≤ 31 | `pension_file`, base of the self-insured | D | pers | medium | missing |
| `up2_certificate` | Удостоверение за осигурителен доход | Insurer or NSSI | обр. УП-2, НПОС чл. 40 `[D5]` | issuer; person; rows: year or period, gross | УП-2; осигурителен доход | sum of rows | `pension_file` | D | pers | medium | missing |
| `up3_certificate` | Удостоверение за осигурителен стаж | Insurer or NSSI | обр. УП-3 `[verify]` | issuer; person; rows: period, position, category | УП-3; трудов стаж | periods do not overlap | `pension_file` | D | pers | medium | missing |
| `work_book` | Трудова книжка | Employer | paper book, replaced by the electronic record since 1 June 2025 `[D4]` | person; rows: employer, from, to, position | ТРУДОВА КНИЖКА | periods | `hr_files`, `pension_file` | E | pers | medium | missing |
| `health_insurance_status` | Справка за здравноосигурителен статус | NRA portal | none found `[verify]` | person; status:text; missing_months:text# | здравноосигурителен статус; липсващи вноски | — | `tax_account_review` | D | pers | medium | missing |
| `contribution_payment_order` | Платежно за осигуровки или данък | Bank | payment to the budget `[verify]` | amount:money; payment_code:text#; period; iban | Платежно нареждане за плащане от/към бюджета; вид плащане | iban | any filing with a payment | D | biz | high | missing |
| `noi_pension_decision` | Разпореждане за пенсия | NSSI | `[verify]` | doc; person; pension:money; from:date | РАЗПОРЕЖДАНЕ; пенсия; НОИ | — | contributions of a working pensioner | E | pers | medium | missing |
| `noi_benefit_statement` | Справка за изплатени обезщетения | NSSI | `[verify]` | person; period; benefit:text; amount:money | парично обезщетение; НОИ | — | explains gaps in income | E | spec | low | missing |

## 8. Identity and authority

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `identity_document` | Лична карта, паспорт | Ministry of Interior | — | **none read.** Record only: seen_by, seen_on, kind, valid_to | — | — | AML check in compliance-service | E | pers | high | by hand |
| `power_of_attorney` | Пълномощно | Client, notary | authority templates `[verify]` | principal; attorney; authority:text; scope:text; signed_on:date; expires_on:date; notary_number:text# | ПЪЛНОМОЩНО; упълномощавам; рег. № | expires after signed | `poa` record of practice-service | D | pers | high | typed (`poa`) |
| `kep_certificate` | Удостоверение за електронен подпис | Provider | — | holder:text; serial:text#; expires_on:date | Квалифицирано удостоверение; КЕП | in the future | `kep` record | D | pers | medium | typed (`kep`) |
| `beneficial_owner_declaration` | Декларация за действителен собственик | Client | чл. 59 ЗМИП sample `[verify]` | client; owners; share:text#; signed_on:date | действителен собственик; ЗМИП | shares ≤ 100 | `aml_onboarding`, `commercial_register_change` | D | third | high | missing |
| `source_of_funds_declaration` | Декларация за произход на средствата | Client | чл. 66 ЗМИП sample `[verify]` | person; amount:money; origin:text | произход на средствата | — | `aml_onboarding` | E | spec | medium | missing |
| `data_processing_agreement` | Споразумение за обработване на лични данни | Firm and client | none; GDPR art. 28 `[D12]` | parties; signed_on:date | обработващ; администратор; чл. 28 | — | `gdpr_documentation` | E | biz | high | missing |

What must **not** be stored: the PIN or the NRA PIK code, any password, the private key or the certificate file with a key,
a card number, a photograph or a scan of an identity document taken "to be safe". An AML copy, where the law asks for one, is
a restricted file of compliance-service with its own retention, never a scan template and never an attachment in chat.

## 9. Company purchase and sales documents

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `invoice` | Фактура | Supplier | no form; required content in ЗДДС чл. 114, 10-digit number `[D1]` | as the template; to add: tax_event_date:date, vat_rate:text#, zero_rate_basis:text, payment_method:text, iban, cur | ФАКТУРА; Оригинал; Данъчна основа | sum; eik; 10 digits | ledgers, `vat_monthly` | D | biz | high | scanned |
| `credit_note` | Кредитно известие | Supplier | ЗДДС чл. 115 (VAT skill) | doc; original_invoice_number:text#; original_invoice_date:date; issuer; client; reason:text; vat3 | КРЕДИТНО ИЗВЕСТИЕ; към фактура № | sum; number differs from the invoice | `vat_monthly` | D | biz | high | scanned (synthetic) |
| `debit_note` | Дебитно известие | Supplier | ЗДДС чл. 115 (VAT skill) | as `credit_note` | ДЕБИТНО ИЗВЕСТИЕ; към фактура № | sum | `vat_monthly` | D | biz | low | scanned (synthetic) |
| `proforma_invoice` | Проформа фактура | Supplier | none | doc; issuer; total_amount:money | ПРОФОРМА | — | never posted; warns the user | E | biz | medium | missing (negative cue) |
| `foreign_invoice` | Фактура от чужд доставчик | Foreign supplier | none | invoice_number:text; invoice_date:date; supplier_name:text; supplier_vat_id:text#; recipient_vat_id:text#; net, vat, total:money; cur; reverse_charge:checkbox | Invoice; VAT ID; Reverse charge | sum; VAT-id pattern per country | `vat_monthly`, protocol, `intrastat_monthly` | D | biz | high | scanned (synthetic) |
| `vat_protocol` | Протокол по чл. 117 ЗДДС | The client itself | ЗДДС чл. 117, ал. 2 (VAT skill) | doc; issuer; supplier_name; supplier_vat_id; invoice_ref:text; basis:text; vat3 | ПРОТОКОЛ; чл. 117; самоначисляване | sum | `vat_monthly` | D | biz | high | scanned (synthetic) |
| `sales_report_art119` | Отчет за извършени продажби | The client | ЗДДС чл. 119 `[verify]` | doc; month; issuer; vat3 | ОТЧЕТ ЗА ИЗВЪРШЕНИТЕ ПРОДАЖБИ; чл. 119 | sum | `vat_monthly` | D | biz | medium | missing |
| `fiscal_receipt` | Фискален бон | Shop | Н-18 чл. 26 and appendix 1; the QR code is a required element `[D2]` | issuer; receipt_number:text#; device_number:text#; date; time; total:money; vat_group totals | ФИСКАЛЕН БОН; ИН по ЗДДС; QR | QR total = printed total | `bookkeeping_monthly`, home repair relief | D | biz | high | scanned (synthetic) |
| `storno_receipt` | Сторно бон | Shop | Н-18 `[verify]` | as above; original_receipt:text# | СТОРНО; възстановяване | total < the original | posting | D | biz | low | missing |
| `cash_register_daily_report` | Дневен финансов отчет (Z отчет) | The client's fiscal device | Н-18 `[verify]` | issuer; site:text; device_number:text#; report_number:text#; date; turnover per VAT group; total:money; storno:money; cash, card:money | ДНЕВЕН ФИНАНСОВ ОТЧЕТ; с нулиране; оборот група Б | groups sum to total; payments = total; number +1 | `bookkeeping_monthly`, `vat_monthly` | D | biz | high | scanned (synthetic) |
| `cash_register_period_report` | Отчет на фискалната памет за период | Fiscal device | Н-18 `[verify]` | device_number; period; total:money; vat groups | ОТЧЕТ НА ФИСКАЛНАТА ПАМЕТ; съкратен | = sum of the daily reports | month and year end | D | biz | high | missing |
| `pos_settlement_report` | Отчет на ПОС терминал | Bank, acquirer | bank's own `[verify]` | terminal:text#; date; card_total:money; fee:money; net:money | ПОС; приключване; Settlement | net = total − fee | bank matching | D | biz | high | missing |
| `online_payout_report` | Отчет за плащания от платформа | Stripe, PayPal, marketplace | provider's own `[verify]` | period; gross, fees, refunds, payout:money; cur | Payout; Balance; Fees | payout = gross − fees − refunds | `bookkeeping_monthly`, `oss_quarterly` | D | third | medium | missing |
| `cod_transfer_report` | Отчет за наложен платеж (ППП) | Courier | courier's own `[verify]` | period; rows: waybill, amount, date; total:money; fee:money | пощенски паричен превод; наложен платеж | rows sum to total | e-shop posting | D | third | medium | missing |
| `delivery_note` | Стокова разписка | Supplier | none | doc; issuer; client; goods; total:money | СТОКОВА РАЗПИСКА; предал; приел | — | stock, supports the invoice | E | biz | medium | missing |
| `acceptance_protocol` | Приемо-предавателен протокол | Parties | none | doc; parties; subject:text; invoice_ref:text | ПРИЕМО-ПРЕДАВАТЕЛЕН ПРОТОКОЛ | — | revenue date, zero rate | E | biz | medium | missing |
| `purchase_from_individual` | Покупко-изплащателна сметка | The client | none `[verify]` | doc; person; goods; amount:money | ПОКУПКО-ИЗПЛАЩАТЕЛНА СМЕТКА; РКО | id | purchases from people | D | pers | low | missing |
| `utility_bill` | Фактура за ток, вода, телефон | Utility | is an invoice | as `invoice`; customer_number:text# | Клиентски номер; абонатен №; отчетен период | sum | expenses | D | biz | high | scanned (synthetic) |
| `alternative_sale_document` | Документ за продажба от е-магазин по чл. 52о Н-18 | E-shop | Н-18 чл. 52о `[D2]` | order_number:text#; seller; items; total:money; payment_ref:text# | чл. 52о; номер на поръчка | items sum to total | `ecommerce_accounting` | D | third | medium | missing |
| `sales_ledger` | Дневник за продажбите | Accounting software | ППЗДДС appendix 10, `PRODAGBI.TXT` (VAT skill) | month; issuer; rows; totals per column | ДНЕВНИК ЗА ПРОДАЖБИТЕ | columns equal the return's cells | `vat_monthly` | D | biz | high | missing |
| `purchase_ledger` | Дневник за покупките | Accounting software | ППЗДДС appendix 11, `POKUPKI.TXT` (VAT skill); customs declarations have code 07 `[D3]` | as above | ДНЕВНИК ЗА ПОКУПКИТЕ | as above | `vat_monthly` | D | biz | high | missing |
| `vat_return` | Справка-декларация по ЗДДС | The client | ППЗДДС appendix 13 (VAT skill) | issuer; month; output, input, due, refund:money | СПРАВКА-ДЕКЛАРАЦИЯ; клетка 50; клетка 60 | due = output − input | archive, check of the period | D | biz | high | missing |
| `vies_declaration` | VIES-декларация | The client | ППЗДДС appendix 14 (VAT skill) | issuer; month; rows: VAT id, goods, services; total | VIES-ДЕКЛАРАЦИЯ | rows sum to total | `vies_monthly` | D | biz | medium | missing |
| `oss_return` | Декларация по режим OSS | The client | EU common form `[verify]` | quarter; rows: country, rate, base, tax; total | OSS; режим в Съюза | rows sum to total | `oss_quarterly` | D | biz | low | missing |

## 10. Bank and cash

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `bank_statement` | Извлечение по сметка | Bank | bank's own | as the template; movements only through camt.053, camt.052, MT940 | ИЗВЛЕЧЕНИЕ ПО СМЕТКА; начално салдо | closing = opening + credit − debit | `bookkeeping_monthly`, cashless relief | D | third | high | scanned, import |
| `payment_order` | Платежно нареждане | Bank | bank's own `[verify]` | payer; payer_iban:iban; payee:text; payee_iban:iban; amount:money; cur; reason:text; executed_on:date | ПЛАТЕЖНО НАРЕЖДАНЕ; основание за плащане | iban; amount > 0 | proof of payment | D | third | high | scanned (synthetic) |
| `cash_receipt_order` | Приходен касов ордер | The client | commercial form `[verify]` | doc; issuer; received_from:text; amount:money; reason:text | ПРИХОДЕН КАСОВ ОРДЕР; броил | amount in words | cash book | D | third | medium | scanned (synthetic) |
| `cash_payment_order` | Разходен касов ордер | The client | commercial form `[verify]` | doc; issuer; paid_to:text; amount:money; reason:text | РАЗХОДЕН КАСОВ ОРДЕР; получил сумата | amount in words | cash book | D | third | medium | scanned (synthetic) |
| `cash_book` | Касова книга | The client | commercial form `[verify]` | issuer; day or period; opening, receipts, payments, closing:money | КАСОВА КНИГА | closing = opening + in − out | `bookkeeping_monthly` | D | biz | medium | missing |
| `expense_report` | Авансов отчет | Employee | commercial form `[verify]` | doc; person; advance, spent, balance:money; documents count | АВАНСОВ ОТЧЕТ; подотчетно лице | balance = advance − spent | `bookkeeping_monthly` | D | pers | medium | missing |
| `loan_agreement` | Договор за кредит или заем | Bank, owner | none `[verify]` | doc; lender; borrower; principal:money; rate:text#; period | ДОГОВОР ЗА КРЕДИТ; ДОГОВОР ЗА ЗАЕМ | — | posting, related-party notes | D | biz | medium | missing |
| `loan_schedule` | Погасителен план | Bank | bank's own `[verify]` | loan_ref:text; rows: due, principal, interest, payment, balance | ПОГАСИТЕЛЕН ПЛАН; остатък | payment = principal + interest; balance falls by principal | `loan_lease_schedules` | D | biz | medium | scanned (synthetic) |
| `bank_account_certificate` | Удостоверение за банкова сметка | Bank | bank's own `[verify]` | holder:text; iban; opened_on:date | удостоверява, че; титуляр на сметка | iban | refund account, sick pay | D | pers | medium | missing |
| `balance_confirmation` | Потвърждение на салда | Counterparty, bank | none `[verify]` | issuer; client; as_of:date; balance:money | ПОТВЪРЖДЕНИЕ НА САЛДО; към 31.12. | as_of = year end | `annual_accounts` | E | biz | medium | missing |
| `bank_fee_note` | Известие за такси и комисиони | Bank | bank's own `[verify]` | issuer; period; fee:money | такси и комисиони | — | expenses | D | biz | medium | missing |

## 11. Payroll and personnel

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `payroll` (sorter: `payroll_sheet`) | Ведомост за заплати | Employer | none | as the template (totals only) | ВЕДОМОСТ ЗА ЗАПЛАТИ | net = gross − contributions − tax | `payroll`, bookkeeping | D | third | high | scanned |
| `employment_contract` | Трудов договор | Employer | none; content in the Labour Code `[verify]` | doc; employer; person; position:text; job_code:text#; start_date:date; base_salary:money; hours:text#; leave_days:text#; probation_to:date | ТРУДОВ ДОГОВОР; чл. 67; длъжност; НКПД | id; eik; start ≥ signed | `employment_contract_docs` | D | pers | high | scanned (synthetic) |
| `employment_amendment` | Допълнително споразумение | Employer | none `[verify]` | doc; person; contract_ref:text; effective_on:date; new_salary:money | ДОПЪЛНИТЕЛНО СПОРАЗУМЕНИЕ; чл. 119 | effective ≥ contract | same | D | pers | high | scanned (synthetic) |
| `termination_order` | Заповед за прекратяване | Employer | none `[verify]` | doc; person; basis:text; end_date:date; leave_days_paid:text# | ЗАПОВЕД; прекратяване на трудово правоотношение | end ≥ contract start | same | D | pers | high | scanned (synthetic) |
| `employment_record_protocol` | Протокол за единен електронен трудов запис (ЕЕТЗ) | NRA | Приложение № 5 `[D4]` | incoming_number:text#; employer_eik; accepted, rejected:text#; date | единен електронен трудов запис; регистър на заетостта | none rejected | same | D | third | high | missing |
| `employment_notification_old` | Уведомление по чл. 62, ал. 5 КТ (to 31 May 2025) | Employer, NRA | Наредба № 5/2002, replaced on 1 June 2025 (payroll skill) `[verify]` | employer; person; incoming_number; event_date | УВЕДОМЛЕНИЕ; чл. 62, ал. 5 | event before 1 June 2025 | old files only | E | pers | medium | missing |
| `leave_request` | Молба за отпуск | Employee | none | person; kind:text; period; days:text# | МОЛБА; платен годишен отпуск | days within the period | `payroll` | D | pers | high | missing |
| `leave_order` | Заповед за отпуск | Employer | none | doc; person; kind; period; days | ЗАПОВЕД; отпуск | as above | `payroll` | D | pers | medium | missing |
| `timesheet` | Форма 76, присъствена форма | Employer | форма 76 `[verify]` | issuer; month; rows: person, days, hours, absences | ФОРМА 76; отработени дни | days ≤ working days | `payroll` | D | third | high | missing |
| `noi_annex_1` | Декларация за изплащане на обезщетения | Employee | Приложение № 1 НПОПДОО `[D9]` | person; iban; doc_date | Приложение № 1; парични обезщетения; банкова сметка | iban | `sick_leave_processing` | D | pers | medium | missing |
| `noi_annex_9` | Удостоверение към болничен лист | Employer, to the NSSI by the 10th of the next month `[D9]` | Приложение № 9 НПОПДОО `[D9]` | employer; person; sick_note_number; period; incoming_number | Приложение № 9 | sick-note number known | same | D | spec | high | missing |
| `noi_annex_10` | Удостоверение за майчинство и отглеждане на дете | Employer | Приложение № 10 НПОПДОО `[D9]` | as above | Приложение № 10 | — | same | D | spec | medium | missing |
| `noi_annex_11` | Удостоверение за самоосигуряващи се лица | Self-insured person | Приложение № 11 НПОПДОО `[D9]` | person; period; iban; incoming_number | Приложение № 11 | iban | same | D | spec | low | missing |
| `maternity_application` | Заявление-декларация за обезщетение до 410 дни | Employee | Приложение № 2 НПОПДОО `[D9]` | person; from:date; iban | чл. 50, ал. 1; 410 дни | iban | same | D | spec | medium | missing |
| `management_contract` | Договор за управление и контрол | Company | none `[verify]` | doc; client; person; fee:money; from:date | ДОГОВОР ЗА ВЪЗЛАГАНЕ НА УПРАВЛЕНИЕ | id; eik | `payroll` | D | pers | medium | missing |
| `salary_garnishment` | Запорно съобщение върху заплата | Bailiff, NRA | see section 16 | see `bailiff_garnishment` | ЗАПОРНО СЪОБЩЕНИЕ; трудово възнаграждение | — | `payroll`, `authority_letters` | D | spec | medium | missing |
| `business_trip_order` | Заповед за командировка | Employer | ordinance on trips in the country (ПМС 72/1986); sample `[D13]` `[verify]` | doc; person; destination:text; purpose:text; period; allowance:money | ЗАПОВЕД ЗА КОМАНДИРОВКА; дневни; квартирни | issued before it starts | `bookkeeping_monthly` | D | pers | medium | missing |
| `job_description` | Длъжностна характеристика | Employer | none | position; person; signed_on:date | ДЛЪЖНОСТНА ХАРАКТЕРИСТИКА | — | `hr_files` | E | pers | medium | missing |
| `safety_briefing_record` | Служебна бележка за начален инструктаж, книга за инструктаж | Employer | Наредба samples `[verify]` | person; kind; date | ИНСТРУКТАЖ; безопасност и здраве при работа | — | `health_and_safety_file` | E | pers | medium | missing |
| `internal_labour_rules` | Правилник за вътрешния трудов ред, правила за работната заплата | Employer | none | doc_date; approved_by:text | ПРАВИЛНИК; ВЪТРЕШНИ ПРАВИЛА | — | `hr_files` | E | biz | medium | missing |
| `osh_declaration` | Декларация по чл. 15 ЗЗБУТ | Employer | ЗЗБУТ чл. 15; by 30 April, only after a change (registrations skill); form number `[verify]` | issuer; year; incoming_number | чл. 15; здравословни и безопасни условия на труд | — | `health_and_safety_file` | E | biz | medium | missing |
| `work_accident_declaration` | Декларация за трудова злополука | Employer, to the NSSI | О-11/2006/НОИ, 3 working days `[D14]` `[verify]` | doc; employer; person; accident_on:date | ДЕКЛАРАЦИЯ ЗА ТРУДОВА ЗЛОПОЛУКА | — | `health_and_safety_file` | E | spec | low | missing |
| `foreign_worker_permit` | Разрешение за работа, единно разрешение, синя карта | Employment Agency, Migration | `[verify]` | person; employer; kind; valid_to:date | РАЗРЕШЕНИЕ; пребиваване и работа | in the future | `employment_contract_docs` | E | spec | low | missing |

## 12. Customs and transport

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `customs_import_declaration` | Митническа декларация за внос | Customs | data elements of customs law `[verify]` | mrn:text#; accepted_on:date; importer_name:text; importer_eik:eik; customs_value:money; duty:money; vat_base:money; vat:money | МИТНИЧЕСКА ДЕКЛАРАЦИЯ; MRN; внос | MRN 18 characters; base ≥ value + duty | purchase ledger code 07 `[D3]`, `customs_import_file` | D | biz | medium | scanned (synthetic) |
| `customs_export_declaration` | Митническа декларация за износ | Customs | MRN `[verify]` | mrn; exporter; value:money; exit_confirmed_on:date | износ; напускане на Съюза | exit date present | zero rate, `customs_import_file` | E | biz | medium | missing |
| `customs_payment_document` | Документ за платени мита и ДДС при внос | Customs, bank | `[verify]` | mrn; duty, vat:money; paid_on:date | Агенция „Митници“; вносна бележка | equals the declaration | VAT credit needs the tax paid by the importer `[D3]` | D | biz | medium | missing |
| `cmr` | Международна товарителница (ЧМР/CMR) | Carrier | CMR convention note `[verify]` | cmr_number:text#; sender; consignee; loaded_at:text; delivered_at:text; loaded_on, delivered_on:date; vehicle:text#; goods:text; weight:text#; signed_box_24:checkbox | CMR; международна товарителница; boxes 1 to 24 | delivery in another state; box 24 signed | zero rate, `intrastat_monthly` | E (dates D) | biz | medium | scanned (synthetic) |
| `ics_receipt_confirmation` | Писмено потвърждение за получаване на стоки в ЕС | Buyer | content in ППЗДДС чл. 45 `[D15]` | received_on:date; place:text; goods:text; vehicle:text#; handed_by, received_by:text | получих; в друга държава членка | all parts present | zero rate | E | third | medium | missing |
| `intrastat_declaration` | Интрастат декларация | The client | NRA system `[verify]` | issuer; month; flow:text; rows: CN code, country, value, mass | ИНТРАСТАТ; пристигания; изпращания | rows sum | `intrastat_monthly` | D | biz | low | missing |
| `waybill` | Товарителница в страната | Carrier, courier | carrier's own `[verify]` | waybill_number:text#; sender; recipient; date; cod_amount:money | ТОВАРИТЕЛНИЦА | — | supports deliveries | E | third | medium | missing |
| `vehicle_log` | Пътен лист | The client | `[verify]` | doc; plate; driver:text; km_start, km_end:text#; fuel:text# | ПЪТЕН ЛИСТ; километри | end > start; consumption within the norm | fuel expense | D | pers | medium | missing |
| `fuel_card_report` | Отчет по карта за гориво | Fuel company | supplier's own `[verify]` | period; rows: plate, date, litres, amount; total | карта за гориво; литри | rows sum to the invoice | fuel expense | D | biz | medium | missing |
| `eori_certificate` | Потвърждение за EORI номер | Customs | none found `[verify]` | eori:text#; client | EORI | BG + ЕИК | `customs_import_file` | D | biz | low | missing |

## 13. Contracts

`contract` is the sorter's general key; the finer keys below replace it only when a template or the person says so.

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `contract` | Договор (any) | Parties | none | doc; parties and ids; subject:text; amount:money; period | ДОГОВОР; днес; страните се споразумяха | eik | client file | E | third | high | sorted |
| `service_contract` | Договор за услуга, поръчка, изработка | Parties | none | as `contract`; payment_terms:text | възложител; изпълнител; услуга | eik | revenue, posting | E | biz | high | sorted as `contract` |
| `lease_contract` | Договор за лизинг | Leasing company | lessor's own `[verify]` | doc; lessor; asset:text; price, down_payment, monthly:money; months:text#; buyout:money | ДОГОВОР ЗА ЛИЗИНГ; лизингополучател | down + months × monthly + buyout ≈ total | `loan_lease_schedules` | D | biz | medium | missing |
| `lease_schedule` | Погасителен план по лизинг | Leasing company | lessor's own `[verify]` | as `loan_schedule`; vat:money | лизингова вноска; главница; лихва; ДДС | parts sum | same | D | biz | medium | scanned (synthetic) |
| `insurance_policy` | Застрахователна полица на имущество | Insurer | insurer's own `[verify]` | policy_number; insured; period; sum:money; premium:money | ЗАСТРАХОВАТЕЛНА ПОЛИЦА | — | prepaid expense | D | biz | medium | missing |
| `eu_grant_contract` | Договор за безвъзмездна помощ | Managing authority | programme's own `[verify]` | project_number:text#; beneficiary; grant:money; own_share:money; period | БЕЗВЪЗМЕЗДНА ФИНАНСОВА ПОМОЩ; ОП; ПНИИДИТ | grant + own = total | `eu_project_accounting` | D | biz | low | missing |
| `accounting_engagement_contract` | Договор за счетоводно обслужване | The firm | firm's own | client; services; fee:money; from:date | счетоводно обслужване | — | `engagement` record | D | biz | high | product record |

## 14. Fixed assets, stock and accounts

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `asset_commissioning_protocol` | Протокол за въвеждане в експлоатация | The client | none `[verify]` | doc; asset:text; cost:money; in_service_on:date; useful_life:text# | въвеждане в експлоатация; ДМА | cost = invoice base | `fixed_assets_monthly` | D | biz | medium | missing |
| `asset_disposal_protocol` | Протокол за брак | The client | none `[verify]` | doc; asset; book_value:money; reason:text | ПРОТОКОЛ ЗА БРАК; бракуване | — | same | D | biz | medium | missing |
| `depreciation_schedule` | Амортизационен план | Accounting software | none; two plans, accounting and tax `[verify]` | issuer; year; rows: asset, cost, rate, charge, book value | АМОРТИЗАЦИОНЕН ПЛАН; ДАП | book = cost − accumulated | same, `annual_accounts` | D | biz | high | missing |
| `inventory_list` | Инвентаризационен опис | The client | none `[verify]` | doc_date; site; rows: item, counted, booked, difference, value; total | ИНВЕНТАРИЗАЦИОНЕН ОПИС; МОЛ | difference = counted − booked | `stock_accounting` | D | biz | medium | missing |
| `stock_receipt` | Складова разписка | Warehouse | none | doc; supplier; rows; total | СКЛАДОВА РАЗПИСКА | sum | `stock_accounting` | D | biz | medium | missing |
| `stock_issue` | Искане за отпускане на материали | Warehouse | none | doc; purpose; rows; total | ИСКАНЕ; отпуснати | sum | same | D | biz | medium | missing |
| `trial_balance` | Оборотна ведомост | Accounting software | none | issuer; period; rows: account, opening, turnover, closing | ОБОРОТНА ВЕДОМОСТ; начално салдо; обороти | debit = credit in each pair | `annual_accounts`, takeover | D | biz | high | scanned (synthetic) |
| `journal_export` | Хронологичен регистър, експорт на статии | Accounting software | CSV `taxfiller.journal.v1` | entry_date; accounts; amount | — | debit = credit | `bookkeeping_monthly` | D | biz | high | import (AF41) |
| `financial_statements` | Годишен финансов отчет | The client | НСС or МСФО samples `[verify]` | issuer; year; assets, equity, revenue, profit:money | БАЛАНС; ОТЧЕТ ЗА ПРИХОДИТЕ И РАЗХОДИТЕ | assets = equity + liabilities | `annual_accounts` | D | biz | high | missing |
| `corporate_tax_return` | Годишна данъчна декларация по чл. 92 ЗКПО | The client | образец 1010 `[verify]` | issuer; year; profit, tax, paid, due:money; incoming_number | чл. 92; ЗКПО | due = tax − advances | `annual_accounts`, next year's advances | D | biz | high | missing |
| `tax_declaration_4001` | Декларация по чл. 55 ЗДДФЛ и чл. 201 ЗКПО | Payer or recipient | образец 4001 `[D17]` | issuer or person; quarter:text#; rows: code, amount; total | Образец 4001; чл. 55; чл. 201 | rows sum; quarter end + 1 month | `advance_tax`, `withholding_tax`, `dividend_distribution` | D | biz | high | missing |
| `corporate_advance_declaration` | Декларация за авансови вноски по чл. 87а ЗКПО | The client | образец 1020, by 15 April (corporate skill) | issuer; year; forecast_profit, monthly or quarterly instalment:money | Образец 1020; чл. 87а | instalments follow the forecast | `corporate_advances` | D | biz | medium | missing |
| `income_report_art73` | Справка по чл. 73 ЗДДФЛ | Payer of income | electronic file, by 28 February (payroll skill); columns `[verify]` | issuer; year; persons:text#; totals | чл. 73, ал. 1; чл. 73, ал. 6 | totals = certificates issued | `employer_annual_reports` | D | third | high | missing |
| `nsi_report` | Годишен отчет за дейността | The client | NSI forms `[verify]` | issuer; year; incoming_number | НСИ; ГОДИШЕН ОТЧЕТ ЗА ДЕЙНОСТТА | — | `nsi_annual_report` | E | biz | high | missing |

## 15. Registrations and corporate papers

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `company_status_certificate` | Удостоверение за актуално състояние, актуално състояние от регистъра | Registry Agency | none found `[verify]` | eik; name; legal_form:text; seat:text; managers; capital:money; as_of:date | УДОСТОВЕРЕНИЕ; Търговски регистър; актуално състояние | eik; not older than 6 months for banks | client intake, `certificates` | D | third | high | scanned (synthetic) |
| `articles_of_association` | Дружествен договор, учредителен акт | Founders | none | doc_date; eik; capital:money; partners and shares | ДРУЖЕСТВЕН ДОГОВОР; УЧРЕДИТЕЛЕН АКТ | shares sum to capital | client file | E | third | high | missing |
| `owner_decision` | Решение на едноличния собственик, протокол от общо събрание | Owner, partners | none | doc; eik; subject:text; profit, dividend:money | РЕШЕНИЕ; ПРОТОКОЛ; ОБЩО СЪБРАНИЕ | dividend ≤ profit | `dividend_distribution`, `commercial_register_change`, GFO approval | D | third | high | scanned (synthetic) |
| `register_application` | Заявление до Търговския регистър | The client | А4 company (ООД, ЕООД), А1 sole trader, Б6 winding up, Б7 beneficial owners, Г1 to Г4 announcements `[D18]`; Г2 for the annual accounts `[D19]` | form_code:text#; eik; incoming_number:text#; filed_on | ЗАЯВЛЕНИЕ; Приложение №; вх. № | eik | register services | E | third | medium | missing |
| `register_refusal` | Указания или отказ от вписване | Registry Agency | none found `[verify]` | incoming_number; eik; reason:text; due:date | ОТКАЗ; УКАЗАНИЯ | — | register services, urgent task | D | biz | medium | missing |
| `bulstat_card` | Карта за идентификация БУЛСТАТ | Registry Agency | `[verify]` | eik; name; activity:text | БУЛСТАТ; карта | eik | `self_insured`, associations | D | pers | medium | missing |
| `nra_eservices_authorisation` | Заявление за упълномощаване за е-услуги на НАП | Client, to the NRA | ОКд-203 and notice ОКд-286 (registrations skill) | client; authorised:text; services:text; valid_to:date | ОКд-203; електронни услуги | term in the future | `accounting_takeover`, `poa` record | D | biz | high | typed (`poa`) |
| `no_activity_declaration_form` | Декларация за липса на дейност | The client | Г3 (registrations skill) | eik; year; incoming_number | Г3; не е осъществявало дейност | first inactive year | `no_activity` | E | biz | medium | missing |
| `vat_registration_application` | Заявление за регистрация по ЗДДС | The client | Приложение № 1 ППЗДДС `[D20]` | client; basis:text; turnover:money; filed_on | заявление за регистрация; чл. 96; чл. 100 | — | `vat_registration` | E | biz | medium | missing |
| `vat_registration_act` | Акт за регистрация по ЗДДС | NRA | акт за регистрация `[D20]`, layout `[verify]` | doc; client; vat_number:text#; registered_from:date; basis | АКТ ЗА РЕГИСТРАЦИЯ; ИН по ЗДДС | BG + ЕИК | entity record, first VAT period | D | biz | medium | scanned (synthetic) |
| `vat_deregistration_act` | Акт за дерегистрация по ЗДДС | NRA | layout `[verify]` | doc; client; deregistered_on:date | АКТ ЗА ДЕРЕГИСТРАЦИЯ | — | last return, stops `vat_monthly` | D | biz | low | missing |
| `fiscal_device_certificate` | Свидетелство за регистрация на фискално устройство | Service company, NRA | Н-18 appendix `[verify]` | device_number; fiscal_memory:text#; site; client | СВИДЕТЕЛСТВО ЗА РЕГИСТРАЦИЯ; ФУ | eik | `bookkeeping_monthly` | D | biz | medium | missing |
| `farmer_registration_card` | Регистрационна карта на земеделски стопанин | Agriculture directorate | `[verify]` | person or client; card_number; valid_to | РЕГИСТРАЦИОННА КАРТА; земеделски | — | `farmer_return` | E | pers | low | missing |
| `activity_licence` | Лиценз, разрешение, удостоверение за категоризация | Authority of the activity | many `[verify]` | doc; client; activity; valid_to | ЛИЦЕНЗ; РАЗРЕШЕНИЕ; КАТЕГОРИЯ | in the future | client file, expiry reminder | E | biz | low | missing |

## 16. Letters and acts of authorities

`nra_letter` stays the general key of the sorter and of work-service's register; the finer keys set the due date and the job
template. The date that matters is the **date of service**, not the date of the letter: ask the person when it is not printed.

<!-- prettier-ignore -->
| doc_type | Bulgarian name | Issuer | Form | Fields | Cues | Checks | Feeds | Use | PII | Freq | Now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `nra_letter` | Писмо от НАП (any) | NRA | several | doc; addressee; served_on:date; due:date; subject | НАЦИОНАЛНА АГЕНЦИЯ ЗА ПРИХОДИТЕ; ТД на НАП; изх. № | due ≥ served | `authority_letters` | D | pers | high | sorted |
| `nra_document_request` | Искане за представяне на документи и писмени обяснения | NRA | ДОПК чл. 56; not less than 7 days `[D21]`; form number `[verify]` | doc; client; served_on; due_days:text#; requested:text | ИСКАНЕ ЗА ПРЕДСТАВЯНЕ НА ДОКУМЕНТИ; писмени обяснения | days ≥ 7 | `authority_letters` | D | biz | high | scanned (synthetic) |
| `nra_mismatch_notice` | Покана или съобщение за несъответствие | NRA | ДОПК чл. 103 `[verify]` | doc; addressee; declaration:text; period; due | чл. 103; несъответствия; декларация | — | `corrective_filing` | D | pers | high | scanned (synthetic) |
| `nra_check_order` | Резолюция за извършване на проверка | NRA | `[verify]` | doc; client; subject; period | РЕЗОЛЮЦИЯ; проверка | — | `authority_inspection` | D | biz | medium | sorted as `nra_letter` |
| `nra_check_protocol` | Протокол за извършена проверка | NRA | `[verify]` | doc; client; findings:text; amounts | ПРОТОКОЛ; проверка; констатации | — | same | E | biz | medium | sorted as `nra_letter` |
| `nra_audit_order` | Заповед за възлагане на ревизия | NRA | ДОПК чл. 112 to 113: person, team, term, period, kinds of tax `[D22]` | doc; client; served_on; audit_term:text; audited_period; taxes:text | ЗАПОВЕД ЗА ВЪЗЛАГАНЕ НА РЕВИЗИЯ | — | `tax_audit_representation` | D | biz | low | sorted as `nra_letter` |
| `nra_audit_report` | Ревизионен доклад | NRA | ДОПК чл. 117; objection 14 days from service `[D23]` | doc; client; served_on; proposed:money | РЕВИЗИОНЕН ДОКЛАД | — | same | D | biz | low | sorted as `nra_letter` |
| `nra_audit_act` | Ревизионен акт | NRA | ДОПК чл. 120; appeal 14 days from service `[D24]` | doc; client; served_on; assessed, interest:money | РЕВИЗИОНЕН АКТ | — | `tax_appeal` | D | biz | low | sorted as `nra_letter` |
| `nra_assessment_act` | Акт за установяване на задължение (АУЗД) | NRA, municipality | ДОПК чл. 106 to 107 `[verify]` | doc; addressee; period; tax, interest:money; served_on | АКТ ЗА УСТАНОВЯВАНЕ НА ЗАДЪЛЖЕНИЕ | total = tax + interest | `authority_letters`, `local_taxes` | D | pers | medium | sorted as `nra_letter` |
| `nra_offset_act` | Акт за прихващане или възстановяване (АПВ) | NRA | ДОПК чл. 129 `[verify]` | doc; client; refunded, offset:money | ПРИХВАЩАНЕ ИЛИ ВЪЗСТАНОВЯВАНЕ | parts sum | `vat_refund` | D | pers | medium | missing |
| `nra_obligations_statement` | Справка за задълженията, данъчно-осигурителна сметка | NRA portal | none found `[verify]` | addressee; as_of:date; rows: kind, period, principal, interest; total | задължения; главница; лихва | rows sum | `tax_account_review` | D | pers | high | scanned (synthetic) |
| `tax_clearance_certificate` | Удостоверение по чл. 87, ал. 6 ДОПК | NRA | asked with ОКд-51 (number `[verify]`); 7 or 14 days `[D25]` | doc; addressee; has_debts:checkbox; as_of:date | чл. 87, ал. 6; наличие или липса на задължения | — | `certificates` | E | pers | medium | missing |
| `tax_residence_certificate` | Удостоверение за местно лице | NRA | asked with образец Окд-273; 7 or 14 days `[D8]` | doc; person or client; country; year | УДОСТОВЕРЕНИЕ ЗА МЕСТНО ЛИЦЕ; СИДДО | one country and year | `certificates` | E | pers | medium | missing |
| `nra_payment_invitation` | Покана за доброволно изпълнение | NRA collector | `[verify]` | doc; addressee; amount:money; due_days | ПОКАНА ЗА ДОБРОВОЛНО ИЗПЪЛНЕНИЕ; публичен изпълнител | — | `tax_account_review` | D | pers | medium | sorted as `nra_letter` |
| `nra_rescheduling_decision` | Решение за разсрочване | NRA | `[verify]` | doc; addressee; rows: due, amount; total | РАЗСРОЧВАНЕ; погасителен план | rows sum | same | D | pers | low | missing |
| `penalty_act` | АУАН, наказателно постановление | NRA, Labour Inspectorate, municipality, police | ЗАНН `[verify]` | doc; addressee; served_on; law:text; penalty:money | АКТ ЗА УСТАНОВЯВАНЕ НА АДМИНИСТРАТИВНО НАРУШЕНИЕ; НАКАЗАТЕЛНО ПОСТАНОВЛЕНИЕ | — | `tax_appeal` | D | spec | medium | scanned (synthetic) |
| `noi_order` | Разпореждане или задължително предписание на НОИ | NSSI | `[verify]` | doc; client; served_on; subject; due | РАЗПОРЕЖДАНЕ; ЗАДЪЛЖИТЕЛНИ ПРЕДПИСАНИЯ; НОИ | — | `authority_letters`, corrected declaration 1 | D | spec | medium | missing |
| `labour_inspection_protocol` | Протокол за проверка с предписания | Labour Inspectorate | `[verify]` | doc; client; served_on; rows: measure, due | ИНСПЕКЦИЯ ПО ТРУДА; предписания | each measure has a date | `authority_inspection` | D | biz | medium | missing |
| `municipality_letter` | Писмо или акт от общината | Municipality | several `[verify]` | doc; addressee; subject; amount; due | ОБЩИНА; местни данъци и такси | — | `local_taxes` | D | pers | medium | missing |
| `court_summons` | Призовка или съобщение от съд | Court | court form `[verify]` | doc; case_number:text#; addressee; hearing_on:date; due_days | ПРИЗОВКА; гр. дело; съд | — | hand over to a lawyer | E | spec | low | missing |
| `payment_order_court` | Заповед за изпълнение на парично задължение | Court | ГПК чл. 410 or 417 `[verify]` | case_number; creditor; debtor; amount; served_on | ЗАПОВЕД ЗА ИЗПЪЛНЕНИЕ; чл. 410 | — | lawyer, provision in the books | E | spec | low | missing |
| `bailiff_invitation` | Покана за доброволно изпълнение от съдебен изпълнител | Bailiff | ГПК `[verify]` | case_number:text#; bailiff; creditor; debtor; amount; served_on | СЪДЕБЕН ИЗПЪЛНИТЕЛ; изп. дело № | — | `payroll`, `authority_letters` | D | spec | low | missing |
| `bailiff_garnishment` | Запорно съобщение | Bailiff, NRA | `[verify]` | case_number; debtor; amount:money; iban; reference:text; served_on | ЗАПОРНО СЪОБЩЕНИЕ; третото задължено лице | iban | `payroll`; recorded in the electronic employment record `[D4]` | D | spec | medium | missing |

## 17. Build order: the next types to scan

**Built (TX06 to TX08), all with synthetic layouts:** items 1 to 30, `invoice` with 9%, 0%, mixed rates and no VAT, `utility_bill`,
`telk_decision` and `penalty_act`. Smaller than described below: `loan_schedule` and `lease_schedule` read twelve rows and the
totals on one page, `nra_obligations_statement` eight rows, `trial_balance` the totals row only; `cmr`, the sick note and the
import declaration are label and value pages, not the boxed forms; no handwriting-like samples; one English and one German
layout. A real document of each type is still needed before its template is relied on.

Ordered by volume at a small practice, value of the fields, and how regular the layout is. One pull request per type:
template, sorter rule, generator in `docscan_bg.samples`, golden set of 30 pages, checks, title in the pack or firm list.
All samples are **synthetic**: seeded generators `make_company`, `make_eik`, `make_iban`, `make_person`; no real supplier's
logo or design. Layout grid as in `docscan_bg/samples/core.py`: A4, label at x = 24 mm, value at x = 112 mm, amounts right-aligned at 192 mm.
"Strip" is an 80 × 200 mm receipt page (`STRIP`).

1. **`credit_note`** (and `debit_note` with the other title). Fields: number, date, original invoice number and date,
   supplier name and EIK, recipient name and EIK, reason, base, VAT, total. Layout: the `invoice` sheet with the centred title
   `КРЕДИТНО ИЗВЕСТИЕ`, below it `към фактура № 0000001234 / 05.03.2026 г.`, the two party blocks, one or two lines with
   positive amounts, `Основание: връщане на стока`, the three totals.
2. **`fiscal_receipt`**. Fields: shop name, EIK, date, time, receipt number, device number, total, card or cash. Layout: strip;
   centred shop name, address, `ЕИК`, `ИН по ЗДДС BG…`; three item lines with a VAT letter (`Б`); bold
   `ОБЩА СУМА`; `В БРОЙ` or `КАРТА`; receipt number, date and time; QR with the five `*`-separated parts the reader
   knows; `ФИСКАЛЕН БОН` and the device number at the foot. Variants: fade, curl, a long receipt.
3. **`cash_register_daily_report`**. Fields: EIK, site, device number, report number, date, turnover of groups А, Б, В, Г, total,
   storno, cash, card. Layout: strip; header as above; `ДНЕВЕН ФИНАНСОВ ОТЧЕТ` and `С НУЛИРАНЕ`; four lines
   `ОБОРОТ ГРУПА Б … 1 240,50`; `ОБЩ ОБОРОТ`; a payments block; `СТОРНО`; `Z №` with a running number.
4. **`foreign_invoice`** (English). Fields: number, date, supplier name, supplier VAT id, recipient VAT id, net, VAT, total,
   currency, reverse charge. Layout: A4, supplier block top left, `Invoice` top right with number and ISO or English date,
   `Bill to`, a table Description, Qty, Unit price, Amount, then `Subtotal`, `VAT 0%`, `Total due EUR`, the note
   `Reverse charge`. English number format `1,234.56`; a second variant in euro format.
5. **`vat_protocol`**. Fields: number, date, issuer, EIK, supplier, supplier VAT id, invoice reference, basis, base, VAT. Layout:
   title `ПРОТОКОЛ`, `по чл. 117, ал. 1 от ЗДДС`, issuer block, supplier block, `Във връзка с фактура №`,
   `Основание:`, a one-line table, `Данъчна основа`, `Начислен ДДС`.
6. **`payment_order`**. Fields: payer, payer IBAN, payee, payee IBAN, amount, currency, reason, execution date, status. Layout:
   bank name top left, title `ПЛАТЕЖНО НАРЕЖДАНЕ`, two boxed blocks (`Наредител`, `Получател`) with name and IBAN, a boxed
   amount, `Основание за плащане`, `Дата на изпълнение`, `Статус: Изпълнено`. A second layout for payments to the
   budget: payment-type code, period from and to, debtor EIK.
7. **`employment_contract`**. Fields: number, date, employer, EIK, person, id, position, job code, start date, salary, hours, annual
   leave. Layout: title `ТРУДОВ ДОГОВОР № 12 / 03.02.2026 г.`, two party paragraphs, numbered clauses with the value in
   the clause (`4. Основно месечно трудово възнаграждение: 1 500,00 евро`), two signature lines.
8. **`employment_amendment`**. Fields: number, date, person, contract reference, effective date, new salary, new position. Layout:
   one page, title `ДОПЪЛНИТЕЛНО СПОРАЗУМЕНИЕ`, `към трудов договор №`, three clauses, `Считано от`.
9. **`termination_order`**. Fields: number, date, person, legal basis, end date, paid leave days. Layout: employer header, title
   `ЗАПОВЕД № 7`, `ПРЕКРАТЯВАМ`, person, `на основание чл. …`, `считано от`, a table of payments, signatures.
10. **`sick_note`**. Fields: unique number, person's id, employer EIK, from, to, days, first or continuation. Layout: dense boxed A5 form,
    title `БОЛНИЧЕН ЛИСТ`, number top right as `Е` or `Р` plus digits, date boxes digit by digit; print a **dummy block** where
    the diagnosis is, and assert in the test that no field reads it.
11. **`nra_document_request`**. Fields: reference, date, addressee, EIK, subject, days to answer, period. Layout: NRA-like header as
    plain text without the emblem, `Изх. № …`, title `ИСКАНЕ ЗА ПРЕДСТАВЯНЕ НА ДОКУМЕНТИ И ПИСМЕНИ ОБЯСНЕНИЯ`, a numbered list,
    `в срок до 14 дни от получаването`, officer's line with a made-up name.
12. **`nra_mismatch_notice`**. Fields: reference, date, addressee, declaration kind, period, days. Layout: same header, title
    `ПОКАНА`, `на основание чл. 103 от ДОПК`, a table `Декларация / Период / Несъответствие`.
13. **`declaration_receipt_protocol`**. Fields: incoming number, date and time, form, EIK or id, period, result. Layout: half page, title
    `ПРОТОКОЛ`, label and value lines, `Входящ номер: 0000И0000000`, `Статус: Приета`. `[verify]` with a real print.
14. **`nra_obligations_statement`**. Fields: addressee, date, per row kind, period, principal, interest (up to 12 rows), total. Layout:
    ruled table under the title `СПРАВКА ЗА ЗАДЪЛЖЕНИЯТА`, a `Всичко:` row; an empty-table variant `Няма задължения`.
15. **`rental_contract`**. Fields: date, landlord and id, tenant and EIK or id, address, rent, currency, from, to. Layout: two pages of
    clauses; the rent once in digits and words; the term as `за срок от 12 месеца, считано от`.
16. **`civil_contract`**. Fields: number, date, payer and EIK, person and id, subject, fee, term. Layout: as 7, title
    `ГРАЖДАНСКИ ДОГОВОР`, `ВЪЗЛОЖИТЕЛ`, `ИЗПЪЛНИТЕЛ`.
17. **`local_tax_notice`**. Fields: party number, year, property tax, waste fee, vehicle tax, total, IBAN, payment code. Layout: municipality
    header, title `СЪОБЩЕНИЕ`, a table object × tax, waste, total; a payment box with IBAN and codes; two due dates.
18. **`property_valuation_certificate`**. Fields: number, date, property id, address, valuation, valid to, debts yes or no. Layout: title
    `УДОСТОВЕРЕНИЕ ЗА ДАНЪЧНА ОЦЕНКА`, `по чл. 264, ал. 1 от ДОПК`, owners table, valuation in digits and words.
19. **`mortgage_bank_certificate`** (typed today). Fields: bank, EIK, contract number and date, principal, interest on the first part,
    all interest, year. Layout: bank letter, `УДОСТОВЕРЕНИЕ`, one sentence and a four-row table.
20. **`broker_dividend_report`** (English). Fields per row: date, instrument, ISIN, country, gross, withheld, currency. Layout: landscape table of
    10 to 25 rows under `Dividends`, a total per currency. CSV first, PDF second.
21. **`broker_statement`** summary page. Fields: account period, currency, total proceeds, total cost, total gain, total fees. Layout: English A4
    `Annual statement`, a summary box, then the trades table (left to the CSV import).
22. **`foreign_wage_certificate`**, German layout. Fields: year, employer, gross (row 3), income tax (row 4), social contributions, person.
    Layout: a numbered two-column list `3. Bruttoarbeitslohn … 28 400,00`, title
    `Ausdruck der elektronischen Lohnsteuerbescheinigung für 2026`. `[verify]` the row numbers against the official sample.
23. **`customs_import_declaration`**. Fields: MRN, acceptance date, importer, EIK, customs value, duty, VAT base, VAT. Layout: boxed print,
    `MRN 26BG00…` with a barcode, a tax table with type, base, rate, amount.
24. **`cmr`**. Fields: number, sender, consignee, place and date of loading, place of delivery, vehicle, weight, box 24 signed. Layout: the numbered
    24-box grid, bilingual captions, a scribble in box 24 for the signed variant.
25. **`cash_receipt_order`** and **`cash_payment_order`**. Fields: number, date, company, person, amount, reason. Layout: A5 landscape,
    title, dotted lines, amount in digits and words; half the samples in a handwriting-like font (expect manual confirmation).
26. **`loan_schedule`** and **`lease_schedule`**. Fields: contract, up to 60 rows of due date, principal, interest, payment, balance.
    Layout: ruled table over two pages, header repeated, a `ВСИЧКО` row.
27. **`company_status_certificate`**. Fields: EIK, name, form, seat, capital, managers, date. Layout: numbered `1. ЕИК`, `2. Фирма`,
    `3. Правна форма`, `5. Седалище`, `7. Управители`, `32. Капитал`.
28. **`vat_registration_act`**. Fields: number, date, name, EIK, VAT number, registered from, basis. Layout: NRA-like header,
    `АКТ ЗА РЕГИСТРАЦИЯ`, label and value lines.
29. **`owner_decision`**. Fields: number, date, EIK, year, profit, dividend, recipient. Layout: title `РЕШЕНИЕ НА ЕДНОЛИЧНИЯ СОБСТВЕНИК`,
    three numbered decisions.
30. **`trial_balance`**. Fields: company, period, per row account, opening, turnover, closing debit and credit, totals. Layout: landscape, six
    amount columns, 20 to 60 rows, totals equal in pairs.
31. **`payroll`**, second layout with one line per employee: id, name, days, gross, contributions, tax, net. Layout: landscape table, totals
    equal to the sheet's totals. Behind its own flag: other people's pay is read.
32. **`utility_bill`**. Fields: as `invoice` plus customer number and period. Layout: `invoice` numbers in a side box, a consumption
    table, the total in large type.
33. **`telk_decision`**. Fields: number, date, percent, valid to or for life. Layout: form with boxed blocks, a dummy medical block, the percent in
    digits and words; the same "diagnosis is never read" test as 10; only with the health-data consent on.
34. **`penalty_act`**. Fields: number, date, issuer, addressee, law, amount, service date. Layout: header, `НАКАЗАТЕЛНО ПОСТАНОВЛЕНИЕ №`,
    `налагам … глоба в размер на`, the service stub at the foot with a handwritten-style date.

## What the product has today and what is missing

**Has:** templates for `sb_45_1` (two layouts), `sb_45_5`, `smetka_izplateni_sumi`, `nra_income_statement`, `invoice`,
`bank_statement`, `payroll`; 13 active types of the pack typed or scanned, plus 2 retired; keyword sorting of firm files into kinds
for seven types (AF12); recognised text for any document (K27); the fiscal QR reader behind `document.barcodes` (K09); imports for
broker CSV (K19), camt.053, camt.052, MT940 and the neutral journal CSV (AF41).

**Missing:**

- (Built, TX05) the **registry of doc types** outside a tax-year pack: `services/document-service/src/docscan/doctypes/registry/BG/v1.yaml`,
  served by `GET /v1/document-types`. A row added or changed above has to be changed there too (a test compares them).
- A **firm-file `docType`** next to `kind`: the eight kinds (`sales_invoices`, `purchase_invoices`, `bank_statements`, `payroll`,
  `contracts`, `nra_letters`, `filings`, `other`) are folders, too coarse for requests and for due dates. The request item
  has `docType` already, but only the server fills it from the rule pack.
- Kinds for registrations, personnel files and fixed assets (today `other`, kept 3 years by
  `firmretention/rules/BG/v1.yaml`, too short for them `[verify]`). Employment contracts, amendments and termination
  orders are sorted into `payroll` (50 years) since TX07; one filed by hand as `contracts` is kept 11.
- Field types: percent, quantity, VAT number per country, MRN, VIN, ISIN (each with its own check digit or pattern).
- Table extraction beyond fixed rows (`table_cell`).
- Service date and due date read from a letter, to open the job with the right deadline.
- A sensitivity rule for `spec` documents: who may open the page image, and the medical block hidden.

## Sources

Read on 27 December 2026 unless noted. kik-info.com, trudipravo.bg and law-firm pages are **secondary**; trudipravo.bg showed a
defacement banner on that day, so everything from it stays `[verify]`.

- `[D1]` Invoice content: <https://kik-info.com/danatsi/naruchnik-zdds/v/2025/FISH-VII.3.php>
- `[D2]` Fiscal receipt, QR, e-shop document: NRA,
  <https://nra.bg/wps/portal/nra/fiskalni-ustroystva-supto-i-e-magazini/dokumenti-zaprodajba-i-storno-operatsii/Dokumenti-za-prdajba>
- `[D3]` Customs declaration in the purchase ledger: <https://kik-info.com/stanovishta-na-nap/b1af293c21c886ab47e457b482f26a0a>
- `[D4]` Electronic employment record (content, 3, 7 and 10 days, annex 5):
  <https://trudipravo.bg/izbrani-statii/izbrani-statii-ot-epi-trud-i-sotsialno-osiguryavane/registar-na-zaetostta-i-edinen-elektronen-trudov-zapis/>
  and <https://trudipravo.bg/izbrani-statii/izbrani-statii-ot-epi-trud-i-sotsialno-osiguryavane/ot-1-yuni-2025-godina-sa-v-sila-promeni-v-naredbata-za-vpisvane-v-registara-na-zaetostta/>
- `[D5]` УП-2: <https://kik-info.com/trz/up2.php>
- `[D6]` ОКд-5 (abstract of an NRA opinion): <https://kik-info.com/stanovishta-na-nap/8d17bb4c29e23c287577bba182252901>
- `[D7]` Registration of the self-insured, 7 days: NRA service 818,
  <https://nra.bg/wps/portal/nra/uslugi/registracia-na-samoosigurqvashti%20se-lica>
- `[D8]` Окд-273 and Окд-51, 7 and 14 days: NRA,
  <https://nra.bg/wps/portal/nra/mezhdunarodni-deinosti/siddo/udostoverenie-mestno-litse>. The page states Окд-51 for
  documents on foreign forms; its use for чл. 87, ал. 6 is `[verify]`. The 30 days for the applicable-legislation document are from `[D25]`.
- `[D9]` НПОПДОО, annexes 1, 2, 9, 10 and the 10th of the next month: <https://kik-info.com/normativna-baza/naredbi/npopdoo/>. The sick
  note's unique number and register were seen in search results about the NSSI register only: `[verify]` on nssi.bg.
- `[D10]` Portable documents A1, U1, S1: <https://europa.eu/youreurope/citizens/work/social-security-forms/faq/index_en.htm>
- `[D11]` Tax valuation certificate: <https://trudipravo.bg/izbrani-statii/izbrani-statii-ot-epi-schetovodstvo-i-danatsi/ef06/>
- `[D12]` Data processing agreement between a practice and its client:
  <https://kik-info.com/novini/novini-i-akcenti/Sporazumenie-na-zashtita-na-dannite-mezhdu-schetovodna-kantora.137746.php>
- `[D13]` Business trips: <https://www.innovires.com/blog/komandirovki-strana-chuzhbina-dnevni-kvartirni.html>
- `[D14]` Work accident: <https://trudipravo.bg/izbrani-statii/ustanovyavane-na-trudova-zlopoluka/>
- `[D15]` Proof of an intra-EU supply: <https://kik-info.com/danatsi/naruchnik-zdds/v/2025/FISH-VIII.III.1.php>
- `[D16]` Papers of a share transfer: law-firm page on legalconsult.bg, updated 8 October 2026,
  <https://legalconsult.bg/%D0%BA%D0%B0%D0%BA-%D0%B4%D0%B0-%D0%BF%D1%80%D0%B5%D1%85%D0%B2%D1%8A%D1%80%D0%BB%D0%B8%D0%BC-%D0%B4%D1%8F%D0%BB%D0%BE%D0%B2%D0%B5-%D0%B2-%D0%B5%D0%BE%D0%BE%D0%B4-%D0%B8%D0%BB%D0%B8-%D0%BE%D0%BE%D0%B4/>
- `[D17]` Образец 4001: <https://trudipravo.bg/?p=11238> (article of 2017, so the current edition is `[verify]`)
- `[D18]` Commercial Register form codes: Наредба № 1, <https://kik-info.com/normativna-baza/naredbi/n-1ztrulnc/>
- `[D19]` Г2 and its attachments: <https://www.innovires.com/blog/gfo-targovksi-registar.html>
- `[D20]` VAT registration: <https://nra.bg/wps/portal/nra/taxes/dds-v-balgariya/registratsiya-po-zdds> (the act),
  <https://kik-info.com/danatsi/naruchnik-zdds/v/2025/FISH-IX.5.php> (annex 1)
- `[D21]` Written explanations: <https://kik-info.com/danatsi/naruchnik-dopk/v/2026/FISH-I.V.15.php>
- `[D22]` Audit order: <https://kik-info.com/danatsi/naruchnik-dopk/v/2026/FISH-II.V.2.php>
- `[D23]` Audit report: <https://kik-info.com/danatsi/naruchnik-dopk/v/2026/FISH-II.V.6.php>
- `[D24]` Audit act: <https://kik-info.com/danatsi/naruchnik-dopk/v/2026/FISH-II.V.7.php>
- `[D25]` Issue of documents by the NRA, time limits: <https://kik-info.com/danatsi/naruchnik-dopk/v/2026/FISH-II.II.3.php>
- Rows marked with a skill's name rest on that skill's own reading of the act: `bg-vat-and-ledgers`, `bg-payroll-and-insurance`,
  `bg-corporate-tax-and-accounts`, `bg-registrations-and-local-taxes`, `bg-filing-obligations-by-person`.
- Repository: the 2026 pack's `documents.yaml` and templates, `docscan/firmsort/rules/BG/v2.yaml`, `docscan_bg/samples/`,
  `services/document-service/SKILL.md`, `skills/tax-law/bg/source-documents/SKILL.md`.
