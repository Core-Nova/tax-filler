# Coding excellence

The rules for good code, in one place. [Code guidelines](code-guidelines.md) stay the binding base;
this page adds the rules per service type and per language, and says which checks run today.

Each rule has a status:

- **in force**: a check runs today (`pnpm lint`, a build, or CI) and fails the change.
- **planned (CExx)**: agreed, not checked yet. The item number is in the design document's to-do list.
  Until the item is done, reviewers apply the rule by hand.

Status checked 2026-12-18 (after merging local main) against `config/detekt/detekt.yml`, `eslint.config.mjs`,
`services/document-service/pyproject.toml`, `apps/bff/.dependency-cruiser.cjs`, `.github/workflows/ci.yml`
and `.gitleaks.toml`.

## 1. Shared rules (every language)

| Rule                                                                                                                                                                                                                                      | Status                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layers: controller, service, repository; a layer calls only the layer below                                                                                                                                                               | in force for Kotlin (ArchUnit), BFF (dependency-cruiser), document-service (import-linter, CI job); other types planned (CE03)                                        |
| Function at most 120 lines, nesting at most 3, at most 5 parameters, no function inside a function                                                                                                                                        | in force (detekt, ESLint, ruff and `scripts/check-code-shape.py`)                                                                                                     |
| File under 400 lines                                                                                                                                                                                                                      | review only                                                                                                                                                           |
| New code adds nothing to a baseline; a baseline only shrinks                                                                                                                                                                              | in force: `eslint-suppressions.json`, `detekt-baseline.xml` per service, `per-file-ignores` in `pyproject.toml`, `code-shape-baseline.txt`. Burn down: planned (CE11) |
| Dependencies on interfaces, wired in `config/`; time from an injected `Clock`                                                                                                                                                             | review only                                                                                                                                                           |
| Unfinished or switchable behaviour behind a feature flag (`pnpm flags:check`)                                                                                                                                                             | in force                                                                                                                                                              |
| Money is decimal; no personal or tax data in logs, fixtures or notifications                                                                                                                                                              | review and tests                                                                                                                                                      |
| Every folder has a README, linked from `docs/README.md`; every app, service, lib and package has a type in [service-types.yaml](service-types.yaml)                                                                                       | in force (`pnpm docs:check`)                                                                                                                                          |
| Database migrations expand then contract (`pnpm migrations:check`)                                                                                                                                                                        | in force                                                                                                                                                              |
| Contracts match the code (`pnpm contracts:check`)                                                                                                                                                                                         | in force                                                                                                                                                              |
| No secrets in the repository: gitleaks over the full history (CI job `scan-secrets`, `.gitleaks.toml`, `pnpm scan:secrets history`; staged diff: `pnpm check:secrets`)                                                                    | in force                                                                                                                                                              |
| Dependency vulnerabilities: osv-scanner over `pnpm-lock.yaml`, every `uv.lock` and the Gradle lock files (CI job `scan-deps`, `pnpm scan:deps`; accepted findings with reason and expiry in `config/security/scan-allowlist.yaml`)        | in force                                                                                                                                                              |
| Static analysis for security patterns: Semgrep open-source packs p/kotlin, p/typescript, p/python 1.100.0 (CI job `scan-semgrep`, `pnpm scan:semgrep`, baseline `config/security/semgrep-baseline.json`; all of it: `pnpm security:scan`) | in force                                                                                                                                                              |
| One entry point `pnpm lint`; CI runs only the jobs the change touches (`pnpm ci:affected`)                                                                                                                                                | `pnpm lint` and `ci:affected` in force; every tool below inside `pnpm lint`: planned (CE10)                                                                           |
| Reports as SARIF under `build/reports`                                                                                                                                                                                                    | planned (CE10)                                                                                                                                                        |
| Commit messages are one plain sentence on what changed, with the to-do key in brackets; no `Co-Authored-By`, no mention of AI                                                                                                             | review only                                                                                                                                                           |
| LF line endings, UTF-8 (`.editorconfig`)                                                                                                                                                                                                  | in force for formatting; a check for shell scripts: in force (`pnpm lint:shell`)                                                                                      |

## 2. Rules per service type

The type of each folder is in [service-types.yaml](service-types.yaml). `pnpm docs:check` fails when a
folder has none.

