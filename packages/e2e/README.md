# e2e

Playwright journeys (sign-up and sign-in, employee, freelancer, back-and-change, validation, TLS) in a
real Chromium, with a mobile and a desktop project. Each test registers a fresh user.

## Run

The full local stack must already be running (web :8082, BFF :8080, identity :8081, tax-engine, filing,
Mailpit :8025).

```bash
pnpm --filter @taxfiller/e2e exec playwright install chromium   # once
pnpm e2e                                                        # = pnpm --filter @taxfiller/e2e test
pnpm --filter @taxfiller/e2e test:cluster                       # against https://taxfiller.localhost
pnpm --filter @taxfiller/e2e typecheck
```

## Zero-downtime rollout test (Y15)

`tests/rollout/zero-downtime.spec.ts` has its own config (`playwright.rollout.config.ts`; the normal suite ignores `tests/rollout`) and
needs the cluster: it answers questions for minutes while `scripts/vm-rollout-test.sh` restarts the Deployments. Start both with
`pnpm rollout:test [namespace]`; `E2E_ROLLOUT_URL` and `E2E_MAILPIT_NS` aim it at another environment. See
[docs/testing/zero-downtime.md](../../docs/testing/zero-downtime.md). Output goes to `rollout-results/` (git-ignored).

## Password-reset limit

identity-service allows 10 password-reset requests per client address per hour, and every e2e run comes from the
same address, so more than about four full runs an hour make `password-reset.spec.ts` time out waiting for the
mail. For a local identity started for e2e runs, raise it with the environment variable
`TAXFILLER_IDENTITY_PASSWORDRESET_PERIPLIMIT=1000` (Spring relaxed binding of
`taxfiller.identity.password-reset.per-ip-limit`); never in a deployed environment.

## Flags and screens between questions

The journeys walk one question per screen, so `fixtures.ts` pins the client flag
`questionnaire.desktop_block_page` off by rewriting `GET /api/v1/flags` in the browser (`PINNED_FLAGS`);
`block-page.spec.ts` turns it on with `test.use({ flags: … })` and runs in the desktop project only.
`pick` and `proceed` pass the section-break screen between blocks ("Готово с „…“", J12) on their own;
after a reload call `passSectionBreak`, because which breaks were seen is kept in memory only.

## Desktop, keyboard, layout and accessibility specs

- `keyboard.spec.ts` (Z02, desktop project): Tab order on Home and on a question, Space ticks a multi-choice answer,
  number keys pick a single-choice answer, Enter confirms a focused answer, to the end of a section.
- `documents-desktop.spec.ts` (Z03 and L06, desktop project): uploads a synthetic sample of document-service's golden set
  (`services/document-service/tests/fixtures/sb_45_1.label_value.00.pdf`, made-up values) through the file chooser and
  checks the values beside the page image, the highlight following the field in focus. Drop tests (L06): a `DragEvent` with a `DataTransfer` of the same sample, a
  wrong-type file and an empty file is dispatched on the drop area (three rows, one result each, summary), a drop on the
  body is refused (`defaultPrevented`), and the "choose from your computer" button opens a multiple-file chooser whose
  files go through the same checks.
- `milestone-2.spec.ts` (J19, both projects): the employee-with-two-children journey in Bulgarian, then the same screens in English, auditing every screen (console and network errors, sideways scroll, clipped text, unnamed controls, Tab order and focus ring, axe, wrong-language words) and writing one json per layout and a screenshot per screen to `test-results/j19` (`J19_OUT`). It collects findings and does not fail on them; results: [docs/testing/milestone-2-check.md](../../docs/testing/milestone-2-check.md).
- `layouts.spec.ts` (Z04, desktop project): welcome, sign-in, home, a question, the block page, documents, review and
  account at 1920 and 1024 pixels wide do not scroll sideways (`desktop.ts`, `expectNoSideScroll`).
