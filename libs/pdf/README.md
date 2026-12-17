# libs/pdf

Country-neutral PDF tools on Apache PDFBox (CY15), taken out of submission-service's renderer so every country's form
printer shares them. Plain Kotlin, no framework. Design: "Countries, years and accounts" in the design document, section
"Computation and filing output per country".

| Type                                  | Role                                                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `BundledFonts`, `PdfFonts`            | DejaVu Sans and Sans Bold (Latin, Cyrillic, Greek, the euro sign; `src/main/resources/bg/taxfiller/pdf/fonts`, licence beside them) |
| `PdfPageWriter`                       | A4 layout primitives: title, meta line, note, shaded section, label/value row (main and second language), page break, gap           |
| `MoneyStyle`, `MoneyFormat`           | Money layout by style (separators, symbol before or after, least decimals); only formats, never rounds                              |
| `PdfAssembly`, `PdfInfo`, `PdfFooter` | A whole document: fonts, content, a footer with page label on every page, document information and an id from a seed                |
| `AcroFormFiller`                      | Fills an official fillable PDF by field name (text, check boxes), embeds the font, can flatten; never logs values                   |

Rules: output is deterministic (dates and the document id come from the caller, never the clock), a glyph the font lacks
prints as `?` and a control character as a space, so printing never throws on odd text. Texts of a form (titles,
footers, file names) come from the country's pack messages through the adapter, never from this library.

PDFBox logs through commons-logging. The services get that API from Spring (`spring-jcl`), so the jar is excluded from
`api` and added for this module's tests only (`testRuntimeOnly`); a plain module that runs PDFBox code in its tests adds it
the same way.

- Build and test: `.\gradlew.bat :libs:pdf:check`
- Tests: `MoneyFormatTest`, `PdfAssemblyTest` (footer on every page, determinism, metadata), `AcroFormFillerTest` (a tiny
  synthetic fillable form generated in the test).
- Users: [jurisdictions/bg](../../jurisdictions/bg/README.md) (form 2001, `BgFormPrinter`).
