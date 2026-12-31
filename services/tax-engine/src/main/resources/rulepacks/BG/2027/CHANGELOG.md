# Rule pack BG/2027: changelog

One entry per released version, newest first (rules: services/tax-engine/README.md, "Released versions").

## 2027.0.3 (draft, not released)

- V52 (L5-10): what 2026.7.0 changes in VAT for waste and grain (чл. 163а), for 2027 too.

## 2027.0.2 (draft, not released)

- Legal review of December 2026: what 2026.6.0 changes in payroll, VAT, deadlines and obligations, for 2027 too. For 2027 only:
  `food_voucher_tax_monthly` (ЗДДФЛ чл. 65, ал. 18, the end of the month after), the text on the property tax names 31 May 2027 like its deadline, and the
  notes on reduced working capacity (440 euro a month) and on the voucher tax say what the act gives.

## 2027.0.1 (draft, not released)

- TX26: the rules of the months of 2027 (`scope: monthly` in `pack.yaml`), authored as a copy of BG/2026 2026.4.0. There is no
  annual return: no questions, documents, form, texts or calculator, and nobody can open the year.
- `payroll*.yaml`: cap 2 400.00, minimum of the self-insured and minimum wage 660.00, hourly 3.98, the 86 rows of the minimum
  insurable incomes and the 87 accident fund rates of ЗБДОО 2027 (ДВ бр. 115/2026), days off of 2027, and the civil servants on the
  split of an employment contract. Not computed, and said so: the monthly relief for children, the tax on food vouchers.
- `vat*.yaml`: the rules of 2026; the ground of cell 82 ended in December 2026.
- `deadlines.yaml`: the property tax discount until 31 May 2027, the cash declaration from 25 000.00, VAT registration under чл. 97г
  (new), fines in euro; the amounts of breaches before 2027 are left out.
- `holidays.yaml`: no declared day for 2027. `obligations.yaml`: years and amounts of 2027, checked at start, not served yet.
- `parameters.yaml`: the published numbers of the return for 2027, for whoever writes it; nothing reads them.
