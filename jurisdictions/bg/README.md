# jurisdictions/bg

The Bulgarian jurisdiction adapter (CY04): `BgModule` (adapter `bg` 1.0.0, tax year 2026) with the 2026 calculator
(`y2026/Bg2026Calculator` around `Calculator2026`), the form 2001 rows (`form/`, `BgFormFiller`), the identifier schemes
(`BgIdentifier`), the details checks (`BgDetailsRules`) and the filing channels (`BgFilingChannels`). Moved out of
tax-engine (`rules/y2026`, `form/`) without a change of result: every golden case is unchanged. Rules, structure and
how to add a year: [SKILL.md](SKILL.md).

| Goal                         | Command                                |
| ---------------------------- | -------------------------------------- |
| Build, tests, ktlint, detekt | `./gradlew :jurisdictions:bg:check`    |
| Mutation testing (slow)      | `./gradlew :jurisdictions:bg:pitest`   |
| The engine with this adapter | `./gradlew :services:tax-engine:check` |

Write `.\gradlew.bat` on Windows. tax-engine loads the module as `runtimeOnly` and finds `BgModule` through
`META-INF/services/bg.taxfiller.jurisdiction.JurisdictionModule`; its image build copies `jurisdictions/`.