- `accessibility.spec.ts` and `firm/accessibility-firm.spec.ts` (Q04, both projects): axe-core through
  `@axe-core/playwright` (pinned to an exact version) with the tags wcag2a, wcag2aa, wcag21a, wcag21aa and wcag22aa and
  **no rule switched off** (`a11y.ts`). A new violation fails the spec; fix the screen, do not exclude the rule.
- `google-sign-in.spec.ts` (GS13 and GS08, desktop project): Sign in with Google against the mock OpenID provider of the dev
  stack (container `mock-oidc`, `infra/mock-oidc/config.json`, issuer `http://localhost:8189/google`; the stack runs with
  `identity.google_sign_in` on). New person with terms, returning person, a matching address needing the password once,
  cancelled terms, the account screen (linked, unlink refused for a Google-only account, unlink after the confirm step, link
  from the account screen) and axe on the Google pages. Skipped with a reason when the mock does not answer. The mock's
  configured claims win over claims typed on its login form, so the unverified-address case needs a request mapping for subjects
  starting with `unverified-`; without it that case skips.
- `log-audit.spec.ts` (P04, desktop project): one journey (sign-up, answers, a typed document, Your details, the prepared return, a
  password-reset request, the data export) with synthetic marker values (names, EGN, address, IBAN, amounts, an e-mail with a random tag).
  Afterwards `scripts/log-audit.mjs` scans the service logs for the markers and for EGN, IBAN, e-mail and card patterns; the spec fails
  with service, line and kind (never a value). Logs: start the stack with `pnpm dev:stack -- --logs` (folder `.dev-logs`, or `LOG_AUDIT_DIR`),
  or save the stack output to a file and set `LOG_AUDIT_FILE` (lines prefixed `[service] `). Without logs the journey still runs and writes
  `.dev-logs/audit-markers.json` for a later `node scripts/log-audit.mjs --dir .dev-logs`; `LOG_AUDIT_REQUIRE=1` makes missing logs a failure.
- `i18n.spec.ts` (Q06, both projects): the main screens (home, documents, details, review, finish, account, security, data access,
  delegations, update-app, not-found, the first questions, and signed out: welcome, sign-up, forgot and reset password, verify, account
  deleted) in Bulgarian and in English. Fails on raw message keys, unfilled `{placeholders}`, `undefined`/`NaN`, Latin words on a Bulgarian
  screen and Cyrillic on an English one (allow lists in `i18n.ts`: format and brand names, key names, the language switch). The language
  is kept in memory only, so the walk switches once and then navigates inside the app (`goInApp`). The unit-level check of the catalogues
  is `apps/client/test/catalogue.test.ts`.
- `desktop-frame.spec.ts` (Z01, desktop project, sets its own window sizes): the questionnaire frame. At 1024 and 1920
  pixels the stage list (240), the question column (up to 640) and the side panel (280) sit side by side, the stage
  states are words, the panel shows the amount before the help and is no live region, the primary button is under the
  content and left aligned; at 1280 Tab runs skip link, question column, stage list, strip, the skip link moves focus
  into the question column and a done stage opens its first question; at 800 the column is centred, the button is 320
  wide, the stage list is a drawer (Tab stays inside, Escape and Close give focus back to the stage name) and help is a
  560 wide bottom sheet; resizing between 390 and 1920 keeps the question and a typed amount; the block page gets the same
  frame (help of the question in focus in the panel); 390 keeps the phone layout. axe runs on every state. With
  `SHOTS_DIR=<folder>` set the spec saves a screenshot per size.
- Earlier question screens stay in the page (hidden) while a person walks on, so specs that look for a test id which
  every question screen has (for example `skip-link`, `stage-open-*`) select the visible one with `>> visible=true`.
