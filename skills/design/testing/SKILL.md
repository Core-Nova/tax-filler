---
name: design-testing
description: The test strategy for the whole platform — test pyramid, Playwright end-to-end journeys, contract tests, tax-rule golden cases, OCR golden sets, security and load tests, and CI gates. Use when adding tests, deciding where a test belongs, or setting up the pipeline.
---

# Testing strategy

Target shares per level and project type: [testing pyramid](../../../docs/engineering/testing-pyramid.md).

Two kinds of wrongness matter here and they need different tests: **the wrong
number** (tax logic, extraction) and **the wrong person** (authorization). Both
are release-blocking. Everything else is ordinary software quality.

## Layers

| Layer               | Tool                                                         | Where                           | What it proves                                                                                        | Runs                                       |
| ------------------- | ------------------------------------------------------------ | ------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Unit                | JUnit 5 + Kotest (Kotlin), pytest (Python), Vitest/Jest (TS) | each service                    | logic in isolation                                                                                    | every commit                               |
| Tax golden cases    | JUnit, cases as YAML                                         | tax-engine                      | each tax year's results match accountant-approved answers                                             | every commit                               |
| Property / mutation | Kotest property, Pitest                                      | tax-engine, identity            | invariants hold; tests actually detect changes                                                        | PR, nightly                                |
| OCR golden set      | pytest + sample corpus                                       | document-service                | classification and field accuracy do not regress                                                      | every commit to service or templates       |
| Component           | Testcontainers (PostgreSQL, Redis, NATS, MinIO)              | each service                    | service + its real stores                                                                             | PR                                         |
| Contract            | Pact (consumer-driven), OpenAPI diff                         | between client↔bff↔services     | no provider breaks a consumer                                                                         | PR                                         |
| End-to-end, web     | **Playwright**                                               | `e2e/` against full stack       | user journeys through the real UI                                                                     | PR (smoke), nightly (full)                 |
| End-to-end, native  | Maestro                                                      | `e2e/native/`                   | camera, biometrics, push, deep links                                                                  | nightly, pre-release                       |
| API security        | Playwright API tests + OWASP ZAP baseline                    | `e2e/security/`                 | cross-tenant access, auth edge cases                                                                  | PR, nightly                                |
| Load                | k6                                                           | `perf/`                         | season-peak capacity                                                                                  | weekly pre-season, pre-release             |
| Accessibility       | axe-core via Playwright                                      | `e2e/`                          | WCAG 2.2 AA on web                                                                                    | PR                                         |
| Visual              | Playwright screenshots                                       | client, rendered forms          | UI and form PDFs unchanged                                                                            | PR                                         |
| Cluster policy      | Kyverno CLI (`kyverno test`, `kyverno apply`)                | `deploy/platform/kyverno/tests` | each admission policy refuses its bad pods, passes its good ones; every rendered environment complies | `pnpm k8s:policy:test`, `k8s:policy:check` |

## Playwright end-to-end

Runs against the Expo **web** build with the whole stack in Docker Compose
(or an ephemeral namespace), seeded per test.

Setup rules:

- Each test creates its own users through API fixtures; no shared accounts.
- Auth via `storageState` per role produced by a setup project, not UI login,
  except in the login tests themselves.
- Two browser contexts in one test for accountant + client scenarios.
- Documents come from `e2e/fixtures/documents/` (synthetic, valid checksums).
- Email and SMS are captured by a mail/SMS sink (Mailpit); payment uses the
  PSP sandbox or a stub in PR runs.
- Select by role and accessible name; `data-testid` only where no role fits.
- Projects: Chromium + WebKit desktop, plus a mobile viewport project.

### Journeys (each is one spec file)

