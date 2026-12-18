# Code guidelines

Rules every change follows, in every language in the monorepo. Reviews and the scheduled routine
check against this page; the lint and architecture tests listed at the end enforce most of it.
The rules per service type and per language, and which checks run today, are in
[coding excellence](coding-excellence.md); the type of each folder is in [service-types.yaml](service-types.yaml).
The rules come from the project owner (2026-11-16) and are not optional.

## 1. Layered architecture

Every service and the BFF use the same layers. A layer may call only the layer below it.

```
controller  →  service  →  repository  →  database
   ↑ DTOs         ↑ models     ↑ entities
```

| Layer                                                   | Does                                                                                                                                           | Never                                                     |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **controller** (`api/` in Python, `routes/` in the BFF) | HTTP or event in, HTTP or event out: parse and validate the DTO, read the principal, call one service method, map the result to a response DTO | Business rules, SQL, calls to other services              |
| **service**                                             | Business rules and orchestration; transactions start here; authorization decisions (owner or delegate)                                         | Know about HTTP, JSON or SQL                              |
| **repository**                                          | Read and write one aggregate in its own database                                                                                               | Business rules; calls to other repositories' tables       |
| **client** (`clients/`)                                 | Calls to another service over HTTP, behind an interface                                                                                        | Be called from a controller                               |
| **entity**                                              | Database row shape (JPA or plain mapping)                                                                                                      | Leave the repository/service boundary; go into a response |
| **dto**                                                 | Request and response shapes of the public contract (matches `contracts/`)                                                                      | Contain behaviour                                         |
| **model**                                               | Domain types used inside the service (e.g. `TaxCase`, `Money`)                                                                                 | Depend on frameworks                                      |
| **mapper**                                              | Pure functions entity ↔ model ↔ dto                                                                                                            | Side effects                                              |
| **config**                                              | Wiring, properties, beans                                                                                                                      | Business rules                                            |
| **event**                                               | Publishers and consumers of JetStream messages                                                                                                 | Business rules (they call a service)                      |

Package layout, Kotlin (`bg.taxfiller.<service>`):

```
controller/  service/  repository/  entity/  dto/  model/  mapper/  client/  event/  config/
```

Python (document-service `docscan`): `api/` (controllers), `services/`, `repositories/`,
`schemas/` (DTOs), `models/`, `clients/`, `events/`, `config.py`. The scanning pipeline lives in
`pipeline/` as a domain module used by `services/`.

TypeScript BFF: `routes/` (controllers), `services/`, `clients/` (upstream services), `schemas/`
(DTOs, zod), `models/`, `config/`.

Client app (Expo): `src/app/` holds screens only (routing); each feature lives in
`src/features/<feature>/` with `components/`, `hooks/`, `api/`, `model/`; shared UI in
`src/components/`.

## 2. Function shape

- **At most 120 lines per function**, counted from signature to closing brace, blank lines and
  comments included. Aim for under 40.
- **At most 3 levels of nesting** inside a function body. Each `if`, `else`, `for`, `while`,
  `when`/`switch`, `try`, `catch` and nested block counts as one level. Use early returns, guard
  clauses and extracted functions instead of deeper nesting.
- **No function defined inside another function.** No local `fun` in Kotlin, no nested `def` in
  Python, no `function` declarations or named arrow functions assigned inside another function
  in TypeScript. Allowed: lambdas passed straight as an argument (`list.map { … }`,
  `items.filter((x) => …)`), and in React components the event handlers that hooks require
  (`useCallback(() => …)`), because the framework needs them there.
- **At most 5 parameters**; more means a parameter object.
- Files stay under 400 lines; a bigger file is split by responsibility.

## 3. SOLID, applied

- **Single responsibility.** One class does one job; a service class is named after what it
  decides (`ProposalConfirmationService`), not `Manager` or `Helper`.
- **Open/closed.** New question types, document templates, email templates and feature flags are
  added as data or a new class registered in a list, never by editing a `when` in five places.
- **Liskov.** Implementations of an interface (e.g. `EmailSender`: SMTP, log-only) behave the
  same for every caller; tests run one contract test against all of them.
- **Interface segregation.** Small interfaces per use (`CaseReader`, `CaseWriter`), not one fat
  repository interface handed everywhere.
- **Dependency inversion.** Services depend on interfaces (repositories, clients, clocks, flag
  evaluators); concrete classes are wired in `config/`. Time comes from an injected `Clock`.

## 4. Feature flags

Every new user-visible behaviour that is not finished, or that we may want to turn off, goes
behind a flag. Flags are read through the shared flag client (`libs/flags`, `packages/flags`,
`docscan.flags`), never by reading environment variables directly. Rules:

