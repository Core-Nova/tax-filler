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

## Journeys (Q03)

The 17 journeys of [skills/design/testing/SKILL.md](../../skills/design/testing/SKILL.md) and the spec that covers each. "Full" means
every assert of the journey is made; "part" says what is not.

| #   | Journey                                       | Spec(s)                                                                                | Coverage                                                                                                                                                                                   |
| --- | --------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Anonymous estimate to sign-up                 | `journey-estimate.spec.ts`, `limits.spec.ts` (429), `auth.spec.ts` (sign-up)           | Full for the API and the sign-up form (e-mail and password only). The landing page has no estimate form yet, so the estimate is called on the BFF.                                         |
| 2   | Employee with two children claims relief      | `journey-employee.spec.ts`, `children.spec.ts`, `milestone-2.spec.ts`                  | Full (typed certificate, relief, review amounts, PDF). The certificate is typed, not scanned: the scanned upload is journey 5/6 and `documents-desktop.spec.ts`.                           |
| 3   | Freelancer with civil-contract income         | `journey-freelancer.spec.ts`, `freelancer.spec.ts`, `smoke-review.spec.ts`             | Full for 25% expenses, contributions and tax due. Payment slips are not uploaded (income from private people needs no document).                                                           |
| 4   | Landlord, tenant is a private person          | `journey-landlord.spec.ts`                                                             | Full: answers only, no document, 10% expenses, tax due 540,00.                                                                                                                             |
| 5   | Document the scanner cannot identify          | `journey-unknown-document.spec.ts`                                                     | Written, **not run end to end**: needs the scan worker; skips with the status it saw when the worker does not answer within 2 minutes.                                                     |
| 6   | Low-confidence field                          | `journey-low-confidence.spec.ts`, `documents-desktop.spec.ts`                          | Full on the real check screen with a served proposal (empty field, highlight, confirm disabled until typed). A scanned low-confidence sample is not used.                                  |
| 7   | Pay, approve, guided filing, NRA number       | `journey-filing.spec.ts`                                                               | Part: prepared, approved, marked filed on the review screen, PDF downloadable, locked. Paying (no checkout in the BFF) and the guided filing with the NRA number (no field) are not built. |
| 8   | Accountant invites client; client grants edit | `accountant-network.spec.ts`, `isolation/lifecycle.spec.ts` (claim)                    | Full for invitation mail, grant and both views.                                                                                                                                            |
| 9   | Accountant prepares, client approves          | `accountant-network.spec.ts`                                                           | Full (acting banner, the accountant refused `owner_in_person_required`, client approves).                                                                                                  |
| 10  | Client revokes the grant mid-session          | `accountant-network.spec.ts`, `isolation/lifecycle.spec.ts`                            | Full.                                                                                                                                                                                      |
| 11  | Accountant tries another one's client         | `accountant-network.spec.ts`, `isolation/isolation.spec.ts`                            | Full for 403/404 and nothing rendered; the audit row is asserted in the isolation specs ("who saw my data").                                                                               |
| 12  | Two editors on one case                       | `journey-two-editors.spec.ts`                                                          | Part: two sessions of one person, the stale writer gets 409 `case_changed`, nothing is lost. The conflict banner of the question screen is not driven; the document check screen shows it. |
| 13  | Change after approval                         | `journey-change-after-approval.spec.ts`                                                | Full: approval voided, filing and approving refused, prepared and approved again.                                                                                                          |
| 14  | Tax year 2025 vs 2026                         | `journey-currency.spec.ts`                                                             | Full.                                                                                                                                                                                      |
| 15  | Language switch bg/en                         | `i18n.spec.ts`, `milestone-2.spec.ts`                                                  | Full for the main screens and the employee journey.                                                                                                                                        |
| 16  | Account deletion                              | `account.spec.ts`, `limits.spec.ts` (re-authentication), `google-sign-in.spec.ts` (7b) | Full for the BFF (session gone, sign-in refused). "Data gone from every service API" is asserted per service by the services' own tests.                                                   |
| 17  | Session expiry and rate limiting              | `journey-session.spec.ts`, `limits.spec.ts`                                            | Full: the session cookie gone, 401, sign-in offered, back in the app; 429 with a wait message for sign-in, reset, export and estimate.                                                     |

### Smoke subset

`@smoke` (Playwright tags, `{ tag: '@smoke' }`; Playwright 1.65 here, tags need 1.42): one fast test per critical journey, run with
`pnpm --filter @taxfiller/e2e smoke`: sign-in (`auth.spec.ts`), a questionnaire (`employee.spec.ts`), an upload
(`documents-desktop.spec.ts`, desktop only, needs the scan worker), the review (`smoke-review.spec.ts`) and the firm's Today
(`firm/phone.spec.ts`, mobile; makes a firm through the APIs first, `world.ts`).

`@pr` marks the journeys the testing skill names as the PR smoke set (2, 3, 7, 9 to 11) that are longer than a minute:
`journey-employee`, `journey-freelancer`, `journey-filing` and `accountant-network`. `pnpm --filter @taxfiller/e2e smoke:pr` runs both tags.

### In CI (S04)

The `e2e` job of `.github/workflows/ci.yml` runs `pnpm --filter @taxfiller/e2e smoke` on an ubuntu runner against a stack built from the
checkout (compose containers, `scripts/dev-stack.mjs --skip web`, the `expo export` web build served by `scripts/serve-web-export.mjs` on :8082)
and uploads `playwright-report` as an artifact. It runs when `scripts/ci-affected.mjs` prints `e2e: true` (see the README, "Continuous integration").
Written without a GitHub run: the first run on a runner has not happened yet.

### Status of the Q03 specs (2026-12-18, local stack)

Run and passing on the desktop project: `journey-estimate`, `journey-landlord`, `journey-session`, `journey-two-editors`,
`journey-change-after-approval`, `journey-low-confidence`. `journey-unknown-document` skipped itself: the scan worker of the local
stack did not take the upload (the document stayed "reading"), so journey 5 and the upload smoke test (`documents-desktop.spec.ts`, which failed waiting for "check values") have **not run end to end yet**. Smoke and `@pr` that ran and passed: sign-in, questionnaire and review (both projects), `journey-employee`, `journey-freelancer`, `journey-filing`. The firm Today smoke test (`firm/phone.spec.ts`) did **not** finish within 7 minutes while making its firm, so it is unconfirmed; `accountant-network.spec.ts` was not run in this pass.