| Type                          | Rules                                                                                                                                                                                                                                                                                 | Status                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **REST service**              | Controller parses the DTO, reads the principal and calls one service method. Service owns rules and transactions. Repository reads and writes its own database only. Clients sit behind interfaces. Authorize on `sub`, audit on `act`. The contract under `contracts/` is the truth. | Layer test per service (ArchUnit in Kotlin via `assertLayeredArchitecture()`, import-linter in Python): in force. "Repository never imports service or controller; no cycles" as a separate check: planned (CE03) |
| **gateway**                   | No code of ours: configuration only (Kong, DB-less). Routes, rate limits and authentication plugins are generated from the base file; the generated files are never edited.                                                                                                           | `pnpm gateway:check`, `pnpm k8s:render`: in force. Lint of the YAML: planned (CE08)                                                                                                                               |
| **BFF**                       | `routes/` call `services/`, services call `clients/`; schemas and models depend on nothing. No business or tax rule.                                                                                                                                                                  | dependency-cruiser rules in `apps/bff/.dependency-cruiser.cjs`: in force while `src/` moves into the layer folders; cycle check: in force there, planned for the rest (CE03, CE05)                                |
| **rules engine** (tax-engine) | Tax-year logic lives in rule packs, never in code. Computation is stateless and decimal. A pack is checked and has golden cases.                                                                                                                                                      | `pnpm rulepacks:check` and `pnpm rulepacks:golden`: in force                                                                                                                                                      |
| **worker**                    | Handles one message type per consumer, is idempotent, acknowledges after the work. Calls a service, holds no rules of its own. No LLM and no cloud OCR in the scanner.                                                                                                                | review only; layer check for the scanner worker: planned (CE03)                                                                                                                                                   |
| **client app**                | Screens in `src/app/`, features in `src/features/`; native modules only in `src/platform`; colours from design tokens; tap targets from `Tap`; every interactive element has an accessible name.                                                                                      | restricted imports and colour rules in ESLint: in force. `jsx-a11y` and `react-hooks`: planned (CE05). Layer checks with dependency-cruiser for client: planned (CE03)                                            |
| **library**                   | Depends on no service. A Kotlin lib is checked with its own tests and the module-boundary check. A TypeScript package has no dependency on an app.                                                                                                                                    | `verifyModuleBoundaries` in `check`: in force                                                                                                                                                                     |
| **scripts**                   | Run on Windows, macOS and Linux; no hard-coded `/mnt/c` or `C:\` paths; every script has a node test or a `--check` mode. Shell scripts: `set -euo pipefail`.                                                                                                                         | node tests: in force. Shell rules: in force (`pnpm lint:shell`)                                                                                                                                                   |

## 3. Rules per language

### Kotlin

| Rule                                                                                                                                           | Status         |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| JDK 21; every compiler warning is an error (`allWarningsAsErrors`)                                                                             | in force       |
| ktlint on every module                                                                                                                         | in force       |
| detekt: `LongMethod` 120, `NestedBlockDepth` 4, `LongParameterList` 6 and 8, custom `NoLocalFunction`; `maxIssues: 0`                          | in force       |
| detekt defaults on top of ours: `CognitiveComplexMethod` 15, potential-bugs, coroutines, exceptions, performance rule sets; warnings as errors | planned (CE04) |
| ArchUnit layer test in each service                                                                                                            | in force       |
| JUnit 5 and Kotest; one contract test for every implementation of an interface                                                                 | in force       |

### TypeScript (BFF, client, admin, packages)

| Rule                                                                                         | Status                                                    |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| ESLint with `@eslint/js` recommended and `typescript-eslint` recommended                     | in force                                                  |
| `no-console` (warn and error allowed), `consistent-type-imports`, unused variables           | in force                                                  |
| `max-lines-per-function` 120, `max-depth` 3, `max-params` 5, no nested function declarations | in force, with `eslint-suppressions.json` as the baseline |
| Prettier check on ts, tsx, js, mjs, json, yml, yaml                                          | in force                                                  |
| `typescript-eslint` strict-type-checked                                                      | planned (CE05)                                            |
| `sonarjs` recommended                                                                        | planned (CE05)                                            |
| `import-x/no-cycle`                                                                          | planned (CE05)                                            |
| `react-hooks`, and `jsx-a11y` for client and admin                                           | planned (CE05)                                            |
| knip (unused files, exports and dependencies)                                                | planned (CE05)                                            |
| dependency-cruiser for the BFF                                                               | in force; for the client: planned (CE03)                  |

### Python (document-service)

| Rule                                                                                                                         | Status                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| ruff `E F W I B UP SIM PL RUF` and `PLR1702`; line length 100; `PLR0913` at 5, nesting at 3                                  | in force                                                                                                            |
| `scripts/check-code-shape.py` for function length and nested functions                                                       | in force                                                                                                            |
| pytest with asyncio mode auto                                                                                                | in force                                                                                                            |
| ruff `S C90 N PT ERA TRY PERF C4 DTZ LOG`                                                                                    | planned (CE06)                                                                                                      |
| mypy strict                                                                                                                  | planned (CE06)                                                                                                      |
| import-linter contracts (core never imports `docscan_bg`; `api` over `services` over `repositories`; `pipeline` independent) | defined in `pyproject.toml`, run in CI (`uv run --with import-linter lint-imports`); in `pnpm lint`: planned (CE06) |
| Baselines for the new ruff and mypy rules                                                                                    | planned (CE06)                                                                                                      |

### Bash

| Rule                                                                                                                                                                                               | Status   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Scripts for the VM are files under `scripts/`, run with `pnpm vm`                                                                                                                                  | in force |
| shellcheck (warnings and above) and shfmt on every tracked `*.sh`, run on the Linux host (`pnpm lint:shell`; in `pnpm lint` and CI when a `*.sh` changes)                                          | in force |
| `set -euo pipefail` (`set -eu` for `#!/bin/sh`) in the first 25 lines; LF line endings. Offenders that deliberately count failures are listed in `scripts/shell-baseline.json`, which only shrinks | in force |

### Docker, Kubernetes, YAML, GitHub Actions and Markdown

| Rule                                                                                                                                                  | Status                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Manifests render and validate (`pnpm k8s:render`, `pnpm k8s:check`, kubeconform in the VM)                                                            | in force                                                                                                    |
| hadolint, kube-linter, yamllint, actionlint, markdownlint (`pnpm lint:docker`, `lint:k8s`, `lint:workflows`, `lint:md`; not yet in `pnpm lint`, CE10) | wrappers in place; tools not installed and baselines not generated yet (owner steps in `scripts/README.md`) |
| Markdown links resolve (`pnpm docs:check`)                                                                                                            | in force                                                                                                    |

## 4. How a rule becomes "in force"

1. Turn the tool on with the baseline of today's findings (CE03 to CE09).
2. Run it from `pnpm lint` and, through `ci-affected`, in CI (CE10).
3. Burn the baseline down until it is empty, then delete the baseline file (CE11).
4. Change the status in this page in the same commit.
