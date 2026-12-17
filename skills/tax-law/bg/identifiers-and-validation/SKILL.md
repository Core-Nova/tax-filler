---
name: bg-identifiers-and-validation
description: Checksum and format rules for Bulgarian identifiers (ЕГН, ЛНЧ, ЕИК/БУЛСТАТ, IBAN) and amount formats. Use in document extraction, form validation and test-data generation.
---

# Identifiers and validation

These deterministic checks are what make non-AI extraction trustworthy: an OCR
misread of one digit almost always breaks a checksum.

## ЕГН (personal number, 10 digits)

- Digits 1–6: birth date `YYMMDD`. Month encodes the century: +20 for 1800–1899,
  +40 for 2000–2099 (e.g. month `45` = May, born 20xx).
- Digit 9: parity encodes sex (even = male, odd = female).
- Digit 10: checksum. Weights for digits 1–9: `2, 4, 8, 5, 10, 9, 7, 3, 6`.
  `sum mod 11`; if the remainder is 10 the check digit is 0, else the remainder.
- Validate the embedded date as a real calendar date.

## ЛНЧ (foreigner's personal number, 10 digits)

- Weights for digits 1–9: `21, 19, 17, 13, 11, 9, 7, 3, 1`; check = `sum mod 10`.

## ЕГН/ЛН/ЛНЧ boxes on NRA forms

The forms print one box "ЕГН/ЛН/ЛНЧ/Сл. № от регистъра на НАП". Accept a value valid as an ЕГН or as an ЛНЧ there
(document-service field type `personal_id`, filing-service field type `egn`). ЛН (личен номер) is assumed to follow one of
the two checksums `[verify]`; a service number of the NRA register has no published checksum and is never accepted from
a scan with high confidence.

## ЕИК / БУЛСТАТ (company number, 9 or 13 digits)

- 9 digits: weights `1..8` on digits 1–8, `sum mod 11`. If the remainder is 10,
  recompute with weights `3..10`; if still 10 the check digit is 0.
- 13 digits (branches): first 9 validate as above; digit 13 uses weights
  `2, 7, 3, 5` on digits 9–12, `mod 11`; if 10, recompute with `4, 9, 5, 7`;
  if still 10 → 0.
- VAT number = `BG` + ЕИК.

## IBAN

- Bulgarian IBAN: `BG` + 2 check digits + 4-letter bank code + 4-digit branch +
  2-digit account type + 8 alphanumerics = 22 characters. Validate with ISO 13616
  mod-97.
- Refunds are paid only to accounts the taxpayer holds; warn on non-BG IBANs
  `[verify whether EU IBANs are accepted for refunds]`.

## Amounts and dates in documents

- Decimal separator is a comma, thousands separator a space or none:
  `12 345,67`. English-language broker statements use the opposite convention;
  the template declares the locale.
- Currency markers: `лв.`, `лева`, `BGN`, `€`, `EUR`, `евро`. Documents issued
  in 2025–2026 often show both currencies; the template names which one to read.
- Dates: `ДД.ММ.ГГГГ`, sometimes followed by ` г.`.

## OCR confusion pairs worth correcting before validation

Cyrillic/Latin lookalikes in identifiers and IBANs: `О`↔`0`, `З`↔`3`, `б`↔`6`,
`В`↔`8`, `I`/`l`↔`1`, `S`↔`5`. Try single-character substitutions from this list
only when a checksum fails, and accept a correction only if exactly one
substitution produces a valid value. Record that a correction was applied.

## Test data

Never use real identifiers in tests or fixtures. Generate synthetic ЕГН and ЕИК
with valid checksums from a seeded generator, and use the reserved IBAN bank code
of a test bank fixture. Fixtures must be obviously fake names.