| #   | Journey                                                      | Asserts                                                                                                               |
| --- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| 1   | Anonymous estimate → sign-up                                 | estimate shown without account; no identifiers requested                                                              |
| 2   | Employee with two children claims relief                     | upload employer certificate → fields proposed → confirm → relief found → review shows refund matching the golden case |
| 3   | Freelancer with civil-contract income                        | payment slips uploaded, 25% expenses applied, equalisation table shown, tax due matches golden case                   |
| 4   | Landlord, tenant is a private person                         | manual entry, 10% expenses, no document needed                                                                        |
| 5   | Document the scanner cannot identify                         | stored as unknown, user types values, flow continues                                                                  |
| 6   | Low-confidence field                                         | shown empty with highlighted region; cannot proceed without confirming                                                |
| 7   | Pay → approve → guided filing → enter NRA number             | case reaches `filed`; PDF downloadable                                                                                |
| 8   | Accountant invites client; client grants edit for 2025       | invitation email link works; grant visible to both                                                                    |
| 9   | Accountant prepares client's return; client approves         | acting banner visible; client sees audit entries; accountant cannot approve                                           |
| 10  | Client revokes grant mid-session                             | accountant's next action is refused; UI returns to client list                                                        |
| 11  | Accountant tries another accountant's client (URL tampering) | 403/404, nothing rendered, audit row written                                                                          |
| 12  | Two editors on one case                                      | second writer sees the conflict state, no data lost                                                                   |
| 13  | Change after approval                                        | approval voided; filing blocked until re-approved                                                                     |
| 14  | Tax year 2025 vs 2026                                        | amounts in лв vs €; correct rule pack; no mixing                                                                      |
| 15  | Language switch bg/en                                        | every screen in the journey renders without missing keys                                                              |
| 16  | Account deletion                                             | data gone from every service API; login refused                                                                       |
| 17  | Session expiry and rate limiting                             | graceful re-login; 429 handled with a wait message                                                                    |

Journeys 2, 3, 7, 9, 10, 11 are the PR smoke set.

## Tax correctness

- ≥ 150 golden cases per tax year, each signed off by a licensed accountant,
  stored as YAML next to the rule pack. A case = inputs + every expected form row.
- New legal change → new or updated cases **first**, then the rule.
- Before each season: an accountant files the same 20 scenarios by hand on the
  NRA portal's calculator (without submitting) and compares to engine output.

## Extraction correctness

- Golden corpus per document type and layout: ≥ 30 pages each at launch, with
  expected fields. Synthetic generation from templates plus consented,
  anonymised real samples.
- Tracked metrics: classification accuracy, field accuracy, and above all the
  rate of **wrong value with high confidence**. That last number gates release.
- Degradation variants generated automatically (rotation, blur, shadow, crop).

## Authorization correctness

A generated matrix test: for every public and internal endpoint × actor
(owner, accountant with grant, accountant with wrong scope, accountant with
expired/revoked grant, unrelated user, anonymous) assert the expected status.
New endpoints fail CI until they appear in the matrix.

## Load profile (k6)

Model the last three days of March and April: 10× average sign-ups, heavy
document upload, compute on every review. Targets: p95 API < 400 ms excluding
scan jobs, scan queue drained within 60 s at peak, zero errors from rate
limiting for well-behaved signed-in users.

## CI gates

A pull request merges only if: unit + component + contract tests pass, tax and
OCR golden suites pass with no accuracy regression, the authorization matrix
passes, Playwright smoke passes, no new high-severity dependency finding.
Nightly: full Playwright, Maestro, ZAP, mutation tests. Pre-season: load test
and the accountant manual comparison.

## Coverage (TP03)

Coverage is a floor, not a goal: it catches a module whose tests were never written, it does not show that the tests
are good (the rules below and mutation tests do that). The minimum comes from the **type** of the folder; the table is
the `coverage:` section of `docs/engineering/service-types.yaml`, in percent, set at or just under what was measured, so
a figure only goes up.

| Type                                      | lines / statements | functions | branches | Measured 2026-12-18 (lines, functions, branches)                                    |
| ----------------------------------------- | ------------------ | --------- | -------- | ----------------------------------------------------------------------------------- |
| library (`packages/*`)                    | 88                 | 85        | 85       | flags 91.4/90.0/89.4, test-data 94.0/89.3/89.4, authz 100/100/97.3                  |
| client app (`apps/client`, `apps/admin`)  | 88                 | 80        | 85       | client 91.6/84.0/89.1, admin 96.2/91.6/88.2                                         |
| BFF (`apps/bff`)                          | 83                 | 88        | 85       | 94.5/96.6/88.5 (2026-12-19)                                                         |
| REST service (Kotlin, `audit-service`)    | 70                 |           | 55       | Kover 2026-12-19: lines 91.9, branches 75.9 (no function figure)                    |
| REST service, Python (`document-service`) | 70                 |           |          | 2026-12-19: lines 93.4, branches 86.1 (13 of 1691 tests fail in the VM, so a floor) |