## Help center and support inbox (OP08)

`tests/admin/help-support.spec.ts` (tag `@admin`, desktop project; helpers in `tests/admin/help-support.ts`): with `support.help_center` on, an
ADMIN writes and publishes a Bulgarian and an English article in the panel and a taxpayer reads the one in their language
under Help; a taxpayer sends a support request, a SUPPORT user answers and closes it in the inbox, the taxpayer sees the answer, and a
second taxpayer sees nothing of it; with the flag off the Help entry is gone and the routes answer 404. It switches the global flag through the
panel's API and writes the original rule back afterwards, so it runs one test after the other; the flag takes up to about a minute to reach
the BFF and admin-service (30 s snapshots). Needs admin-service, the BFF, the admin app on :8088 and the dev staff accounts (as the other `@admin` specs).
Status: **written, not run end to end**; the selectors come from the code of apps/client and apps/admin and have not been confirmed against a live run.

## My obligations (TX20)

`tests/obligations.spec.ts` (both projects): an invented landlord answers the short profile (one question at a time on the phone,
in groups on the desktop), sees the yearly return with its date, reason and documents and starts it; a question left open is one
press away from its answer; the answers are gone after a reload and never in the browser's storage. Accessibility, side scroll and
language checks on both pages. The page's clock is set to 11 January 2027. Needs `portal.obligations` on in tax-engine (the dev
stack turns it on, `scripts/lib/dev-stack-env.mjs`), else the spec skips itself.
Status: **written, not run end to end**.

## Quarterly advance tax (TX23)

`tests/advance-tax.spec.ts` (both projects): an invented landlord opens the calculator from Home on the quarter whose date comes next, finds
the kind of income by a plain word, gives the contributions, sees what is owed with its date, the steps and the sums of the year, and copies
the amount for form 4001; the fourth quarter asks for nothing; the amounts are gone after a reload and never in the browser's storage.
Accessibility, side scroll and language checks on the form, the income and the result. The page's clock is set to 10 July 2026. Needs
`portal.advance_tax` on in tax-engine (the dev stack turns it on, `scripts/lib/dev-stack-env.mjs`), else the spec skips itself.
Status: passes on the local stack, desktop and phone (2026-12-27).

## Document types (TX21)

`tests/document-types.spec.ts` (both projects; the firm's part on the desktop only): a person adds a document under a type found in the picker; a certificate read as
another type stays on the tile it was added to until "Keep it here"; a firm sets one type for two files, then marks one as a sick note and
opens what was read in it after the question. Accessibility and side scroll on each screen. Needs `documents.type_registry` on in
document-service (the dev stack turns it on), else the tests skip themselves; the second one also needs the scan worker.
Status: passes on the local stack (2026-12-27).

## Phone and texts (AF21)

`tests/phone-texts.spec.ts` (both projects, local stack only; skips in the cluster): on "Phone and texts" (`/account/phone`, reached with
`open-phone` on the account screen) a new account adds a number, a wrong code is refused and the texted code confirms it, Viber is
switched on (kept after a reload), texts are stopped and allowed again, each change checked on the BFF too. A second test posts a signed
STOP as the vendor's relay would (`POST /v1/webhooks/text-events` on notification-service, and a forged one gets 401) and the screen
then shows texts as stopped. Numbers come from the drama range `+44 7700 900xxx` only.

No SMS vendor is chosen, and the service's own `dev` sink is never exposed over HTTP, so the spec plays the vendor: `tests/text-sink.ts`
listens on `127.0.0.1:18099` (`E2E_TEXT_SINK_PORT`) for notification-service's `http` text provider (`{channel, to, text}`, answers
`{id}`) and reads the code from the text. The first worker binds the port, the other reads it with `GET /texts`. The client flag is
pinned on in the browser (`test.use({ flags })`); the services read their flags from the environment (`scripts/dev-stack.mjs`), so
start the stack with:

```bash
# PowerShell: $env:NAME='value' for each line
IDENTITY_FLAGS_ENABLED=identity.phone_number          # else the spec skips: the BFF relays identity's 404
NOTIFICATION_FLAGS_ENABLED=notifications.sms          # else no code is texted (skipped sms_off)
NOTIFICATION_SMS_PROVIDER=http
NOTIFICATION_SMS_URL=http://127.0.0.1:18099/texts
NOTIFICATION_ADDRESS_HASH_KEY=<any local value>        # else "Stop texts" answers 503
pnpm dev:stack -- --e2e
pnpm --filter @taxfiller/e2e exec playwright test tests/phone-texts.spec.ts
```

Flags already listed in `*_FLAGS_ENABLED` stay (comma-separated). identity limits codes to one a minute and five a day per account and per
number; each test makes a new account and draws a number from 1 000. Status: **green, run 2026-12-23 against a dev stack started with `--e2e`**: both tests pass on both projects
(4 of 4, 23 s), the signed STOP test included. `dev-stack --e2e` gives notification-service the
development-only `NOTIFICATION_TEXT_EVENTS_SECRET` `e2e-text-events-secret` and the spec uses the same value on the local target; without
the secret the STOP test skips. `NOTIFICATION_TEXT_EVENTS_SECRET` in the shell wins for the stack, and
`E2E_TEXT_EVENTS_SECRET` for the spec (set both when you change it); a cluster run has no default and skips.

## Individual client journey (AF63)

`tests/individual-journey.api.spec.ts` (tag `@individual`, desktop project, no browser; helpers in `tests/individual/world.ts`,
flag lists in `tests/individual/flags.ts`) walks the API half of a person's journey with a firm: the firm switches on and fills its
public page (`PUT /api/firm/v1/settings/public-page`), a new person signs up from the page and verifies her address from the mail in
Mailpit, appears in the firm as a prospect with a lead of source `self_signup`, the firm drafts and sends the individual proposal,
she signs it, starts and answers her questionnaire (`/api/portal/v1/return/*`) and reads `GET /api/portal/v1/journey`. A flag that is
off answers 404 and the spec skips itself, naming the flag.

