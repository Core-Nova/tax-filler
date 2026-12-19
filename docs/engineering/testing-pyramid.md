# Testing pyramid

Levels, target shares and minimums per project type (TP02). What each layer is for is in
[testing](../../skills/design/testing/SKILL.md); today's counts are in [test inventory](test-inventory.md).
Gaps named here feed TP04.

## 1. Levels

The definitions match the rules in the header of `scripts/test-inventory.mjs` (first rule that matches wins).

| Level         | Inventory rule                                                                                          | Must prove here                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Unit          | everything else                                                                                         | One rule or function: tax maths, validation, mappers, state transitions. No network, no database.                                  |
| Integration   | Testcontainers, `@SpringBootTest`, supertest, a database or broker client, or `integration` in the path | The service with real PostgreSQL, NATS or S3 (VM Docker): migrations, queries, tenant and `sub` checks, event publish and consume. |
| Contract      | `contract` or `pact` in the path                                                                        | The served OpenAPI equals the file under `contracts/`; event payloads match their schema; generated clients still compile.         |
| End-to-end    | under `packages/e2e`                                                                                    | A journey through the real UI and the full local stack (the 17 journeys in the testing skill).                                     |
| Load          | k6 script under `perf/`                                                                                 | Season-peak capacity of one hot path stays inside its budget.                                                                      |
| Accessibility | `axe`, `a11y` or `accessib` in the path                                                                 | WCAG 2.2 AA on the screens of a journey.                                                                                           |

Not separate levels in the inventory (they are counted as unit):

| Kind     | Where                                                         | What it proves                                                                   |
| -------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Golden   | tax-engine rule packs, jurisdictions, document-service corpus | Results match accountant-approved answers; extraction accuracy does not regress. |
| Property | tax-engine, identity                                          | Invariants hold for generated input (rounding, totals, no negative tax).         |
| Mutation | Pitest on tax-engine, identity                                | The tests notice a changed rule.                                                 |

## 2. Targets per project type

Shares are a percent of the project's own tests. Contract is a minimum of one test file per served API, whatever the share.

