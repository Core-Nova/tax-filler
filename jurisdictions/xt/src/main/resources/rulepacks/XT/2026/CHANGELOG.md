# XT/2026 changelog

The fictional test country of CY21 (tests only). One entry per version and per changed golden result.

## 2026.0.1

- First version: one income question (wages), a flat 10% tax, one scanned document type (`xt_wage_statement`).
- CY19 (not released, same version): texts are language maps in the pack's languages, `qaa` (XT's own fictional
  language, the default) and `en`; the English text no longer repeats under `bg`.
- AF58 (not released, same version): `xt_wage_statement` gains the portal fields `why`, `where`, `availableFrom`
  (`{ monthsAfterPeriod: 2, day: last }`, the end-of-month branch) and `portalKind: certificate`. No `payment.yaml`:
  XT answers 404 `payment_not_defined`. No golden result changed.