`tests/individual-journey.spec.ts` is the browser half, at desktop (1280 x 800) and phone (375 x 812) size: she signs up on the
public page, signs the proposal, answers the questionnaire, uploads a file for every line of her document list, has one file
sent back by the firm and uploads it again, the firm prepares, she approves in person, the firm files, she sees the receipt
number and pays (a note of the day) or is told of her refund. Three runs: `pay` (no child, axe in both themes on every
screen), `refund` (one child, more tax withheld than due; amounts checked against the pack, `tests/individual/amounts.ts`) and
`keyboard` (the `pay` flow with Tab, Enter and the number keys only; desktop only). What goes through the API and why is in
`tests/individual/firmSide.ts`. The figures per tax year are those of the rule pack (10 percent of the income less
`relief.children.one`, less what the employer withheld; 2026: 1 400,00 EUR to pay, 906,77 EUR back).

**Status (2026-12-22): green.** Against the running dev stack (`dev:stack -- --e2e`, pack year 2026, EUR), after the last edit of the client: desktop 3 passed (pay, refund, keyboard; 20.6 min), phone 2 passed and 1 skipped (the keyboard walk, by design; 13.2 min), the API spec passed earlier the same day. The first live run had failed only on product findings, now fixed in apps/client with tests (`test/af63Accessibility.test.tsx`, `test/clientQuestionnaire.test.tsx`): the journey stepper and the questionnaire's section list now have `listitem` rows (axe `aria-required-children`); the question page scrolls inside its frame (`Screen scroll`), so its last answer tiles are no longer under the phone's bottom tab bar (axe `target-size`, 375 px); `AckCheckbox` ticks on Space (ARIA check box pattern). Nothing is `fixme` and nothing is added to `tests/a11y-baseline.json`. Not yet proved live: `firm.notifications` and `notifications.account_events` are now in `E2E_FLAGS.notification` of `scripts/lib/dev-stack-env.mjs`, which takes effect at the next start of the stack; the running stack still refuses every notice (`flag_off`), so her notices page was the empty one and the test keeps its `defect` annotation until a run on a restarted stack shows a notice. Notes that are not failures: the return's document lines come about two minutes after her last answer (work-service's sync
debounce, 60 s, and its sweep), so the spec waits up to 4 minutes; the employer certificate of the year still running is
"not available yet" until 31 January of the next year, so the spec puts the line back on the list first (`rd-reopen-*`, her
own move); the app opens the pack registry's default year (2026), which is also the year the firm side uses; the page's
service must have the key `personal_return` or work-service makes no job. On a stack started before that change notification-service refuses every
notice (`flag_off`), so her notices page is the empty one (scanned, and the test is annotated `defect`). A run takes 7 to 8 minutes per test (the firm's
partner signs in with a one-time code that ticks every 30 seconds).

Flags. The services read them from their own variable; `pnpm dev:stack -- --e2e` sets all of these (`JOURNEY` in
`scripts/lib/dev-stack-env.mjs`, tests in `scripts/dev-stack-env.test.mjs`), and flags already in the shell stay:

| Service      | Variable                     | Journey flags                                                                             |
| ------------ | ---------------------------- | ----------------------------------------------------------------------------------------- |
| identity     | `IDENTITY_FLAGS_ENABLED`     | `portal.self_signup`, `portal.questionnaire`                                              |
| practice     | `PRACTICE_FLAGS_ENABLED`     | `portal.public_page`, `portal.self_signup`, `portal.journey`                              |
| work         | `WORK_FLAGS_ENABLED`         | `portal.return_documents`, `portal.journey`                                               |
| conversation | `CONVERSATION_FLAGS_ENABLED` | `portal.return_documents`                                                                 |
| filing       | `FILING_FLAGS_ENABLED`       | `portal.questionnaire`, `portal.return_summary`, `privacy.taxpayer_keys` (sealed answers) |
| tax-engine   | `ENGINE_FLAGS_ENABLED`       | `portal.return_summary`                                                                   |
| notification | `NOTIFICATION_FLAGS_ENABLED` | `portal.notices_page`, `firm.notifications`, `notifications.account_events`               |
| billing      | `BILLING_FLAGS_ENABLED`      | `billing.invoice_notice`                                                                  |

Machine clients, set by `dev:stack` with or without `--e2e` (fixed development values, never printed, the shell wins):
`PRACTICE_SERVICE_CLIENT_SECRET` (identity and practice-service, client `taxfiller-practice-service`, `PRACTICE_TOKEN_URI`),
`WORK_SERVICE_CLIENT_SECRET` (identity and work-service, `WORK_TOKEN_URL`, `FILING_URL`) and `FILING_IDENTITY_URL` (filing-service).
identity registers the two clients only when their secrets are set.

The client flags (`client: true` in `flags/registry.yaml`: `portal.public_page`, `portal.questionnaire`, `portal.return_documents`,
`portal.journey`, `portal.return_summary`, `portal.notices_page`) are read by the BFF from admin-service's snapshot, not from the
environment. A browser spec pins them with `test.use({ flags: { ...PINNED_FLAGS, ...JOURNEY_CLIENT_FLAGS } })` (anonymous page:
`pinFlags(page, JOURNEY_CLIENT_FLAGS)`); `--e2e` also has admin-service switch every client flag on for everyone at start, where it
has no override yet (except `cookies.consent_banner` and `account.consent_gate`; admin-service SKILL.md, "Development flags"). The BFF itself needs
nothing: it passes the services' 404 on.

```bash
pnpm infra:up
pnpm dev:stack -- --e2e
pnpm --filter @taxfiller/e2e exec playwright test tests/individual-journey.api.spec.ts --project=desktop
```

The sign-up from a page is limited to 5 in 10 minutes per address, so a second run inside that window gets 429.

## Visual regression baselines (Q05)

`tests/visual/*.spec.ts`, tag `@visual`: `toHaveScreenshot` on the key screens at phone (375 x 812, `mobile`) and desktop
(1280 x 800, `desktop`) size. `taxpayer.spec.ts`: the identity sign-in page, Home, one questionnaire step, documents, review
(a civil-contract freelancer, 1 083,00 EUR to pay) and account. `firm.spec.ts`: Today, Inbox and a client page of an accountant,
and the calendar week (the calendar test skips itself while the stack's `firm.calendar` flag is off, so that baseline
is not made yet). Synthetic data only, made through the APIs.

```bash
pnpm --filter @taxfiller/e2e visual           # compare with the baselines (stack running, as for pnpm e2e)
pnpm --filter @taxfiller/e2e visual:update    # write new baselines
pnpm --filter @taxfiller/e2e visual -- --project=mobile    # extra arguments go to Playwright
```