| Type                       | Projects                                                                                                              |   Unit | Integration | Contract | A11y | Why                                                                               |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- | -----: | ----------: | -------: | ---: | --------------------------------------------------------------------------------- |
| REST service with database | admin, audit, billing, compliance, conversation, filing, identity, insights, notification, practice, submission, work |  45-65 |       30-50 |      2-5 |    - | Permissions and stored money are only proven against a real database.             |
| Rules engine               | tax-engine                                                                                                            |  55-70 |       25-40 |      2-5 |    - | The wrong number is release-blocking; golden and property cases are unit.         |
| Country adapter            | jurisdictions/*                                                                                                       |    90+ |    up to 10 |        - |    - | Pure rules and forms; golden cases carry the weight.                              |
| Gateway                    | api-gateway                                                                                                           |      - |           - |        - |    - | Kong config, not code: tested by smoke and e2e; see minimums.                     |
| BFF                        | apps/bff                                                                                                              |  65-80 |       15-30 |      3-8 |    - | It holds the session and the token exchange: wrong person.                        |
| Worker / scanner           | document-service                                                                                                      |  75-90 |        8-20 |      1-3 |    - | Pipeline stages are unit; queue and storage need real NATS and S3.                |
| Client app                 | apps/client                                                                                                           |  90-95 |           - |      1-2 |  2-5 | Logic is unit; journeys belong to `packages/e2e`.                                 |
| Admin app                  | apps/admin                                                                                                            |  90-95 |           - |      1-2 |  2-5 | Staff screens decide who sees what.                                               |
| Library                    | libs/*                                                                                                                | 85-100 |        0-70 |        - |    - | Libraries with stores (web, messaging) need integration tests; the rest are unit. |
| Scripts                    | scripts, tools                                                                                                        |  80-90 |         0-5 |     5-12 |    - | Generators and checks guard the repository.                                       |
| Whole system               | packages/e2e, perf                                                                                                    |      - |           - |        - |    - | End-to-end 2-4% of all tests; at least one k6 script per hot path.                |

### Minimums

| Type             | Every ... has ...                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| REST service     | endpoint: a failure-path test (400, 401, 403, 404, 409 as it applies)                                                  |
| REST service     | endpoint that reads personal data: a cross-tenant test (other `sub` gets 403 or 404)                                   |
| REST service     | event consumer: a tolerant-reader test (unknown field ignored, missing optional field defaulted) and a redelivery test |
| REST service     | money amount: a decimal test with the currency from the pack                                                           |
| Rules engine     | rule in a pack: a golden case, and one property test per computed total                                                |
| BFF              | route: a test that a token for another user is refused                                                                 |
| Worker           | document template: a golden sample and a test that unreadable input ends as `unknown`                                  |
| Client and admin | screen: a render test in bg and en; every journey screen in an axe check                                               |
| Gateway          | route: a smoke check that it needs a valid token and has a rate limit                                                  |
| Whole system     | served OpenAPI of every service equals its contract file                                                               |

## 3. Today against the targets

Counted 2026-12-18 from [test inventory](test-inventory.md), where a Kotlin test class that extends a `@SpringBootTest` base class counts as integration; shares are rounded. Cells outside the target are marked with `!`.

| Project                |  Unit % | Integration % | Contract % |             Total | Gap                                                                                               |
| ---------------------- | ------: | ------------: | ---------: | ----------------: | ------------------------------------------------------------------------------------------------- |
| filing-service         |    12 ! |          86 ! |          0 |               276 | Unit far too low for the status machine and approval rules                                        |
| notification-service   |    37 ! |          63 ! |          0 |               285 | Too many integration, no contract test                                                            |
| submission-service     |    34 ! |          64 ! |          2 |                53 | Form 2001 row logic mostly tested through the database                                            |
| admin-service          |    16 ! |          84 ! |        0 ! |                45 | Flag rules not unit tested; no contract test                                                      |
| audit-service          |      46 |          51 ! |          3 |                35 | Slightly integration heavy                                                                        |
| tax-engine             |    49 ! |          49 ! |          2 |               214 | Rule packs mostly run through Spring; pure rule unit tests missing                                |
| billing-service        |     8 ! |          91 ! |          1 |                87 | Almost everything runs through Spring and PostgreSQL; pure money and numbering unit tests missing |
| identity-service       |     7 ! |          93 ! |        0 ! |               357 | Delegation and tenancy rules lack pure unit tests; no contract test                               |
| compliance-service     |    12 ! |          86 ! |          2 |                42 | AML rating and review rules lack pure unit tests                                                  |
| work-service           |    10 ! |          89 ! |          1 |               193 | Job pipeline rules lack pure unit tests                                                           |
| practice-service       |     3 ! |          96 ! |          1 |               107 | Restricted-client rules lack pure unit tests                                                      |
| conversation-service   |    14 ! |          85 ! |          1 |               122 | Unit far too low                                                                                  |
| insights-service       |    19 ! |          79 ! |          2 |                62 | Unit too low                                                                                      |
| document-service       |   100 ! |           0 ! |        0 ! |               628 | No queue or storage test; contract 2 of 628                                                       |
| apps/bff               |    99 ! |           0 ! |        1 ! |               719 | No integration level; few contract tests for 719 tests                                            |
| apps/client            |      99 |             0 |          1 |              1535 | Accessibility: 3 tests (0.2%), target 2-5%                                                        |
| apps/admin             |   100 ! |             0 |        0 ! |               100 | No accessibility or contract test                                                                 |
| jurisdictions/bg       |     100 |             0 |          0 |               316 | On target                                                                                         |
| libs/web, libs/testing | 27 / 33 |        73 / 0 |     0 / 67 |            51 / 6 | libs/web fine; libs/testing is contract-only                                                      |
| libs/messaging         |     100 |           0 ! |          0 |                36 | Publisher and consumer never run against real NATS                                                |
| scripts                |      88 |             2 |         10 |               341 | On target                                                                                         |
| packages/e2e           |       - |             - |          - | 136 (2.3% of all) | On target; load has 1 script                                                                      |
| api-gateway            |       - |             - |          - |                 0 | No tests counted                                                                                  |

### Largest gaps (input to TP04)

| #   | Gap                                                                                         | Why it matters                                                                             |
| --- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1   | billing-service and compliance-service: 8-12% unit, about 90% integration                   | Money and AML rules are only exercised through Spring and PostgreSQL; add pure unit tests. |
| 2   | identity-service, work-service, practice-service: 3-10% unit, identity has no contract test | The wrong person: delegation, tenancy and restricted clients need fast unit tests.         |
| 3   | document-service: no integration test (NATS, S3), 2 contract tests                          | Worker redelivery and storage failures untested.                                           |
| 4   | apps/bff: no integration, 1% contract                                                       | The only API the client calls.                                                             |
| 5   | filing-service: 12% unit                                                                    | The status machine and approval rules carry the filing.                                    |
| 6   | apps/client and apps/admin: 3 accessibility tests in total                                  | WCAG target is 2-5%; admin has none.                                                       |
| 7   | libs/messaging: no real-NATS test                                                           | Every event consumer depends on it.                                                        |
| 8   | api-gateway: 0 tests; load: 1 k6 script                                                     | Routing, limits and season peak unchecked.                                                 |
| 9   | tax-engine: 49% unit, 49% integration                                                       | Pure rule unit tests are cheaper and run on every commit.                                  |
| 10  | No contract test in admin-service, notification-service, identity-service                   | Served OpenAPI may drift from `contracts/`.                                                |

## 4. How it is measured

- `pnpm test:inventory` counts test declarations statically (nothing runs) and writes `docs/engineering/test-inventory.md`.
- `pnpm test:inventory -- --check` fails when that file is stale.
- A share is the level's count divided by the project's total in the inventory.
- Update the table in section 3 when a TP item closes a gap, when a service is added, and before each season.
- Change a target only with a reason in this file; the targets come from the risks in section 2.
- `pnpm test:quality` (in `pnpm lint`) rejects new sleeps, real clocks, real-looking personal data in fixtures and unowned skipped tests; rules in `skills/design/testing/SKILL.md`, existing findings in `scripts/test-quality-baseline.json`.
- Mutation testing (TP06) runs outside check because it is slow: `.\gradlew.bat :services:tax-engine:pitest` mutates the calculation code of tax-engine against its pure unit tests only (no Spring) and fails below a score threshold set in services/tax-engine/build.gradle.kts (94% measured, threshold 90); scope, reading the report and the known survivors are in [services/tax-engine/README.md](../../services/tax-engine/README.md#mutation-testing-h27-tp06). The client money formatting is mutation-tested on demand with Stryker (vitest runner): `pnpm --filter @taxfiller/client test:mutation` (about 1 minute, not part of `pnpm test` or CI) mutates `features/finish/model/money.ts` and the money, whole-number and percent parsing, `formatDecimal` and `currencyLabel` parts of `interview/logic.ts` (config `apps/client/stryker.config.json`) against only the pure tests listed in `apps/client/vitest.mutation.config.ts`; 94.4% measured (214 mutants; before the extra tests in `test/moneyFormat.test.ts` 86.9%), `thresholds.break` 90, report in `apps/client/reports/mutation/mutation.html` (git-ignored). The document extraction rules are mutation-tested on demand with mutmut inside the Linux VM (mutmut needs fork, so not on native Windows): `pnpm vm vm-mutation-python.sh` (under 2 minutes, not part of `uv run pytest` or `pnpm lint`) copies the service to `~/.cache/taxfiller/mutation` with its own virtualenv and mutates `pipeline/numbers.py`, `iban.py`, `expr.py`, `checks.py` and the Bulgarian `identifiers.py` and `text.py` (`[tool.mutmut]` in `services/document-service/pyproject.toml`) against the tests listed there; 98.7% measured (777 of 787 mutants killed, timeouts counted as killed; before the boundary and checksum-path tests in `tests/test_identifier_rules.py`, `tests/test_numbers.py` and the additions to `test_expr.py` and `test_checks.py` 82.2%, 626 of 761; survivors in `survivors.txt` of that folder). The 10 survivors are equivalent mutants: a month 13, 33 or 53 that `date()` refuses anyway, the check digit's own weight 11 (a multiple of 11), a `range(9)` or `<=` that runs one empty extra step, an empty-string default that is never reached, and a no-break space that `str.strip` and the digit filter drop anyway. A leading decimal mark (`,50`, `.50`) is refused (None) rather than read as 50.00 (`tests/test_numbers.py`).