- Flag keys are `area.behaviour` in lower case (`questionnaire.guide_avatar`).
- Each flag has an owner, a description and a removal date in its definition; a test fails when
  a flag is past its removal date.
- Code paths for both values are tested.
- A flag never decides authorization or which tax rule applies (that is the rule pack's job).

## 5. Documentation

- Every top-level folder (`apps/`, `services/`, `libs/`, `packages/`, `contracts/`, `deploy/`,
  `infra/`, `scripts/`, `skills/`, `docs/`) has a `README.md` saying what is inside and linking
  each child.
- Every app, service, lib and package has a `README.md` (how to run, test, configure) and, for
  apps and services, a `SKILL.md` (contract and rules for agents).
- Every document is reachable from [`docs/README.md`](../README.md), the main index. A check
  (`pnpm docs:check`) fails when a README or SKILL.md is not linked from the index or when a
  link is broken.
- Public classes and functions get a one-line comment saying why they exist, not what the code
  says.

## 6. Other rules that already apply

- Money is decimal; currency follows the rule pack (`pack.yaml`; CY06): tax-engine reads it from the pack header, filing-service stores the pack's currency on a new case, firm services read a `CurrencyCalendar` configured from the packs. No code picks a currency by year.
- Tax-year logic lives in tax-engine rule packs.
- Authorize on token `sub`, audit on `act`; every service checks for itself.
- No personal or tax data in logs, analytics, notifications, flags or test fixtures.
- Services talk over HTTP and events only, never through each other's database.

## 6a. Commits

Commit subjects follow [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`.
Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `build`, `ci`. The scope is optional and names the
area (`filing`, `client`, `deploy`). The work item id from the design document's to-do list may follow the
type, before the subject, for example `feat(filing): PV18 case history`. Keep the subject short and in the
imperative. The body, when there is one, says why.

## 7. Enforcement

| Rule                 | Kotlin                                                                                 | TypeScript                                            | Python                        |
| -------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------- |
| Function ≤ 120 lines | detekt `LongMethod` 120                                                                | ESLint `max-lines-per-function` 120                   | `scripts/check-code-shape.py` |
| Nesting ≤ 3          | detekt `NestedBlockDepth` 4 (reports 4 and deeper)                                     | ESLint `max-depth` 3                                  | ruff `PLR1702` max 3          |
| No nested functions  | detekt custom rule `NoLocalFunction`                                                   | ESLint `no-restricted-syntax` for nested declarations | `scripts/check-code-shape.py` |
| ≤ 5 parameters       | detekt `LongParameterList`                                                             | ESLint `max-params` 5                                 | ruff `PLR0913`                |
| Layers               | ArchUnit test per service (`libs/testing` `assertArchitecture(ServiceType.<type>, …)`) | dependency-cruiser rules for the BFF and client apps  | import-linter contracts       |
| Docs linked          | `pnpm docs:check`                                                                      |                                                       |                               |

Existing code that breaks a rule is listed in a baseline file per module; the baseline may only
shrink. New code must pass without additions to the baseline. Python: `pnpm lint:python` also runs ruff
with the extra families `S C90 N PT ERA TRY PERF C4 DTZ LOG`, mypy strict and import-linter; the first two compare
their findings per rule and file with a baseline JSON (`node scripts/check-python-baseline.mjs --update` after
fixing some; see the document-service README, "Quality gates").

## 8. Expand then contract (database migrations)

Applies to every service: Flyway `V*.sql` in Kotlin, Alembic `versions/` in Python. During a rollout
the previous release still runs against the new schema, and a rollback runs it again.

- **A release only adds:** new tables, new nullable columns or columns with a default, new indexes,
  new constraints that existing rows satisfy. Code reads the new shape and still tolerates the old.
- **A drop or rename of something the previous release reads happens one release later**, after the
  release that stopped reading it is live everywhere. A rename is an add, a copy, a switch of the
  readers, and a drop in a later release.
- A migration that does drop or rename must say why it is safe in a comment:
  `-- contract: <reason>` in SQL, `# contract: <reason>` in Python. `pnpm migrations:check`
  (`scripts/check-migrations.mjs`, part of `pnpm lint`) fails on `DROP TABLE`, `DROP COLUMN` and
  `RENAME` without it. Applied Flyway files are never edited, so migrations that predate the rule
  are listed in `ALLOWED` in the script; the list may only shrink.
- Python services run Alembic at start under an advisory lock; a database made by an older runner is
  stamped, never recreated.