The default run leaves them out: `playwright.config.ts` has `grepInvert: /@visual/`, and `visual` sets `E2E_VISUAL=1`
(`scripts/run-visual.mjs`), which turns that into `grep: /@visual/`. Smoke and `@pr` runs are unaffected.

How they are kept stable (`tests/visual/support.ts`): the browser clock is fixed to Monday 2026-03-09 09:00 Sofia (`page.clock.setFixedTime`;
the calendar meeting is made on that day, so the week does not move); `animations: 'disabled'`, the caret hidden, `document.fonts.ready`
and two animation frames awaited before each shot (the Inter and serif fonts are bundled with the app); text that differs per run
(the made-up address, times, dates, ids, the firm's name, avatars) is covered with `mask` (magenta boxes in the baselines);
the tolerance is `maxDiffPixelRatio: 0.01` and is never raised. The checks are soft, so one changed screen does not hide the next.
If a screen flakes, mask the volatile region or wait for a stable state; do not raise the tolerance.

Baselines live in the default folder, `tests/visual/<spec>-snapshots/<name>-<project>-<platform>.png`, and are committed. **They are
platform-specific**: the files here are `-win32` (Windows, Chromium); font rasterisation differs on Linux and macOS, so CI on Linux needs
its own `-linux` set, generated once with `visual:update` inside CI's container (the same image every run) and committed from there.
Never compare a baseline made on another platform.

When a screen changes on purpose: run `visual`, open the diff in `playwright-report` (expected, actual, diff), check that only the intended
change shows, run `visual:update` (add `-- <spec file>` for one spec), look at the changed PNGs in the diff of the commit, and commit them
with the change. When the change is not intended, fix the code, not the baseline. The dev server serves the working copy, so a screen that is being edited
by someone else shows up as a diff here: wait for their change or update after it.

## Zero-downtime rollout test (Y15)

`tests/rollout/zero-downtime.spec.ts` has its own config (`playwright.rollout.config.ts`; the normal suite ignores `tests/rollout`) and
needs the cluster: it answers questions for minutes while `scripts/vm-rollout-test.sh` restarts the Deployments. Start both with
`pnpm rollout:test [namespace]`; `E2E_ROLLOUT_URL` and `E2E_MAILPIT_NS` aim it at another environment. See
[docs/testing/zero-downtime.md](../../docs/testing/zero-downtime.md). Output goes to `rollout-results/` (git-ignored).

## Chaos checks (Q09)

`tests/chaos/chaos.spec.ts` (own config `playwright.chaos.config.ts`; the normal suite ignores `tests/chaos`) breaks one thing at a
time in the local-vm cluster (`https://taxfiller.localhost`, namespace `taxfiller`; anything else is refused by `assertLocalVm`)
and checks what a person sees. Synthetic person and the repository's made-up sample only.

```bash
pnpm --filter @taxfiller/e2e chaos                        # restore, run the checks, restore again (also on Ctrl+C)
pnpm --filter @taxfiller/e2e chaos -- -g "slow database"  # one check
pnpm --filter @taxfiller/e2e chaos:restore                # only undo every fault
pnpm vm vm-chaos-restore.sh                               # the same, without Node
```

| Check                                 | Fault (script)                                                                                                      | Expected                                                                                                                                                                                                                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 a service down                      | `document-service` scaled to 0 (`vm-chaos-service.sh down <deployment>`)                                            | `GET /api/v1/cases/{id}/documents` answers 200 with `partial: true` and the half that is up; the documents page shows the "part of the list did not load" note (`documents-partial`), no error page; the note is gone after the service is back                               |
| 1b a non-core service down (optional) | `insights-service` scaled to 0; set `E2E_CHAOS_FIRM_TOKEN` to a firm member's bearer token                          | `GET /api/firm/v1/today` answers 200 with sections named in `partial` (the `fanOut` shape of apps/bff/SKILL.md); recovered afterwards                                                                                                                                         |
| 2 a slow database                     | `tc netem` delay in the network namespace of `postgres-0` (`vm-chaos-db.sh slow`, `stall` drops everything instead) | the BFF answers within `E2E_CHAOS_BUDGET_MS` (9 s; its own deadline is 4 s per call with retries) with data, 504 `upstream_timeout` or 502 `upstream_error`; the documents page shows the error with "Try again" (`load-error`, `retry`) and loads after the delay is removed |
| 3 a queue backlog                     | scan workers (`document-worker`, `document-worker-bg`) scaled to 0                                                  | an uploaded sample stays "reading" (not "could not read"), is listed by the BFF with status uploaded, queued or reading, survives a reload, and becomes "check values" once the workers are back                                                                              |

How it works: `tests/chaos/vm.ts` runs `scripts/vm-chaos-service.sh`, `vm-chaos-db.sh` and `vm-chaos-restore.sh` on the Linux host
through `scripts/lib/linux-host.mjs`, and `withFault` undoes every fault in `finally`. The replica counts and the delay marker are kept
in `chaos-results/state/` (git-ignored), so `vm-chaos-restore.sh` also repairs a run that was killed. A Deployment that had no ready
replica before the fault (for example a worker whose image was never built) is scaled back but not waited for. The latency fault
needs `tc`, `nsenter`, passwordless sudo and the `sch_netem` kernel module in the VM (`pnpm vm vm-chaos-db.sh check`; exit 3 and
the check skips when the host cannot). Options: `E2E_CHAOS_DB_DELAY_MS` (3000), `E2E_CHAOS_BUDGET_MS`, `E2E_CHAOS_WORKERS`,
`CHAOS_NAMESPACE` (only `taxfiller`, `taxfiller-dev`). Notes of the last run: `chaos-results/notes.json`, `chaos-results/report.json`.

Status (2026-12-18): the fault scripts were run by hand against the local VM (slow database on and off, `notification-service` and both
scan workers down and back, restore-all) and work, but **the three journeys have not run end to end yet**: the BFF deployed in the
cluster answers 404 for `GET /api/v1/cases` (an image older than the repository), so the suite skips with that reason and breaks
nothing. Roll out a current `bff` image (`scripts/docker-build-all.sh --push bff`, then `pnpm vm vm-k8s-apps.sh`) and run it; the
selectors (`documents-partial`, `load-error`, `retry`, the tile state words) come from apps/client and have not been confirmed
against a live run. If `pnpm chaos` ends at once with exit code -1073741819 when its output is piped (Windows), run it without the pipe.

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
`PINNED_FLAGS` also pins `consent.health_data` off, whatever the stack has switched on: its consent screen comes before the
disability question and has no question heading. `health-consent.spec.ts` and the disabled child of `children.spec.ts` turn it on.
`pick` and `proceed` pass the section-break screen between blocks ("Готово с „…“", J12) on their own;
after a reload call `passSectionBreak`, because which breaks were seen is kept in memory only.

## Admin panel journeys (X20, Z06)

`tests/admin/`, tag `@admin`, **desktop project only** (Z06): `playwright.config.ts` gives the `mobile` project
`testIgnore: '**/admin/**'` and `grepInvert: /@admin/`, so nothing is skipped inside a test and the phone run never opens the panel.
The panel is on its own origin (`ADMIN_URL` in `tests/env.ts`: `http://localhost:8088`, `https://admin.taxfiller.localhost` in the
cluster, `E2E_ADMIN_URL` to change it). Staff sign in in the browser with password and second factor (`tests/admin/staff.ts`).

| Spec                    | Journey                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `admin-flags.spec.ts`   | ADMIN signs in, opens Feature flags, switches `documents.qr_handoff` (client flag, default off) on for everyone with Save and the confirm dialog; a taxpayer in another context gets `true` from `GET /api/v1/flags` (polled, the BFF refreshes every 30 s) and the documents page offers "Continue on your phone". The earlier rule is written back in `finally` and in `afterAll`. |
| `admin-roles.spec.ts`   | SUPPORT: no Flags (or Email, Audit, System) link, `/flags` shows "Not available", the flags API answers 401 or 403. ANALYST: no Users link, `/users` shows "Not available", the users and flags API are refused; Reports and Usage show metrics and totals only, no e-mail address.                                                                                                  |
| `admin-screens.spec.ts` | The X18 screens for ADMIN: Email templates (list, preview with subject, sandboxed frame and plain text), Audit (table with rows), System (environment, versions table, flags summary).                                                                                                                                                                                               |

Staff accounts: nothing is made by the suite. identity-service's `dev` profile seeds `admin@`, `support@` and `analyst@example.test`
with random passwords into the git-ignored `dev-admins.env` (`DevSeedRunner`), so `pnpm dev:stack` already has all three (no change in
`scripts/dev-stack.mjs` was needed). The first browser sign-in of an account enrols its second factor and keeps the secret in the temp
folder (`taxfiller-e2e-<role>-totp.txt`, the admin file is the one `tests/firm/identity.ts` uses); `E2E_ADMIN_TOTP_SECRET`,
`E2E_SUPPORT_TOTP_SECRET` and `E2E_ANALYST_TOTP_SECRET` override it. An account enrolled by hand has a secret the suite cannot know.
Each file signs in once per role (`beforeAll`) because a time step of a code is usable once; it can wait up to 31 s for the next step.

**Status: written without a running stack, not run yet.** It type-checks and lints; selectors and the 401/403 status codes come from
`apps/admin` and `apps/bff` and are unconfirmed against a live run.

```bash
# stack: pnpm dev:stack -- --e2e  (registers both admin callbacks with identity: the BFF's on :8080, which the firm
#   specs sign staff in through, and the panel's on :8088; a single ADMIN_REDIRECT_URI would refuse one of them)
# a clean checkout also needs the git-ignored dev-admins.env of the database's staff accounts at its root
# notification-service with NOTIFICATION_FLAGS_ENABLED=admin.email_templates (else the Email templates screen says 404)
pnpm --filter @taxfiller/admin dev                         # the panel on :8088, /api proxied to the BFF on :8080
pnpm --filter @taxfiller/client web                        # the taxpayer app on :8082
pnpm --filter @taxfiller/e2e exec playwright test --project=desktop tests/admin
pnpm --filter @taxfiller/e2e exec playwright test --project=desktop --grep @admin
```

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
- **Axe on every screen with a known-violations baseline (TP09).** `tests/base.ts` is the `test` all specs import
  (`fixtures.ts` builds on it): an automatic fixture watches every page of the test, also those of
  `browser.newContext()`, and after each navigation to a new screen (project plus path, ids folded to `:id`) runs axe
  with the `a11y.ts` tags; when the test ends it fails with the findings that are not in `tests/a11y-baseline.json`
  (rule id, selector and screen, never page text). `checkA11y(page, name)` (= `expectAccessible`) checks a state that
  navigation does not reach (open dialog, one question). The baseline only shrinks: the suite never writes to it,
  `pnpm --filter @taxfiller/e2e a11y:baseline prune` drops fixed entries and lowers `ceiling` (a unit test fails when
  entries exceed it), and `seed` is accepted once. **Until the first live run is seeded (`"seeded": false`) findings
  only warn.** Opt out per test with `test.use({ a11yAuto: false })`, per run with `A11Y_AUTO=0`. Not covered: the
  `chaos`, `rollout`, `limits`, `visual` and `tls` specs (own configs or API only) and `milestone-2.spec.ts` (collects
  findings itself). Logic tests (no browser): `pnpm --filter @taxfiller/e2e test:unit`.
- `firm/accessibility-baseline.spec.ts` (AF47, both projects, tag `@a11y`: `playwright test --grep @a11y`): axe on every main firm screen (Today, Inbox, Clients, Calendar, More, Pipelines, Documents, Billing, Time, Reports, Team) and portal tab, with one visible h1, `<html lang>`, one main landmark, the skip link as first Tab stop landing on the main content, and (desktop) the palette trapping Tab and closing on Esc and the record sheet closing on Esc with focus back on the row. Run 2026-12-22/23 against the running dev stack (each project makes its own firm, about 4 minutes of set-up): desktop 6 of 6 pass; phone 3 pass, 2 skip by design (palette, sheet) and 1 fails: the axe screen walk **fails on the phone project** with two real findings (below), so the spec is not green. Phone findings: the billing row label mismatch is fixed (2026-12-23: `PageList` rows in `AreaTabs.tsx` have no `accessibilityLabel` of their own; the phone walk no longer reports it). The `target-size` finding on `more-intake` at `/firm/more` remains: the button is not small (335 x 56 px, 12 px gaps) but straddles the bottom edge of the scroll area at scroll top, where the bottom tab bar leaves about 8 px of it visible; the item at that edge is flagged whichever it is. The desktop walk passes (2026-12-23). The record-sheet test opens the sheet from a pipeline card with the frame flag pinned (it was written for a client row, which does not open it).
- `firm/v2-workspace.spec.ts` and `firm/v2-client-portal.spec.ts` (AF53, both projects, tag `@v2`: `playwright test --grep @v2`; shared firm in `firm/v2-world.ts`): the firm workspace v2 with `firm.workspace_frame` pinned on in the browser. Desktop: the record side sheet (opens from a pipeline card or its `?record=` address, focus moves to Close, tabs, Esc and Close shut it and focus returns to the opener), the palette (Ctrl K, Tab trap, arrow keys, a client found by name, a page entry), the shortcuts (`?`, G then a letter, N, C, nothing while typing or behind a dialog) and the settings and billing tabs by address (reload, Back, unknown tab). Phone: the record is its own screen, the palette opens from its button, the area is a list of pages with a way back. Both: the client rail (side column or card, quick actions, company switcher with its five companies) and the portal Home with one "Do this first" task and one primary button, each with axe on the open state. The Workflows page has no route in the client yet (apps/client/SKILL.md, gap W), so its test skips itself with that reason until `/firm/workflows` exists. **Written without a running stack and not run yet**; it type-checks, lints and lists.
- `privacy-no-tracking.spec.ts` (V10, both projects, default run): with the flag `cookies.consent_banner` at its default (pinned off), walks every public page, the identity sign-in page, the taxpayer pages reached by navigation (home, first question, documents, review, details, history, account and its sub-pages, data access, delegations) and the firm partner's screens, and asserts on each: no `cookie-consent` banner, every request goes to a first-party origin (`APP_URL`, `API_URL`, the identity URL; `data:`, `blob:`, `about:` allowed; offenders are listed as origin and path only). At the end of each walk: every cookie is an `essential` entry of `docs/legal/cookies.yaml` (read at run time) for a first-party host, localStorage holds only `tf.theme.mode` and `tf.portal.entity`, sessionStorage nothing, and `tf_cookie_consent` is absent. The checks are pure functions in `privacy-checks.ts` with logic tests in `privacy-checks.test.ts` (`pnpm --filter @taxfiller/e2e test:unit`). **Written without a running stack and not run yet**; it type-checks and lints. Not covered: pages needing a one-time link or a special state (listed with reasons at the top of the spec), the accountant's own mode, the admin panel (`tests/admin`, own origin). Follow-ups for the legal draft: `cookies.yaml` has no storage section, so the allowed keys live in the spec; the cookie notice's "other browser storage" part mentions offline answers in local storage (the code keeps them in memory on the web) and does not list `tf.theme.mode`, `tf.portal.entity` or `tf_cookie_consent`.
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
  or save the stack output to a file and set `LOG_AUDIT_FILE` (lines prefixed with `[service]` and a space). Without logs the journey still runs and writes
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

## Milestone checks (G16, L15)

Two specs that check a milestone against the running stack.

- `tests/milestone-1.spec.ts` (G16): a fresh person signs up and signs in on the web app, then every cookie of the browser
  context is checked: it is an essential cookie of `docs/legal/cookies.yaml`, HttpOnly (the allow list of readable cookies
  is empty), SameSite Lax or Strict, never visible in `document.cookie`, and Secure exactly when the target is https
  (`E2E_TARGET=cluster`; then the session cookie is `__Host-tf_session`, host-only, path `/`; on <http://localhost> it is
  `tf_session`, not Secure). The roles: `GET /api/v1/me` answers exactly `TAX_USER` (tier personal, via cookie) and Home shows
  that one role and none of ACCOUNTANT, ADMIN, SUPPORT. The same file serves V11 (cookie flags on staging) with
  `E2E_TARGET=cluster`. The Expo app on a phone is not driven here (no Android SDK, no iOS on Windows).
- `tests/milestone-3.spec.ts` (L15): one synthetic document of each type the scanner reads (`sb_45_1`, `sb_45_5`,
  `smetka_izplateni_sumi` from `services/document-service/tests/fixtures`; `invoice`, `bank_statement`, `payroll`,
  `nra_income_statement` written by the seeded generator `python -m docscan_bg.samples` through `uv run`, as no sample of them
  is committed) goes through the BFF (register, PUT to the object store, complete), document-service, the scan worker, the
  `extracted` event and filing-service. The classification and every expected field of the sample are compared with the
  proposal; a differing value fails the test with the field name only. `sb_45_1` also goes through the tile and the check
  screen of the app and is confirmed (desktop project). A worker that stays silent for 2 minutes skips the test with the
  status seen (as journey 5).

```bash
pnpm --filter @taxfiller/e2e exec playwright test tests/milestone-1.spec.ts tests/milestone-3.spec.ts
```

Status 2026-12-20 (local stack from a clean checkout, `dev-stack.mjs --e2e`): 19 passed, 1 skipped (the check-screen test in the
mobile project, by design) in both projects. Cookies after sign-in: `tf_session` (BFF) and `identity_session` (identity-service),
both HttpOnly, SameSite Lax, not Secure on http. Fields matched: sb_45_1 11 of 11, sb_45_5 13 of 13, smetka_izplateni_sumi 15
of 15, invoice 10 of 10, bank_statement 8 of 8, payroll 8 of 8, nra_income_statement 28 of 28; the check screen shows 10 of 10
input fields of `sb_45_1` (the yes/no field `main_employer` is not an input and is compared in the BFF test). Not run: the
cluster target (V11) and the Expo app.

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

## Confidential files, health-data consent, accountant on a phone (V30, V34, MB20)

Written without a free stack, **not run yet**; the test ids come from the code and the unit tests of apps/client.

- `tests/firm/confidential-files.spec.ts` (desktop project): the V26 controls of `/firm/documents`: confirmation panels for
  marking and for attaching evidence (and "Cancel"), the Share chip that stays but is off with its reason, unmarking without a
  question, the AML file picker (and its empty state), and the 409 lines. The file, client and AML file are made through the
  APIs (`tests/firm/files-world.ts`). The 409 lines need a page that is out of date: the spec changes the file behind the open
  page and, for the two refusals that name a reason, lets the request leave with the current version (a route override).
- `tests/health-consent.spec.ts`: the consent step in the interview (both projects), the give and withdraw controls on the
  account page (both projects) and the accountant who acts for a client (desktop). The client flag `consent.health_data` is
  pinned in the browser; filing-service enforces the consent because `dev-stack --e2e` sets
  `FILING_FLAGS_ENABLED=consent.health_data` (V38), so the delegate test runs by default (no opt-in variable). `children.spec.ts` gives the
  consent on the step before it saves a disabled child (shared helpers `toHealthConsentStep`, `giveHealthConsentOnStep` in
  `helpers.ts`). It needs the dev admin of `dev-admins.env` (as `accountant-network.spec.ts`).
  Status: **run 2026-12-22 against the running dev stack, green**: 5 passed (interview, account page on both projects, delegate on
  desktop), 1 skipped by design (delegate on the mobile project); the delegate test takes about 4 minutes.
- `tests/paid-plans.spec.ts` (V36, both projects): the checkout `/account/plans` and the "Paid plans" section of the account page
  with billing-service's fictional `testplan` (1.23 EUR, 30 days): an order with both early-start boxes left unpaid, the
  withdrawal (refund 0.00, nothing was paid), and the refused paths (one box alone, "Keep the contract"). `dev-stack --e2e` sets
  `BILLING_FLAGS_ENABLED=billing.withdrawal` and `TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_{PRICE,CURRENCY,TERMDAYS,TERMSVERSION}`;
  the BFF reads the flag from admin-service, so the spec turns it on through the admin API (dev admin) and waits for the BFF snapshot
  (up to two minutes). Shared helpers: `tests/plans.ts`. Needs billing, admin, identity, the BFF and the web app. **Written
  without a running stack and not run yet.**
- `tests/plan-checkout-sandbox.spec.ts` (V31, both projects: phone 375 x 812 and desktop): paying for `testplan` on the sandbox
  provider's test page that billing serves on :8096 (`dev-stack --e2e` sets `BILLING_PLAN_PAYMENT_PROVIDER=sandbox`,
  `BILLING_SANDBOX_PAGES=true`, `BILLING_SANDBOX_CHECKOUT_URL`, `BILLING_PLAN_RETURN_URL`): buy, "Pay", pay on the sandbox page,
  back on the account page paid, withdraw and see the price paid back; and leaving the page unpaid, then paying from the row.
  No card fields anywhere. **Written without a running stack and not run yet.**
