# tax-filler

Guided tax-return platform for Bulgarian individuals (form 2001, чл. 50 ЗДДФЛ)
with an accountant mode: Kotlin services, a TypeScript BFF, an Expo client (phone and web),
a Python document scanner and an admin panel, in one monorepo.

Design document: https://claude.ai/artifact/7AhpjdKWNSHVr8yQk2dksA

## Work plan

The task list is the "UI · To-do" tab of the design document: phases A to R in
dependency order, first unticked item is next. Choices made without asking are
in the "Assumptions" tab; follow the user's edits there. A scheduled routine
("Tax filler: continue design and build") works through the list every 6 hours.
Build items include their tests and end with a local commit (the message has no Co-Authored-By trailer and no
mention of Claude or AI, whatever a tool suggests); never push: not to GitHub and not to
the local Gitea (`pnpm git:sync` is off until the owner says otherwise). The repository on GitHub is
`Core-Nova/tax-filler`; only the owner pushes to it, with GitHub Desktop.
Tick each item in the same run as its commit, and at the end of every run update
the "Progress & blockers" tab (counts per phase, milestones, running now, blockers).

## Environment (checked 2026-11-15)

Windows 11 host with an Ubuntu 24.04 virtual machine under WSL 2 named
`Ubuntu-24.04` (default user `dev`, passwordless sudo, systemd on).

- **Docker Desktop on Windows does not work on this machine. Do not use it.**
  All containers run with Docker Engine inside the VM:
  `wsl -d Ubuntu-24.04 -- docker compose -f /mnt/c/Users/fiher/coding/tax-filler/docker-compose.yml up -d`
- Ports published by containers in the VM are reachable from Windows at `localhost`.
- The repository is visible in the VM at `/mnt/c/Users/fiher/coding/tax-filler`.
- Multi-line shell for the VM goes in a script file under `scripts/` and is run
  with `pnpm vm <script>.sh [args]` (`scripts/lib/linux-host.mjs`; the same command works on macOS and Linux);
  inline quoting through PowerShell breaks. `pnpm vm vm-check.sh` verifies the VM.
- Other machines: the repository also runs on macOS and Linux (README, "Getting started"); on a Mac the VM is Lima
  (`lima:taxfiller`, `pnpm vm:create`, [deploy/vm/README.md](deploy/vm/README.md)), and new images and tool downloads must have an ARM build. Never hard-code
  `/mnt/c/...` or `C:\...` paths in scripts; take them from `scripts/lib/linux-host.mjs` or `$REPO`.
- Windows host: git 2.51, Node 22.20, npm, pnpm 12, JDK 21 (Temurin), Python 3.13,
  uv, k6, Tesseract 5.4 (Bulgarian data in `services/document-service/tessdata`,
  pass `--tessdata-dir`).
- VM: Docker 29 with Compose, JDK 21, Python 3.12, git, Tesseract 5.3 with
  `bul`, `eng`, `osd`.
- Web app in development: `pnpm --filter @taxfiller/client web` (port 8082). Do NOT set
  `CI=1` for it: Expo then turns off file watching and keeps serving the old bundle.
  After adding new route files, restart it with `--clear`.
- Deployment: k3s in the VM, GitOps with a local Gitea and Argo CD; GitHub Actions builds images and
  release files but reaches no cluster ([deploy/SKILL.md](deploy/SKILL.md)). Never push to either.
  URLs (TLS from the local CA, `curl --ssl-no-revoke --cacert deploy/k8s/local-ca.crt`):
  `https://git.taxfiller.localhost`, `https://argocd.taxfiller.localhost`,
  `https://headlamp.taxfiller.localhost`, `https://status.taxfiller.localhost` (status page, OP02, not installed), `https://admin.taxfiller.localhost` (admin panel; per
  environment `admin.<env host>`, address allow list in prod), `https://errors.taxfiller.localhost` (GlitchTip error
  tracking, OP01; not installed), `https://analytics.taxfiller.localhost` (Umami analytics, OP03; not installed); app environments `taxfiller.localhost` (overlays/local-vm,
  by hand), `prod.taxfiller.localhost` (Argo CD, 2 replicas), `staging.` (parked) and `dev.`
  (manual sync). Commands: `pnpm git:sync` (main to Gitea), `pnpm k8s:park|unpark <env>`,
  `pnpm k8s:mem`, `pnpm k8s:gen` + `pnpm k8s:render` (overlays are generated: edit
  `scripts/k8s-gen-overlays.mjs`, not the files). Credentials are in git-ignored `*.env` files
  under `deploy/` (see `deploy/README.md`). `k9s` and `kubeconform` are in the VM.
  Drive C: holds the VM disk (about 260 GB free since 2026-11-23).
- The VM shuts down about a minute after the last WSL command ends, taking the containers and k3s
  with it. Before long test runs keep one idle WSL process open in the background:
  `wsl -d Ubuntu-24.04 -- sleep infinity`.

## Commands (from the repository root)

