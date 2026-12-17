# jurisdictions/bg

The Bulgarian jurisdiction adapter (CY04): `BgModule` (adapter `bg` 1.0.0, tax years 2025 and 2026) with the 2026 calculator
(`y2026/Bg2026Calculator` around `Calculator2026`; 2025, CY20, runs the same steps on its BGN pack: `y2025/Bg2025Calculator`), the form 2001 rows (`form/`, `BgFormFiller`), the identifier schemes
(`BgIdentifier`, with the ЕГН, ЛНЧ and ЕИК checksums of `BgIdentifiers.kt`, moved from libs/validation in CY11), the
details checks (`BgDetailsRules`, which filing-service uses since CY11), the filing channels (`BgFilingChannels`) and the printed form 2001
(`BgFormPrinter`, package `print`, moved from submission-service in CY15, on [libs/pdf](../../libs/pdf/README.md); texts from
the pack's `messages.yaml` section `pdf`). Moved out of
tax-engine (`rules/y2026`, `form/`) without a change of result: every golden case is unchanged. Rules, structure and
how to add a year: [SKILL.md](SKILL.md).

| Goal                         | Command                                |
| ---------------------------- | -------------------------------------- |
| Build, tests, ktlint, detekt | `./gradlew :jurisdictions:bg:check`    |
| Mutation testing (slow)      | `./gradlew :jurisdictions:bg:pitest`   |
| The engine with this adapter | `./gradlew :services:tax-engine:check` |

Test fixtures (`src/testFixtures`, CY11): `testing.Synthetic`, synthetic Bulgarian identities for tests (never real people).

Write `.\gradlew.bat` on Windows. tax-engine, submission-service and filing-service load the module as `runtimeOnly` and finds `BgModule` through
`META-INF/services/bg.taxfiller.jurisdiction.JurisdictionModule`; its image build copies `jurisdictions/`.