- `tests/accountant-mobile-walkthrough.spec.ts` (mobile project): the invitation screen, the client list and the workspaces
  of an accountant at 375 x 812 with the checks of `mobile-audit.ts` (`MB_SHOTS` photographs them). Shared set-up of the two
  accountant specs: `tests/accountant-world.ts`.

## Configuration

`E2E_TARGET=local` (default) or `cluster` derives every URL, the session cookie name and Mailpit
(`tests/env.ts`). Cluster mode starts a `kubectl port-forward` to Mailpit in `global-setup.ts` and runs
with one worker because Kong limits `/login`. Details and caveats: [repository README](../../README.md),
section End-to-end tests. The HTML report goes to `playwright-report/` (git-ignored).

## The VAT month of a company (TX17)

`tests/firm/vat-month.spec.ts` (desktop and phone projects) makes a firm, a client and a company through the services' APIs, switches the
second person's approval off for the firm, and signs the partner in. On the client's Accounting tab the partner fills in the accounting
profile and opens November 2026; in the month they add a sale (typed in the table on the desktop, in the form on the phone), mark it
ready, read the return and the explanation of a cell, send the month to review, close it and download a file; the firm's list `/firm/vat`
then shows the company. The service is read after each step and axe runs on each screen. The client flag `firm.accounting` is pinned in
the browser; accounting-service reads its own from `ACCOUNTING_FLAGS_ENABLED` (set by `pnpm dev:stack -- --e2e`), and the spec skips itself
when it is off.