| What                                                               | Command                                                                                                                                                   |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Containers for local work (PostgreSQL, Redis, NATS, Mailpit, S3)   | `pnpm infra:up` / `infra:down` / `infra:status`                                                                                                           |
| Everything as containers (`localhost:8082`, admin panel 8088)      | `pnpm stack:up` (`-- --e2e` all features on, `-- --build bff`) / `stack:down` / `stack:status`; `pnpm stack:gen` after a change in `deploy/k8s/base/apps` |
| Everything: lint and all tests                                     | `pnpm lint`, then `pnpm test` (= `test:ts`, `test:kotlin`, `test:python`)                                                                                 |
| One Kotlin service or lib (build, tests, ktlint, detekt, ArchUnit) | `.\gradlew.bat :services:<name>:check` (`:libs:<name>:check`)                                                                                             |
| Run a Kotlin service locally                                       | `.\gradlew.bat :services:<name>:bootRun`                                                                                                                  |
| BFF, client, admin app                                             | `pnpm --filter @taxfiller/bff start` · `pnpm --filter @taxfiller/client web` · `pnpm --filter @taxfiller/admin dev`                                       |
| TypeScript tests of one package                                    | `pnpm --filter @taxfiller/<pkg> test`                                                                                                                     |
| document-service                                                   | in `services/document-service`: `uv run pytest`, API `uv run python -m docscan.api`, worker `uv run python -m docscan.worker`; `pnpm lint:python`         |
| End-to-end (needs the local stack running)                         | `pnpm e2e`                                                                                                                                                |
| Contracts, docs, flags, secrets                                    | `pnpm contracts:lint` · `pnpm docs:api` (API portal in build/api-docs, internal) · `pnpm docs:check` · `pnpm flags:check` · `pnpm check:secrets`          |
| Offline contract check (run by `pnpm lint`)                        | `pnpm contracts:check`                                                                                                                                    |
| Jobs CI would run for the current changes                          | `pnpm ci:affected`                                                                                                                                        |
| Cluster in the VM                                                  | `pnpm k8s:up`, `pnpm k8s:check`, `pnpm k8s:smoke`; local-vm apps: `scripts/vm-k8s-apps.sh` (run in the VM)                                                |
| Images                                                             | `scripts/docker-build-all.sh --push <service>` (run in the VM)                                                                                            |

- Not installed: Android SDK and emulator, Maestro, GitHub CLI, Kong (will run
  as a container), Prometheus/Loki/CloudNativePG/Kyverno/Tempo (not installed yet; values in
  `deploy/platform/monitoring` incl. `tempo-values.yaml`, install owner-run, items Y09–Y13, OP04). iOS builds are not possible on Windows.

## Layout

```
apps/client/      React Native + Expo → iOS, Android, web (one codebase)
apps/bff/         TypeScript backend-for-frontend
apps/admin/       admin panel (staff accounts, feature flags)
jurisdictions/    country adapters (bg; xt, a fictional test country) and their packs
libs/             shared Kotlin; libs/jurisdiction (adapter interfaces, registry), libs/pdf (PDF tools)
services/         api-gateway, identity-service, filing-service, tax-engine,
                  document-service, submission-service, notification-service,
                  billing-service, audit-service, admin-service; for firms:
                  practice-, work-, conversation-, compliance-, insights-,
                  accounting-service
packages/         shared TypeScript (api-types, authz, flags, test-data) and e2e tests
contracts/        OpenAPI, AsyncAPI, service calls
deploy/           Kubernetes, Argo CD, platform tools
skills/tax-law/   tax law per country (bg/: forms, documents, deadlines)
skills/design/    business impact, design considerations, testing
```

Each app and service folder has a `SKILL.md` with its contract and rules.

## Which skill to read

| Working on                                | Read first                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| Anything involving tax rules or form rows | `skills/tax-law/bg/tax-overview/SKILL.md`, then the topic skill it links |
| A service or app                          | the `SKILL.md` in its folder                                             |
| Deployment, images, releases              | `deploy/SKILL.md`                                                        |
| A new feature or architectural change     | `skills/design/design-considerations/SKILL.md`                           |
| Prioritisation or trade-offs              | `skills/design/business-impact/SKILL.md`                                 |
| Any test                                  | `skills/design/testing/SKILL.md`                                         |
| Any code                                  | `docs/engineering/code-guidelines.md` (binding)                          |
| API or event shapes                       | the file under `contracts/` (index in contracts/README.md)               |

All documentation is indexed in `docs/README.md`; link every new README or SKILL.md there.

## Code rules (from the owner, binding; details in docs/engineering/code-guidelines.md)

- Layers: controller → service → repository, with entity, dto, model, mapper, client, config.
- Functions at most 120 lines, at most 3 levels of nesting, no function inside a function.
- SOLID; dependencies on interfaces, wired in config.
- Unfinished or switchable behaviour goes behind a feature flag read through the flag client.
- Every main folder has a README linked from `docs/README.md`.

## Non-negotiables

- Money is decimal. Currency follows the rule pack (pack.yaml).
- Tax-year-dependent logic lives in tax-engine rule packs, never in service code.
- Authorize on token `sub`, audit on `act`; every service checks for itself.
- No personal or tax data in logs, analytics, notifications or test fixtures.
- document-service uses no LLM and no cloud OCR.
- Tax-law skills are engineering reference, not legal advice; items marked
  `[verify]` must be checked against primary sources before a rule ships.

## Monorepo rules

- Shared code goes in `libs/` (Kotlin) or `packages/` (TypeScript).
- Services depend on libs, never on each other (enforced by the build: `verifyModuleBoundaries` runs in `check`).
- Each service builds, tests and ships alone: `.\gradlew.bat :services:<name>:build`, one Dockerfile and one Kubernetes Deployment per service.
- Services talk only over HTTP and events, never through each other's database.
- CI is path-filtered (`.github/workflows/ci.yml`, README section "Continuous integration"): `scripts/ci-affected.mjs`
  derives the jobs from the real graphs (Gradle `project()` edges, pnpm `workspace:*`), so a lib change rebuilds its
  dependents and a new service needs no workflow edit. Never hand-list services in CI. `ci.yml` stays read-only.
- CI may push images to GHCR and commit release files (owner, 2026-12-29), only from `images.yml`, `release.yml`, `promote.yml` and
  `registry-cleanup.yml`; it never touches a cluster (Argo CD reads git). This is no leave to push from a local session.
