# jurisdictions/xt

**Tests only.** XT is a fictional country (CY21): XT is an ISO 3166-1 user-assigned code and XTS the ISO 4217 code
reserved for testing, so nothing here can be mistaken for real law. It proves that a country is added with a pack and an
adapter and no change to any service; what that took, and the gaps it found, are in
[jurisdictions/README.md](../README.md#adding-a-country-what-it-takes-cy21).

- `XtModule` (adapter `xt` 1.0.0, tax year 2026): `XtCalculator` (tax due = `tax.rate` of the wages, from the
  `xt_wage_statement` documents or else the answer W2; balance = tax due less withheld; ERROR `withheld_exceeds_wages`),
  `XtFormFiller` (form XT-1 from `form.yaml`), `XtFormPrinter` (libs/pdf, texts from `messages.yaml` `pdf`),
  `XtFilingChannels` (a refund is electronic only), `XtIdentifier` (`xtin`: six digits, weighted check digit) and
  `XtDetailsRules`.
- The pack `src/main/resources/rulepacks/XT/2026/` (header, questions, documents, parameters, messages, form, the
  scanner template `templates/xt_wage_statement/standard.yaml`) is in this module's jar, so a service sees it only with
  the module on its test class path. Golden cases: tax-engine `src/test/resources/golden/XT/2026/`.
- Users: tax-engine (`XtCountryTest`) and submission-service (`XtCountryPrintTest`) as `testRuntimeOnly`;
  document-service's test adapter `tests/docscan_xt` reads the template from this folder.
- Never shipped: `verifyModuleBoundaries` refuses the module outside a test configuration, `verifyNoTestOnlyModules`
  fails a service whose runtime class path holds it, `pnpm rulepacks:check` refuses XT among the real packs and
  `rulepacks:release` refuses to release it.

| Goal                         | Command                                                                   |
| ---------------------------- | ------------------------------------------------------------------------- |
| Build, tests, ktlint, detekt | `./gradlew :jurisdictions:xt:check`                                       |
| The services with XT         | `./gradlew :services:tax-engine:check :services:submission-service:check` |
| The scanner with XT          | in `services/document-service`: `uv run pytest tests/test_xt_country.py`  |

Write `.\gradlew.bat` on Windows. Rules for adapters: [SKILL.md](SKILL.md).
