# tests/roundtrip

Cross-service test M05: does the product read its own printed return? Golden cases of BG 2025 and 2026 are printed to form
2001 by the code path the product uses and read back by document-service; the key rows, the tax year and the currency are
compared with the golden expectations. Services never depend on each other, so the test lives outside every service
module and talks to both only through files.

| Goal                              | Command                                                  |
| --------------------------------- | -------------------------------------------------------- |
| Render, read back, compare (all)  | `pnpm test:roundtrip` (about 2 minutes, mostly the scan) |
| Read again without rendering      | `pnpm test:roundtrip --skip-render`                      |
| Only the comparison logic, no PDF | `pnpm test:roundtrip --skip-render -k test_compare`      |

How it runs:

1. **Render** (`scripts/roundtrip.mjs` runs Gradle): `services/tax-engine` test `RoundTripRenderTest` computes five
   golden cases (2025: employee with a child, freelancer; 2026: employee with a child, employee with rent and two children,
   freelancer) with `ComputationService`, prints each with the adapter's `FormPrinter` from `JurisdictionRegistry` and the
   pack's texts (the path submission-service takes) and writes `build/roundtrip/<case>.pdf` plus `<case>.json` (golden
   `expected`, the printed `formRows`, `appendices`, currency). It runs only when `ROUNDTRIP_OUT` is set, so
   `:services:tax-engine:check` does nothing extra.
2. **Read** (`test_roundtrip.py`, in document-service's environment): `docscan.pipeline.scan` with the template
   `templates/form_2001_printout/standard.yaml`, twice per case: on the PDF's text layer, and on the same pages as
   pictures in a PDF without text (pdfium render, Tesseract `bul`, no LLM, no cloud OCR).
3. **Compare** (`compare.py`, rows in `rows.py`): every amount read equals the printed row's value and, where a golden
   pointer stands for the row, the golden value. Row 12 (refund) and row 11 are cut down to whole units on the form
   (`round: whole_down`), so the golden `-433.55` is expected as `433`. Tax year and currency are compared too.

Notes:

- The template is **not** a rule-pack template: a person never uploads our own printout, so adding it to a pack would change
  the scanner's document types, the pack version and its CHANGELOG. It is passed to `scan(templates=...)`.
- On the scanned pages an amount that nothing confirms stays below confidence 0.9 (by design); a row printed as 0,00 may
  be missed there, a row with an amount may not.
- `test_only_the_listed_appendices_are_printed` is a strict `xfail`: the printer prints every appendix of the engine's rows,
  also those Part III does not list. It fails the run when the printer is fixed, so the marker is removed then.
- `test_compare.py` tests the comparison itself without a PDF (it names a changed, a missing and an unexpected amount).
- Lint: `uv run ruff check ../../tests/roundtrip` in `services/document-service` (`pnpm lint:python` does it).