- `journey-employee.spec.ts`, `journey-freelancer.spec.ts`, `journey-currency.spec.ts` (M15, both projects): full journeys from sign-up
  (through the app, address verified from the Mailpit mail) to the prepared return, with synthetic people and children
  (`journey.ts` holds the shared steps and, in `EMPLOYEE_RESULT` and the spec header, the expected amounts with their arithmetic).
  Employee with two children 2026 (refund 213,55 €), civil-contract freelancer 2026 (to pay 1 083,00 €), and one account with a 2026 and
  a 2025 return: the 2025 screens, PDF and BFF answers are in лв. only (refund 800,00 лв.), the 2026 ones in € only. The second return
  is started from Home (`start-BG-2025`, needs the registry to list 2025 as open) and every later screen is reached inside the app
  (`goInApp`), because a full page load goes back to the default return.

## Isolation specs (AC12)

`tests/isolation/` (desktop project): one accountant (own solo workspace, accountant tier), a managed client (made by the
workspace, AC06), a personal client who gave a grant (PV10) and a third person with nothing to do with either. Each has a case
and a typed document with a marker only they hold, so a leak is a marker or id in a body. Helpers in `world.ts` (the people,
`bff`, `expectRefused`), `probes.ts` (every case and document route against another person's ids, guessed ids included).

- `isolation.spec.ts` (read-only): the accountant's lists (own cases, grants, workspace clients) hold their own clients only; acting
  for the managed client (custodian token) and under the grant: the other client's and the stranger's case, documents, values,
  review, details, history, guessed ids and a foreign document id under an own case are 403/404; the account export is
  refused; the managed client's export and the firm search carry nothing of the others; the stranger is refused on all ids and on
  the workspace routes (list, slots, export, switch, the accountant's grant); "who saw my data" lists the accountant for the client and
  not for the stranger.
- `lifecycle.spec.ts` (mutating, serial): the grant revoked ends access within the five minutes a token lives (annotation
  `revocation` records the seconds; services follow revoked grants, so normally seconds); the managed client archived: the exchange refuses at once
  and the token handed out ends within five minutes (`custody-ended`); a claimed client (mailed code, own account) sees only their own
  case and document, custody is over (the exchange is refused), the accountant reaches the data through the grant the claim gave
  and the client's access list names the accountant. The archive and revoke tests can take up to about 5 minutes each.

Needs (set in the shell before `pnpm dev:stack -- --e2e`, plus the dev admin of `dev-admins.env`):

| Service                                          | Variable                                                      | Flags                                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| identity                                         | `IDENTITY_FLAGS_ENABLED`                                      | `identity.custodian_exchange,accountant.workspace_clients` (and `identity.google_sign_in` as before)               |
| filing                                           | `FILING_FLAGS_ENABLED`                                        | `accountant.taxpayer_access`                                                                                       |
| document                                         | `DOCUMENT_FLAGS_ENABLED`                                      | `accountant.taxpayer_access` (and `firm.files` as before)                                                          |
| billing                                          | `BILLING_FLAGS_ENABLED`                                       | `accountant.slots` (staff set the workspace's slots with the dev admin; a custodian opens a case only with a slot) |
| notification                                     | `NOTIFICATION_FLAGS_ENABLED`                                  | as before (`email.accountant_network`); the claim mail must reach Mailpit                                          |
| BFF (client flag, from admin-service's snapshot) | admin API `PUT /api/admin/flags/accountant.workspace_clients` | on, else every managed-client route is 404                                                                         |

The BFF reads `accountant.workspace_clients` from admin-service, not from an environment variable: turn it on there for the
environment the stack uses. Without the flags the specs fail in `beforeAll` (creating the client or the case) with the
answer shown.

## Configuration

`E2E_TARGET=local` (default) or `cluster` derives every URL, the session cookie name and Mailpit
(`tests/env.ts`). Cluster mode starts a `kubectl port-forward` to Mailpit in `global-setup.ts` and runs
with one worker because Kong limits `/login`. Details and caveats: [repository README](../../README.md),
section End-to-end tests. The HTML report goes to `playwright-report/` (git-ignored).