- **TypeScript:** every Vitest config reads its minimum with `coverageFor()` from `scripts/lib/coverage-thresholds.mjs`
  (v8 provider, `src/**`, reports in `coverage/`). The plain `test` script does not measure; `pnpm --filter
@taxfiller/bff run test:coverage` does (`scripts/run-coverage.mjs`) and fails below the minimum. The provider
  `@vitest/coverage-v8` is a devDependency only where the lockfile has it (today `apps/client`); elsewhere the script
  prints "coverage skipped" and exits 0. It is added to the other packages with a real `pnpm install` when the registry
  is reachable (a hand-edited lockfile is not accepted).
- **Python:** `uv run --with pytest-cov pytest --cov` in `services/document-service` (on Windows it takes hours on a loaded machine; `pnpm vm vm-coverage-python.sh` runs it with pytest-xdist in the Linux VM in about 7 minutes); `fail_under` in `pyproject.toml`
  equals the lines minimum of the table (checked by `scripts/coverage-thresholds.test.mjs`). Plain `uv run pytest` does
  not measure.
- **Kotlin:** Kover (0.9.1) is applied once, in `buildSrc/src/main/kotlin/taxfiller.kotlin-library.gradle.kts`, so every
  module with a type gets it. `buildSrc/.../CoverageMinimums.kt` reads `service-types.yaml`: the type of the module is its
  `folders:` line (`:services:x` is `services/x`), the minimum its `coverage:` line, replaced by its `coverage-exceptions:`
  line when it has one. Kover measures lines and branches only (no statement or function figure), so only those two
  are enforced; a type without a `coverage:` line (gateway, rules engine, worker) and a module without a type (tools)
  have no rule yet. `check` includes `koverVerify`, which enforces the minimum in CI or with `-Pcoverage` (locally it only measures); `koverXmlReport` writes `build/reports/kover/report.xml`.
  `.\gradlew.bat :services:<name>:koverVerify -Pcoverage --max-workers=1` (PostgreSQL connection limit).
- **CI:** the `kotlin`, `typescript` and `python` jobs (matrices from `scripts/ci-affected.mjs`, no service named) run
  the coverage with the minimum, print a table into the job summary (`scripts/coverage-summary.mjs`: Vitest json, coverage.py
  json, Kover XML) and upload the reports as artifacts; a figure below the minimum fails the job.
- A new package gets a line in `folders:` (already required) and its type needs a `coverage:` line; the config fails
  loudly otherwise.

## Test data

Never real personal data. Synthetic identities with valid checksums from a
seeded generator (`skills/tax-law/bg/identifiers-and-validation`). Production
data never leaves production; differential tests on real cases run inside
production boundaries on anonymised inputs.

## Test-quality rules (checked by `pnpm test:quality`, part of `pnpm lint`)

`scripts/test-quality.mjs` scans test sources (Kotlin `src/test`, TypeScript `test/`, `*.test.ts(x)` and
`packages/e2e`, Python `tests/`). Existing findings are in `scripts/test-quality-baseline.json`; only new ones fail.

- **No sleeps**: `Thread.sleep`, `delay(`, `setTimeout` waits, `waitForTimeout`, `time.sleep`, `asyncio.sleep`. Wait for
  a condition or use a fake clock. Exception: `test-quality: allow-sleep <reason>` on the line or the line above.
- **No real clocks**: `Instant.now()`, `LocalDate.now()`, `Clock.systemUTC()`, `Date.now()`, `new Date()`,
  `datetime.now()`, `date.today()`. Inject a fixed clock; files that set up fake timers or freeze time are exempt.
  Exception: `test-quality: allow-clock <reason>`.
- **Synthetic fixtures only**: no 10-digit number that passes the EGN checksum (except the known synthetic ids in the
  script), no e-mail outside example.com/org/net/bg, `*.example`, `*.test`, `*.invalid`, `*.localhost`, `*.local`,
  taxfiller.local, no IBAN that passes mod 97. Exception: `test-quality: synthetic <reason>`.
- **Quarantine**: a skipped test (`@Disabled`, `it.skip`, `describe.skip`, `test.fixme`, `pytest.mark.skip`, `xfail`)
  carries `quarantine: <owner> <YYYY-MM-DD> <reason>` on the line or within two lines above. Conditional skips for a
  platform or missing infrastructure (`@DisabledOnOs`, `Assumptions`, `test.skip(condition, ...)`, `skipif`,
  `pytest.skip(...)`, `importorskip`, or `test-quality: allow-skip <reason>`) need no note.