## The payroll month of a company (TX18)

`tests/firm/payroll-month.spec.ts` (desktop and phone projects) makes the same kind of firm, client and company with the second person's
approval off, and signs the partner in. On the client's Accounting tab the partner says that the company is an employer, adds a person
with a contract in three steps and opens November 2026; in the month they enter a bonus (in the table on the desktop, in the form on the
phone), compute it, read a payslip, the declarations as data and the payments, give the month for review and close it; the firm's list
`/firm/payroll` then shows the company. The service is read after each step, axe runs on each screen, and the page must not scroll
sideways. Pinned flags: `firm.accounting` and `firm.payroll`; the spec skips itself when accounting-service answers 404. The contract
uses codes of the 2026 rule pack (kind of insured, row of the minimum income table, activity).

Status: passes on the local stack, desktop and phone (2026-12-27).

## The company tax year (TX13, TX19)

`tests/firm/corporate-year.spec.ts` (desktop and phone projects) makes a firm, a client, a company and its accounting profile through the
services' APIs, switches the second person's approval off and signs the partner in. The partner opens the tax year 2026 on the client's
Accounting tab, takes income and expenses over from the company's books (types them when `firm.bookkeeping` is off), picks an adjustment, computes the tax and reads the working paper, sends the year to review,
closes it, opens the paper of that close, and checks the tax on a dividend. The service is read after each step and axe runs on each
screen. Needs `firm.accounting` and `firm.corporate_tax` (both set by `pnpm dev:stack -- --e2e`), else it skips itself.

