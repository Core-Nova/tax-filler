# tax-engine

Stateless engine: per-year rule packs, interview questions, the documents a taxpayer needs, and
computation (Kotlin, Spring Boot). Computations store nothing; the only database is the pack registry (CY07, database
`engine`: which pack versions are draft, open, closed or retired, published with a second admin's approval; bundles in
S3). Port 8083. Contract and rules: [SKILL.md](SKILL.md).
Rule packs live in `src/main/resources/rulepacks/<country>/<year>/` (CY02: keyed by ISO country and tax year, BG only today;
`pack.yaml` the header, `questions.yaml`, `documents.yaml`, `parameters.yaml`, `messages.yaml`,
`form.yaml`, and `deadlines.yaml` with the filing deadlines, obligations and fines of the firm product, AX11, served by
`GET /v1/{country}/{year}/deadlines` (CY05: every pack path names the country; the year-only paths are a deprecated BG alias); see [SKILL.md](SKILL.md#api),
`holidays.yaml` (TX02: the days off that move a due date), the optional `obligations.yaml` (TX03: what one person files
and pays, from a short profile, BG/2026 only, behind flag `portal.obligations`), the optional `payment.yaml` (AF60: how the year's tax is paid, served by `GET /v1/{country}/{year}/payment`, BG/2026 only,
every value `[verify]`), the optional `vat*.yaml` (TX10: the VAT return, ledgers and files of a month, BG/2026, see
[SKILL.md](SKILL.md#vat-of-a-month-tx10)), the optional `payroll*.yaml` (TX11: pay, civil contracts and declarations 1 and 6
of a month, BG/2026, see [SKILL.md](SKILL.md#payroll-of-a-month-tx11)), the optional `corporate*.yaml` (TX13: company tax of the year,
BG/2026, see [SKILL.md](SKILL.md#company-tax-of-a-year-tx13)), the optional `advance-tax.yaml` (TX23: a person's quarterly advance tax,
BG/2026, flag `portal.advance_tax`, see [SKILL.md](SKILL.md#advance-tax-of-a-person-tx23)), and `templates/`, document-service's scanner templates, CY13:
pack files tax-engine does not read, see [document-service](../document-service/README.md#templates-from-the-rule-packs));
formats are
in the [questions contract](../../contracts/questions/README.md) and the
[documents contract](../../contracts/documents/README.md); the computation (`/compute`, `/validate`, `/missing`) is in the
[computation contract](../../contracts/computation/README.md). Golden cases: `src/test/resources/golden/<country>/<year>/`, run
through the service (`GoldenCasesTest`). The tax-year law is in the country adapters (CY04: [jurisdictions/bg](../../jurisdictions/bg/README.md),
loaded `runtimeOnly` through `JurisdictionRegistry`; `ENGINE_COUNTRIES`, default `BG`, picks the countries served).

## Released versions (PV17)

A pack version is reproducible: once released it is frozen and can be opened again.

- `pnpm rulepacks:release [BG/2026 ...]` copies the current pack of each pack folder (its yaml files) to
  `rulepacks/<country>/<year>/history/<version>/` and writes the SHA-256 of those files to
  `rulepacks/<country>/<year>/history/manifest.json` (a bare year means BG; no argument: every pack).
  That is the same checksum the engine reports as `packChecksum` (history and `CHANGELOG.md` are not part of it), so the
  checksum stored with a computation or preparation finds its snapshot. Run it when a version is final, before the
  season it belongs to opens; the same content twice changes nothing.
- `pnpm rulepacks:check` (in `pnpm lint`) fails when a snapshot is not in the manifest, differs from its checksum or is
  missing, when the current `version` is already in the manifest with other content (fix: a new version id), or when a
  released checksum differs from the one in the base commit (`git merge-base HEAD main`, else `HEAD`). It also fails on a
  missing `pack.yaml`, a header that disagrees with its folder or `questions.yaml` (country, year, version, currency) or
  lacks a field, and on a year folder straight under `rulepacks/` (the layout before CY02).
- **Line endings.** Git keeps the packs with LF, so `release` and `check` refuse Windows line endings: a checksum made from
  them holds only on the machine that released the pack. Five versions (2025.1.4, 2025.1.5, 2026.0.23, 2026.0.24, 2026.1.0)
  were released that way; on 2026-12-27 their checksums were recorded again from the committed text, which did not change.
- **Moving a pack (CY02).** The checksum covers file names and bytes, not the folder, so the move from `rulepacks/2026`
  to `rulepacks/BG/2026` kept every released checksum. When the base commit is from before the move, the check reads a BG
  pack's base manifest from the old path, so the move is compared as the same release rather than skipped; golden cases
  moved with the same bytes (a 100% rename) need no changelog entry, moved and changed they do.
- `pnpm rulepacks:golden` (in `pnpm lint`) fails when a golden case under `src/test/resources/golden/<country>/<year>/` is
  changed or deleted compared with the base commit (working tree included) and `rulepacks/<country>/<year>/CHANGELOG.md` was not
  changed in the same change. A new case needs no entry. Write what changed and why, per version.
- The flat `history/<version>.yaml` files of QX04 (older question sets) are separate and unchanged.

Code: `scripts/lib/rulepacks.mjs`, `scripts/rulepacks.mjs`, tests `scripts/rulepacks.test.mjs`.

## Year inheritance and carry-over (CY08)

A new year usually starts as last year's pack with a few changes. Such a pack says `extends: <country>/<year>` (same
country, an earlier year) and is authored in `rulepacks/<country>/<year>/overlay/`: its own complete `pack.yaml` and only
the files and entries that change. The files beside `overlay/` are its **flat bundle**, generated and committed:

- `pnpm rulepacks:flatten [XT/2027 ...]` resolves the chain (the parent's own flat bundle, up to a pack without
  `extends`) and writes the flat bundle; a cycle, another country, a later year or a missing parent is an error.
  `pnpm rulepacks:check` fails when a flat bundle is not what its overlay and parent give (edit `overlay/`, never the
  generated files, which say so in their first line), and `pnpm rulepacks:release` refuses one.
- The runtime, the checksum (`packChecksum`), the released snapshots, the published bundles and the image see only flat
  bundles: `overlay/` is not part of a pack (as `history/` and `CHANGELOG.md`), and `processResources` leaves it out.
  A pack without `extends` is its own flat bundle, byte for byte, so its checksum does not change (BG/2026).
- Merge rules (`scripts/lib/packflatten.mjs`): `pack.yaml` and `carryover.yaml` are never inherited. A file only the
  parent has is kept as it is; a file only the overlay has is added; a file in both is merged key by key when it is one of
  `questions.yaml` (`blocks`, `questions`, `outcomes` by `key`), `documents.yaml` (`documents` by `docType`, `fields` by
  document type), `parameters.yaml` (`parameters` by `key`, or by name when written as a map), `messages.yaml` (each
  section by key), `form.yaml` (`parts`, `appendices`, `attachments` by `id`) and `deadlines.yaml` (`deadlines` and
  `penalties`, `facts` and `events` by `key`, `obligations` by `serviceKey`, `corrections` by `returnRule`) and
  `obligations.yaml` (`questions`, `groups`, `obligations`, `hints` by `key`, `documents` by name), and replaced whole otherwise
  (`templates/...`). Any other top-level key is replaced whole. An entry is always replaced whole, never field by field
  (a question's `when`, a text's languages); a new list entry is appended or placed with `$after: <id>` / `$before:
<id>`; `{ <id>: X, $remove: true }` in a list, `X: { $remove: true }` in a map and an overlay file holding only
  `$remove: true` remove an entry or a file. YAML anchors do not cross files (an overlay cannot use its parent's
  `*yesNo`); aliases come out expanded.
- The test pack XT/2027 (`src/test/resources/rulepacks/XT/2027`, tests only) extends XT/2026 and proves it:
  `FlatBundleTest`, `scripts/packflatten.test.mjs`.

**A year that has only its months (TX26).** BG/2027 is a draft with `scope: monthly` in `pack.yaml`: deadlines, holidays, VAT and
payroll of 2027, without the annual return. The year stays closed for people (409 `jurisdiction_not_open`, not in
`GET /v1/jurisdictions`), while `/v1/BG/2027/deadlines`, `/vat/...` and `/payroll/...` answer. What is known, what is not and how it
becomes a full pack: [adding a tax year](../../docs/engineering/adding-a-tax-year.md#the-months-before-the-return-tx26) and the
pack's `CHANGELOG.md`.

**Carry-over (`carryover.yaml`).** Which answers of the year before may prefill this year's: `from: <country>/<year - 1>`
and `answers: { <last year's key>: <this year's key> | null | { to: <key>, transform: copy } }` (copy under the same key,
a rename, or written down as not carried; a key not listed is not carried; `copy` is the only transform). Checked at
start: every target is a question of the pack and the target of one answer only. `POST /v1/{country}/{year}/carryover`
with `{ fromYear, answers }` answers `suggestions` (this year's key, value, last year's key) for the answers this year's
question accepts, and `skipped` with the reason only (`not_carried`, `not_answered`, `invalid` with the validation
code); 404 `carryover_not_defined`, 422 `carryover_year_mismatch`. Nothing is stored or logged. filing-service, the BFF
and the client do not use it yet (a later item: prefill a new year's case from the last one).

## Run on macOS, Linux or Windows

Port **8083**. Needs JDK 21 and PostgreSQL (`pnpm infra:up`; database `engine`, role `engine_svc`, created by the
compose init script, or on an older volume once with `pnpm vm vm-service-db.sh engine`); the S3 store (`rulepacks`
bucket, created on first use) only when an admin publishes a bundle. It checks tokens with identity-service on :8081. Every command runs from
the repository root; write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| Goal                                | Command                                                                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Run it with everything else (way A) | `pnpm dev:stack`, or `pnpm dev:stack -- --only tax-engine` for this service alone                                                   |
| Run it from Gradle                  | `./gradlew :services:tax-engine:bootRun`                                                                                            |
| Tests, ktlint, detekt, ArchUnit     | `./gradlew :services:tax-engine:check`                                                                                              |
| Container image (way B)             | `docker build -f services/tax-engine/Dockerfile -t taxfiller/tax-engine:dev .`; on Windows `pnpm vm docker-build-all.sh tax-engine` |
| Kubernetes (way C)                  | part of `pnpm k8s:up`; see the [root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host)                                |

Set-up of the tools and the data stores: [root README, Getting started](../../README.md#getting-started).

## Build, run, test

```bash
.\gradlew.bat :services:tax-engine:build
.\gradlew.bat :services:tax-engine:test
.\gradlew.bat :services:tax-engine:bootRun
.\gradlew.bat :services:tax-engine:pitest   # mutation testing of the rule code, about 3 minutes, not part of check
```

Image: `services/tax-engine/Dockerfile` (build context is the repository root).

## Configuration

`src/main/resources/application.yml`: `IDENTITY_JWKS_URI` (default `http://localhost:8081/oauth2/jwks`) and
`IDENTITY_ISSUER` (default `http://localhost:8081`) for token verification. Pack registry (CY07): `ENGINE_DB_URL`,
`ENGINE_DB_USER`, `ENGINE_DB_PASSWORD` (default the local `engine` database); `ENGINE_SEED_STATUS` (`open`: an image
pack whose version is not registered yet is registered open at start; `draft`: it waits for two admins);
`ENGINE_DEFAULT_COUNTRY` (`BG`); `ENGINE_REGISTRY_CACHE_SECONDS` (15); `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`,
`S3_SECRET_KEY`, `ENGINE_BUNDLE_BUCKET` (`rulepacks`) for the bundle store; `ENGINE_FLAGS_ENABLED` /
`ENGINE_FLAGS_DISABLED` (flag keys such as `jurisdiction.bg_enabled`); `NATS_URL` and `ENGINE_OUTBOX_RELAY_ENABLED`
for the decision records of the admin endpoints. Tests use a throwaway schema per JVM in the local `engine` database
(`EngineTestDatabase`, registered through `META-INF/spring.factories` in the test resources).

## Quality gates

detekt baseline `detekt-baseline.xml`; ArchUnit freeze store in `src/test/resources/archunit_store` (empty: no frozen
violations). Package layout (W10: layers plus the domain module `rules/`): [SKILL.md](SKILL.md#code-layout-w10).

## Mutation testing (H27, TP06)

```powershell
.\gradlew.bat :services:tax-engine:pitest      # about 3 to 5 minutes; not part of `check`
```

PIT (Gradle plugin `info.solidsoft.pitest` 1.15.0, PIT 1.17.4, JUnit 5 plugin 1.2.1; `pitest { }` in `build.gradle.kts`) changes the
calculation code one operator at a time and runs the tests against each change; a change no test notices is a surviving mutant.

- **Scope** (`targetClasses`): the interview and its answer checks (`Interview`, `Questions.kt` with `Conditions`, outcomes and
  the pack checks), the deadline pack and calendar, the carry-over map, the document rules, `PackPaths`, the services
  `ComputationService`, `CarryOverService`, `DeadlineService` and `EstimateService`, `Amounts` and `NeutralMapper`. Not mutated:
  controllers, config, DTOs, the registry, the bundle store, `RulePacks` (needs the Spring wiring and the class path packs).
  The Bulgarian rules are mutation-tested in `:jurisdictions:bg:pitest`.
- **Tests run**: only the pure unit tests, package `bg.taxfiller.engine.unit` (`targetTests`), with made-up pack data: no Spring,
  no database, no shipped pack. Calls into `kotlin.jvm.internal`, `kotlin.collections` and logging are not mutated (`avoidCallsTo`).
- **Result** (2026-12-18): 478 mutations, 447 killed (94%), 12 without coverage, test strength 96%, line coverage of the
  targeted classes 98% (1024 of 1046). Before the TP06 unit tests the same scope scored 64% (287 of 449 killed, 111 without
  coverage: the answer checks and the outcome logic of `Interview` were not exercised without Spring).
- **Threshold**: `mutationThreshold` is 90, four points below the measured score; the build fails below it. Raise it when the score rises.
- **Report**: `build/reports/pitest/index.html` (per class, with the surviving mutations marked in the source) and
  `build/reports/pitest/mutations.xml`. Read a surviving line as "a test should fail when this changes": add a unit test with
  the value just inside and just outside the boundary. A `NO_COVERAGE` mutant is code no unit test reaches.
- **`useClasspathFile`** is on on purpose: with the long class path of this module Gradle starts PIT through a manifest-only jar
  on Windows and PIT then fails with `Unable to load class content for org.pitest.boot.HotSwapAgent`.
- **Known survivors** (left alone): mutants on lines of inlined Kotlin standard-library code (`require` messages, `any`, `all`,
  `firstOrNull` bodies, reported with line numbers past the end of the file), the failure message built by
  `DeadlinePack.requireUnique` and `rootMessage` (wording only), the lower bound of the correction `monthsAfterPeriod` check
  (0 fails the later "limit after the deadline" check anyway, an equivalent mutant), and the class path loaders
  (`load`, `exists`: they need a pack on the class path, covered by the Spring tests).
