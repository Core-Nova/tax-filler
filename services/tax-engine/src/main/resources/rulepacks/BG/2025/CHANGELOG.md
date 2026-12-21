# Rule pack BG/2025: changelog

One entry per released version and per change of a golden result (`src/test/resources/golden/BG/2025/*.yaml`).
`pnpm rulepacks:golden` fails when a golden case was changed or deleted and this file was not changed in the same
change (rule and details: services/tax-engine/README.md, "Released versions"). Newest first.

## Unreleased

- Golden cases reformatted by Prettier (long inline items split over lines). No input, expected result or form row changed.

## 2025.1.5

- V35: the pack marks its own health-data questions. `questions.yaml`: L2 (a child with a disability decision) and L3
  (the person's own decision) carry `dataCategory: health` and `noneValues: ['no']`; `details.yaml`: the detail
  `children.disabled_count` carries `dataCategory: health` (0, the none value of a count, needs no consent).
  filing-service reads them instead of its setting `health-data.countries`, the client from the served question, both
  with the same keys and none values as before (V13). Metadata only: no question text, condition, number, form row or
  golden result changed; the version moves because the pack checksum changes. `[verify]` whether the disabled-children
  relief applied by the employer (from the employment certificate, no question of its own) needs the consent too.

## 2025.1.4

- `deadlines.yaml` (AF42): every deadline now names a penalty entry. New entries `advance_tax_late` and `no_activity_declaration_late`; `annual_return_sole_trader` uses `annual_return_late` (ЗДДФЛ чл. 80), `advance_tax_quarterly` uses `advance_tax_late`. New optional `interest` on a penalty: the late-payment interest basis (ДОПК чл. 175). `vat_return_late` has the range of ЗДДС чл. 179, ал. 1 (500 to 10 000 лв). Source: the 2015 text of the article as quoted at https://trudipravo.bg/izbrani-statii/novite-administrativnonakazatelni-razporedbi-na-zdds-2015/ (secondary, not the act in force). No amount was found for КСО чл. 355, ЗКПО чл. 261 and Закон за счетоводството чл. 74 (searches of lex.bg-indexed pages and minfin.bg returned no text of the fine); they stay empty and `verify: true`. Every penalty stays `verify: true`. No question, number, form row or golden result changed.

## 2025.1.3

- `deadlines.yaml`: `financial_statements_publication` is due 30 September of the following year (`monthsAfterPeriod: 9`), not 30 June. Source: Закон за счетоводството чл. 38, ал. 1 (publication of the annual financial statements "в срок до 30 септември на следващата година"); 30 June applies only to the declaration of no activity (чл. 38, ал. 9, т. 2), which the pack already has as `no_activity_declaration`. Text read on pravko.bg and confirmed by several practice sources; the rule stays `verify: true` until read in the State Gazette text. The `legalRef` of `declaration_6_monthly` and `declaration_6_self_insured_annual` names Наредба № Н-13 от 17.12.2019 г. (Наредба Н-8 от 29.12.2005 г. was repealed, ДВ бр. 1/2020), as `declaration_1_monthly` already did. No question, number, form row or golden result changed.

## 2025.1.2

- `messages.yaml`, section `steps`: a label for every relief line the calculator can emit (`relief.working_capacity`,
  `relief.voluntary_pension`, `relief.voluntary_insurance`, `relief.pension_service`, `relief.children`,
  `relief.children_disabled`, `relief.donations`, `relief.mortgage_interest`, `relief.home_repair`), in Bulgarian and
  English. Before, the review showed the generic template with the raw key ("Relief: children"). The calculator reads
  `relief.<key>` from `steps` and falls back to the template only for a relief without a text. The wording follows the
  names of the reliefs in documents.yaml and form 2001 (чл. 18 to 22е ЗДДФЛ); `[verify]` the long names of the two
  insurance reliefs and of the young-family mortgage relief against the form instructions. No question, number, form row
  or golden result changed; the version moves because the pack checksum changes.

## 2025.1.1

- New pack file `details.yaml` (CY11), a copy of BG/2026's (2026.0.19): the person's details of a 2025 return with the
  same fields, types, identifier kinds, choices and sealed fields, `schemaVersion: 1`; the 2025 editions of forms 2001,
  2005, 2006 and Appendix 10 ask for the same personal data. tax-engine now answers `GET /v1/BG/2025/details`, and
  filing-service checks the details of a 2025 case with it through the Bulgarian adapter (`BgDetailsRules`). No question,
  number, form row or golden result changed; the version moves because the pack checksum changes.

## 2025.1.0

First release of tax year 2025 (CY20), for late returns of 2025 income (the deadline was 30 April 2026).

- A complete pack (`extends: null`), copied from BG/2026 at 2026.0.18. It cannot extend BG/2026, because a pack extends
  only an earlier year (CY08); BG/2026 is left as it is.
- Currency BGN: the NRA declares periods up to 31 December 2025 in leva, also when the return is filed in 2026; an amount
  due is paid in euro, converted and rounded under чл. 12-13 ЗВЕРБ (the product does not compute that payment).
- The questions, documents and form texts name 2025 and leva; question keys, answer types, document types, fields and form
  rows are those of BG/2026 2026.0.18. The form rows are those of the 2025 (BGN) editions of form 2001 and its
  appendices, which the 2026 pack already follows.
- `parameters.yaml` holds the 2025 amounts in leva, each with its source: the reliefs (7 920; 6 000 / 12 000 / 18 000 for
  children under § 3 ПЗР ЗДБРБ 2025; 12 000 per child with a disability; 2 000 home repair; 100 000 mortgage principal),
  the cashless relief and the discount (1% and 5%, each at most 500 лв), and the self-insured minimum and maximum monthly
  insurable income (933 and 3 750 лв to 31 March, 1 077 and 4 130 лв from 1 April 2025, ЗБДОО 2025 чл. 9). Every amount is
  confirmed by an NRA, NSSI or State Gazette text (`provisional: false`); what stays provisional is what the 2026 pack
  marks provisional for reasons other than the amount (the place of donations, mortgage interest and home repair in the
  relief order, the reliefs a public debt blocks, Appendix 6 codes, the seafarer article, the estimate band, the
  employment cap rule). Sources: docs/legal/bg-2025-pack-sources.md.
- `discount.closed` (new, BG/2025 only): every 2025 return this pack serves is filed after 31 March 2026, so the 5%
  discount is not offered.
- `deadlines.yaml`: tax year 2025 in BGN; the late-return fine is 500 лв, 1 000 лв on repeat (ЗДДФЛ чл. 80, as the NRA
  handbook 2025 quotes it; still `verify`).
- No `templates/`: the scanner templates of BG/2026 list 2025 in `validYears` (CY13), so document-service reads 2025
  documents with them.
- Golden cases `golden/BG/2025` 01 to 08: employment, two employers, civil contract with the self-insured balance, rent,
  children, donations, home repair, and the closed discount, each computed by hand in its comments.