Status: passes on the local stack, desktop and phone (2026-12-27).

## The books of a company (TX29)

`tests/firm/bookkeeping-month.spec.ts` (desktop and phone projects) makes a firm, a client and a company with an accounting profile
through the services' APIs, switches the second person's approval off, and signs the partner in. From the client's Accounting tab the
partner opens the books and creates the chart; types an entry (in the table on the desktop, on cards on the phone), which cannot be
posted until it balances; posts it and takes it back with a reason; reads the trial balance; opens November 2026, sends it to review and
closes it; the firm's list `/firm/books` then shows it as closed. The service is read after each step and axe runs on each screen. The
client flags `firm.accounting` and `firm.bookkeeping` are pinned in the browser; accounting-service reads its own from
`ACCOUNTING_FLAGS_ENABLED` (set by `pnpm dev:stack -- --e2e`), and the spec skips itself when it is off.

Status: passes on the local stack, desktop and phone (2026-12-27).

## Bookkeeping bridges of a client file (AF41)

`tests/firm/bookkeeping-bridges.spec.ts` (desktop and phone projects; helpers of `tests/firm/world.ts` and `files-world.ts`) makes a firm,
a client group and one company through the services' APIs (invented names, register number `100000041`) and signs the partner in. Three
serial tests share that world:

