# tax-engine

Stateless engine: per-year rule packs, interview questions, the documents a taxpayer needs, and
computation (Kotlin, Spring Boot, no database). Port 8083. Contract and rules: [SKILL.md](SKILL.md).
Rule packs live in `src/main/resources/rulepacks/<country>/<year>/` (CY02: keyed by ISO country and tax year, BG only today;
`pack.yaml` the header, `questions.yaml`, `documents.yaml`, `parameters.yaml`, `messages.yaml`,
`form.yaml`, and `deadlines.yaml` with the filing deadlines, obligations and fines of the firm product, AX11, served by
`GET /v1/{country}/{year}/deadlines` (CY05: every pack path names the country; the year-only paths are a deprecated BG alias); see [SKILL.md](SKILL.md#api), and `templates/`, document-service's scanner templates, CY13:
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
- **Moving a pack (CY02).** The checksum covers file names and bytes, not the folder, so the move from `rulepacks/2026`
  to `rulepacks/BG/2026` kept every released checksum. When the base commit is from before the move, the check reads a BG
  pack's base manifest from the old path, so the move is compared as the same release rather than skipped; golden cases
  moved with the same bytes (a 100% rename) need no changelog entry, moved and changed they do.
- `pnpm rulepacks:golden` (in `pnpm lint`) fails when a golden case under `src/test/resources/golden/<country>/<year>/` is
  changed or deleted compared with the base commit (working tree included) and `rulepacks/<country>/<year>/CHANGELOG.md` was not
  changed in the same change. A new case needs no entry. Write what changed and why, per version.
- The flat `history/<version>.yaml` files of QX04 (older question sets) are separate and unchanged.

Code: `scripts/lib/rulepacks.mjs`, `scripts/rulepacks.mjs`, tests `scripts/rulepacks.test.mjs`.

## Run on macOS, Linux or Windows

Port **8083**. Needs JDK 21 only: tax-engine is stateless and uses no data store; it checks tokens with identity-service on :8081. Every command runs from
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
`IDENTITY_ISSUER` (default `http://localhost:8081`) for token verification.

## Quality gates

detekt baseline `detekt-baseline.xml`; ArchUnit freeze store in `src/test/resources/archunit_store`.

## Mutation testing (H27)

`:services:tax-engine:pitest` (PIT with the JUnit 5 plugin) mutates `bg.taxfiller.engine.rules.*`, `bg.taxfiller.engine.form.*`
and the condition evaluator `Conditions`, and runs the unit and golden tests against each mutant (no Spring context).
Controllers and config are excluded. Threshold in `build.gradle.kts`: 70% (`mutationThreshold`); measured on 2026-11-17: 73%
(700 of 961 mutations killed, 78 without coverage). It is not wired into `check` because it is slow; run it after a change to
rule code and raise the threshold when the score rises. Report: `build/reports/pitest/index.html`.