1. **Size class**: on the company's record (`/firm/record/entities/<id>`) the partner sets the size class and the balance-sheet date,
   reviews the change and saves; the service (BFF `GET /api/firm/v1/entities/<id>`) is read back. The client file's Documents tab
   (`?company=<id>`) then shows the bridges card with the stored class and its date, and the SAF-T form is switched to that class.
2. **SAF-T readiness**: the check is run from that form; the test reads the request the screen sent (it carries the stored class and the
   company), sees the answer, and asks the service the same question. Skips itself, naming `firm.bookkeeping_bridges`, when the service
   answers 404.
3. **Journal import** (our own CSV layout `taxfiller.journal.v1`, built in the test from invented figures): a file with an impossible date
   and a same-account line lists its issues (row, column, code) and stores nothing; the account mapping is typed and saved; a good file
   makes a preview that names the unmapped account and keeps Confirm off; the account is added to the table, saved, and the old preview
   discarded after a question; a new preview is confirmed after a question; a confirmed import has no Confirm or Discard, the service
   answers 409 `import_confirmed` to a delete and 409 `already_confirmed` to a second confirm, and the same file is refused again. Skips
   itself, naming `firm.journal_import`, when the service answers 404. The service is read after each step.

axe runs on the card in each state (`checkA11y`) besides the automatic scan; nothing is added to `tests/a11y-baseline.json`.

Flags. The client flags `firm.bookkeeping_bridges` and `firm.journal_import` are pinned in the browser (`pinFlags`). document-service reads
both itself (and `firm.files`) from `DOCUMENT_FLAGS_ENABLED`; `pnpm dev:stack -- --e2e` now sets them (`E2E_FLAGS.document` in
`scripts/lib/dev-stack-env.mjs`, test in `scripts/dev-stack-env.test.mjs`). Document-service is Python and does not hot-reload, so a stack
started before that change needs a restart. Run:

```bash
pnpm --filter @taxfiller/e2e exec playwright test tests/firm/bookkeeping-bridges.spec.ts --reporter=list
```

**Status (2026-12-24, against the dev stack started 2026-12-23 17:24 with `--e2e`, before `E2E_FLAGS.document` gained the two flags):**
test 1 (size class) **passed on both projects** (about 3.9 min each, most of it making the firm: the partner's one-time code ticks every
30 seconds); it proved the two record fields save and read back from the service, and that the bridges card names the stored class with
its date and starts the SAF-T form from it. Tests 2 and 3 **skipped themselves on both projects** because document-service of that stack
answers 404 (it has only `firm.files` and `accountant.taxpayer_access`), so the SAF-T check and the whole journal import (issue lines,
mapping, preview, confirmation, no change afterwards) are **written but not yet seen in a browser**; their selectors come from the code of
apps/client and the vitest tests. The first run on a stack restarted with the new flags will show whether they hold.

## Ready-made services and registrations (TX16, TX19)

`tests/firm/ready-made-services.spec.ts` (desktop and phone projects): adding a ready-made service; starting one-off work and sending its document
list once; making the deadlines of 2026 and adding a conditional one; a registration from the documents to the entry. The client flags are
pinned in the browser; the services need `firm.service_catalogue`, `firm.recurring_work`, `firm.deadline_generation` and `firm.registrations`
(`pnpm dev:stack -- --e2e` sets them; a test skips itself and names the flag when the service answers 404). On the phone each screen is
also checked for sideways scroll, cut-off text and small tap targets (`mobile-audit.ts`). Passes on the local stack, desktop and phone (2026-12-27).

```bash
pnpm --filter @taxfiller/e2e exec playwright test tests/firm/ready-made-services.spec.ts --reporter=list
```

## Cookie flags (V11)

`tests/cookie-flags.spec.ts` (both projects; the admin test runs in the desktop project) walks the flows that set cookies (the landing page and
its language switch, the identity sign-in page, sign-up and sign-in, the language switch signed in, sign-out, and the admin sign-in start
`/api/admin/auth/login` plus a staff sign-in when the admin panel answers) and checks every cookie the browser context holds and every
`Set-Cookie` header of every response, deletions included. Rules (`tests/cookie-flags.ts`, unit-tested in `tests/cookie-flags.test.ts` with
`pnpm --filter @taxfiller/e2e test:unit`): the name is declared in `docs/legal/cookies.yaml` (the list the cookie notice and
`privacy-no-tracking.spec.ts` use), HttpOnly (`HTTP_ONLY_EXEMPT` is empty), SameSite present and Lax or Strict; on https also Secure, the
`__Host-` name instead of the plain one where the registry declares one, and for a `__Host-` cookie Secure, Path=/ and no Domain.

On the plain http local stack the Secure and `__Host-` rules cannot hold, so the spec does not check them there and says so in the
`not-exercised` annotation of each test (shown in the HTML report). A run against https is the full check:

```bash
# staging (or any https environment): the base address, the BFF and the admin host are derived from one origin
E2E_TARGET=cluster E2E_ROLLOUT_URL=https://staging.taxfiller.localhost pnpm --filter @taxfiller/e2e exec playwright test tests/cookie-flags.spec.ts
# the admin host, when it is not admin.<origin>:  E2E_ADMIN_URL=https://admin.staging.taxfiller.localhost
```

`E2E_TARGET=cluster` selects https (`tests/env.ts`); `E2E_ROLLOUT_URL` replaces the default `https://taxfiller.localhost`. The browser skips
certificate verification in cluster mode (Chromium ignores `NODE_EXTRA_CA_CERTS`); the chain itself is proved against `deploy/k8s/local-ca.crt`
(`LOCAL_CA_FILE`) by `tests/tls.spec.ts`, and that file is the only CA this suite trusts. Cluster mode also forwards Mailpit from the
cluster (global setup; `E2E_MAILPIT_NS` names its namespace for another environment). The cluster limits sign-in to 5 a minute, so the run uses
one worker. Not walked: the approval-link cookie `tf_apl` (needs a mailed link and code).
Status: green on the local http stack 2026-12-24; the https rules are unit-tested only until a staging run.
