# perf

k6 load test modelled on the end-of-March peak (item Q08). It drives the BFF the way the client does:
real sign-in through identity's form (code flow with PKCE), then home, questionnaire steps, a document
upload of a small synthetic file and the review. Synthetic data only: the test accounts are made by
`setup()` on the reserved `example.test` domain, the upload is a 1x1 PNG, answers are generic.

## Run

The local stack must already be running (`pnpm infra:up`, `pnpm dev:stack`): BFF :8080, identity :8081,
tax-engine, filing, document-service and its worker, S3 :8333 and Mailpit :8025. k6 is installed on the Windows host.

```bash
pnpm load          # smoke profile: about 2 minutes, at most 2.4 journeys per second
pnpm load:peak     # scaled peak profile: 16 minutes (see Model)
```

Settings (environment, passed as `k6 run -e NAME=value`): `LOAD_PROFILE` (`smoke` or `peak`), `LOAD_BASE_URL` (default
`http://localhost:8080`; point it at the gateway or the cluster ingress to go through that), `LOAD_MAILPIT_URL` (default
`http://localhost:8025`), `LOAD_POOL` (accounts made in setup, default 12; the BFF allows 30 registrations per 5
minutes per address, so keep it under that), `LOAD_PASSWORD` (default: the throw-away password of
[packages/e2e](../packages/e2e/README.md), only used for the accounts this run creates). Nothing secret is stored here.
The summary of the last run is written to `perf/results/last-summary.json` (git-ignored). Locally the BFF is
the entry point (:8080); there is no separate gateway process in the dev stack.

## Hot paths (TP04h)

Two more scripts for paths `peak.js` does not drive (it signs in with the cookie session through the BFF; sign-in, answers and
upload are already in its journeys). They send real requests, so run them by hand against a stack you own (never production),
with synthetic accounts only. Same budgets as above (p95 under 400 ms, under 1% failed), as k6 thresholds: a miss exits non-zero.
They are not part of `pnpm test` or CI; `pnpm perf:inspect` checks the syntax of every script here (peak.js included) and sends nothing.

| Script             | Path (contract)                                                     | Environment                                                           |
| ------------------ | ------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `token-refresh.js` | `POST /oauth2/token`, refresh grant (identity.yaml), bearer clients | `LOAD_BASE_URL` (the gateway), `LOAD_CLIENT_ID`, `LOAD_REFRESH_TOKEN` |
| `firm-search.js`   | `GET /api/firm/v1/search` (bff-firm.yaml), accountant bearer token  | `LOAD_BASE_URL`, `LOAD_ACCESS_TOKEN`, `LOAD_QUERIES` (optional)       |

A script stops before its first request when a required variable is missing; tokens come from the environment only. The
offline route check that does run by default is `scripts/kong-routes-smoke.test.mjs` (`pnpm gateway:check`).

## Time budgets (TP08)

One file states every budget: [budgets.json](budgets.json). Each request group (the `ep` tag) has a p95, optionally a p99
(milliseconds) and the highest share of failed requests; each journey lists the groups it touches. `lib/budgets.js` turns that
into k6 thresholds (`thresholdsFor(budgets, journey)`), and every script reads it with `open('./budgets.json')`, so a budget is
changed in one place and a miss exits k6 non-zero. `scripts/perf-budgets.test.mjs` (run by `pnpm perf:inspect`) checks the table and
that every tag a script sends has a budget.

| Journey         | Script             | Groups (p95 / p99 ms)                                                                                                                                                                                   |
| --------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `peak`          | `peak.js`          | as in "Thresholds" below (p95 only)                                                                                                                                                                     |
| `firm-day`      | `firm-day.js`      | firm-signin 2000/4000, firm-today 800/2000, firm-clients 400/1000, firm-client-file 800/2000, firm-inbox, firm-thread, firm-time-log 400/1000, firm-invoice-draft 400/1000, firm-invoice-issue 600/1500 |
| `portal`        | `portal.js`        | portal-signin 1500/3000, portal-home, portal-requests, portal-upload-create and -put 400/1000, portal-upload-complete 600/1500, portal-approve                                                          |
| `firm-search`   | `firm-search.js`   | firm-search 400/1000                                                                                                                                                                                    |
| `token-refresh` | `token-refresh.js` | token-refresh 400/800                                                                                                                                                                                   |

All journeys: errors under 1% per group, 99% of checks ok, no 429 (`rate_limited`). Today and the client file fan out to several
services with a 2 s deadline per call, so they get 800 ms at p95; the rest keep the testing skill's 400 ms.

## Firm and portal journeys (TP08)

```bash
pnpm load:firm     # an accountant's day: sign in, Today, clients, client file, inbox, thread, log time, draft and issue an invoice
pnpm load:portal   # a firm's client: sign in, home, requests, upload a requested document, approve
```

They are not in `pnpm test` or CI and send real requests: run them by hand against a stack you own. Guards: the target
(`LOAD_BASE_URL`) must be localhost, `*.localhost` or `*.test`, or be named in `LOAD_ALLOW_HOST` (comma list); every account must be
on a reserved test domain (`example.test`, `example.com`, ...). A firm needs staff approval and a portal contact an invitation, so
`setup()` cannot create them as it does for taxpayers: make a synthetic firm once (see `packages/e2e/tests/firm/world.ts`:
`makeFirm`) with a few clients, open threads and a document request with an unreceived line, then pass:

| Variable                                     | Meaning                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| `LOAD_FIRM_EMAILS`, `LOAD_FIRM_PASSWORD`     | Accountant addresses (comma list; a virtual user takes one) and their password |
| `LOAD_FIRM_TOTP_SECRETS`                     | Base32 second-factor secrets, in the order of the addresses (members have one) |
| `LOAD_PORTAL_EMAILS`, `LOAD_PORTAL_PASSWORD` | The same for portal contacts (no second factor)                                |
| `LOAD_FIRM_WRITES`                           | `0` leaves out the writes (time entry, invoice, upload, approval); default on  |

Both use the session cookie through the BFF (as the web client does), the same profiles as `peak.js` (`smoke`, `peak`) and, per
profile, `other: { 'firm-day', portal }` in `lib/config.js` (peak: 0.05 and 0.1 journeys a second). The firm journey writes: each run
adds time entries and issues invoices in the test firm (the firm's invoice numbers go up), so use a firm made for load. A step with
nothing to act on (no client, no thread, no open request line, no approval to give) is skipped, not failed.

Not measured yet: these two journeys have not been run, only inspected; the budgets are the stated targets, not results.

## Journey coverage (TP08b)

`pnpm perf:journeys` (`list`, the default) prints the table below from the real scripts and `budgets.json`; it exits non-zero on a step
with no budget. `pnpm perf:journeys smoke [--insecure]` runs one virtual user for 30 s of the anonymous probe (health, flags, the
sign-in redirect) of `prod-vm.js` against `LOAD_BASE_URL` (default `https://taxfiller.localhost`, the local k3s). It needs no account.
`--insecure` skips TLS verification, because k6 on Windows does not read the local CA from `SSL_CERT_FILE`. The offline check is
`scripts/perf-journeys.test.mjs` (run by `pnpm perf:inspect`): every script applies a budgeted journey, every journey in
`budgets.json` is run by a script, every group belongs to a journey, and every step below has an enforced budget.

| Journey / step                         | Script(s)                     | p95 budget (ms)                                                       | Before TP08b                 |
| -------------------------------------- | ----------------------------- | --------------------------------------------------------------------- | ---------------------------- |
| Taxpayer / register                    | `peak.js` (setup)             | register 1500                                                         | run, not timed (tag `setup`) |
| Taxpayer / sign in                     | `peak.js`, `prod-vm.js`       | signin 1500                                                           | covered                      |
| Taxpayer / interview                   | `peak.js`, `prod-vm.js`       | home, case-create, interview, answer 400                              | covered                      |
| Taxpayer / upload                      | `peak.js`                     | documents, upload-create, -put, -complete 400                         | covered                      |
| Taxpayer / review                      | `peak.js`                     | review 400                                                            | covered                      |
| Taxpayer / finish (to-finish, prepare) | `peak.js` (`finish` scenario) | missing 400, prepare 800 (p99 2000)                                   | missing                      |
| Firm member / sign in, Today           | `firm-day.js`, `prod-vm.js`   | firm-signin 2000, firm-today 800                                      | covered                      |
| Firm member / client file              | `firm-day.js`, `prod-vm.js`   | firm-clients 400, firm-client-file 800                                | covered                      |
| Firm member / records                  | `firm-day.js`, `prod-vm.js`   | firm-records 400 (engagements list)                                   | missing                      |
| Portal contact / sign in to approve    | `portal.js`                   | portal-signin 1500, home, requests, upload steps 400/600, approve 400 | covered                      |

Finish: the `finish` scenario reads the to-finish screen, the review and the case version, then posts `prepare` with no
acknowledged warnings. A synthetic case is seldom complete, so 409 (`case_not_complete`, `warnings_not_acknowledged`,
`case_changed`) and 422 count as answers, and the time is still measured; a successful prepare needs a case the questionnaire
completed, which the load accounts do not have. Rates: 0.2 (smoke) and 0.1 (peak) journeys a second, as the review journey's
half. The records step lists `engagements` (record pattern, bff-firm.yaml); one type stands for the screen.

Not covered and why: taxpayer `submit` and the firm's write paths beyond time entry and invoice (they change shared state of a firm
made for load); the scan queue (see Thresholds).

## Model

Assumptions (not measured; change them in `lib/config.js` and here together):

- A1. The peak is the last three days of March, 10 times an average day (testing skill, "Load profile").
- A2. At full scale the peak hour sees about 3,600 new sign-ins an hour (1 a second), 5 questionnaire sessions a second
  advancing one to six steps each, 2 uploads a second and 2 reviews a second.
- A3. One developer machine carries 1/10 of that, so the `peak` profile is 0.1 sign-ins, 0.5 questionnaire, 0.2 upload
  and 0.2 review journeys a second at the top. The `smoke` profile is a short low-rate check of the script, not of capacity.
- A4. A person thinks 1 to 3 seconds between screens.

Journeys (one scenario each, `ramping-arrival-rate`, so the arrival rate follows the ramp whatever the latency; the ramp is
20% for 2 minutes, 100% for 3, held for 10, then down):

| Journey       | Calls                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------- |
| signin        | login form, form submit (redirects through identity and the BFF callback), `GET /me`, `GET /home` |
| questionnaire | `GET /home`, `POST /cases` once, then up to 6 times `GET interview` and `PUT answers/{key}`       |
| upload        | `GET documents`, `POST documents`, `PUT` of 70 bytes to the object store, `POST .../complete`     |
| review        | `GET review` (the engine computes on every call)                                                  |
| finish        | `GET missing`, `GET review`, `GET interview` (case version), `POST prepare` (409 and 422 allowed) |

A virtual user is one browser: it signs in once and keeps its session cookie (`noCookiesReset`); only the signin journey
signs in again each time.

## Thresholds

Per endpoint group (tag `ep`), from the testing skill (p95 API under 400 ms, scan time excluded) and a zero-error rule:

| Group                                                                                   | p95       | Errors   |
| --------------------------------------------------------------------------------------- | --------- | -------- |
| home, interview, answer, case-create, documents, review, upload-create, -put, -complete | < 400 ms  | < 1%     |
| signin (form, submit with its redirects, `/me`)                                         | < 1500 ms | < 1%     |
| `rate_limited` (any 429 for a signed-in or signing-in user)                             | none      | 0        |
| checks                                                                                  | -         | > 99% ok |

The scan queue (drained within 60 s at peak) is not measured here yet: the script completes uploads but does not poll
document-service for the scan result.

## Limits of the model

- Test accounts are shared: the pool is smaller than the number of concurrent virtual users, so two of them can answer
  on the same case and one gets 409 `case_changed`. That is the optimistic lock working; it is counted in
  `case_conflicts` and is not an error (the answer check accepts 200 and 409). Raise `LOAD_POOL` to see fewer.
- The local stack is one process per service on one machine that also runs k6, so absolute numbers say little about
  production; they catch regressions and show which group grows first.
- The 70-byte image is not a real scan load. Scan time for real documents belongs to document-service's own tests.

## Results

Smoke profile, 2026-12-18, local dev stack (all services one process each, Windows host, k6 v2.4.0), `pnpm load`:
127 journeys, 1,447 requests (8.3 a second), 0 failed requests, 0 rate-limited, 100% of 803 checks ok, 29 case
conflicts (409, expected, see above). All thresholds passed.

| Group           | p95   |
| --------------- | ----- |
| signin          | 54 ms |
| home            | 79 ms |
| review          | 82 ms |
| documents       | 35 ms |
| interview       | 13 ms |
| answer          | 32 ms |
| case-create     | 25 ms |
| upload-create   | 22 ms |
| upload-put      | 8 ms  |
| upload-complete | 35 ms |

Peak profile (A3, 1/10 scale), 2026-12-18, `pnpm load:peak`, script from commit 8290d474, repository HEAD dbc0bc1f, same local dev
stack, 17m14s including setup. At the plateau (3 to 13 minutes) the arrival rate was 0.1 sign-ins, 0.5 questionnaire, 0.2 upload
and 0.2 review journeys a second, 1.0 journeys a second in all (5 requests a second on average over the run). 734 journeys, 2,911
requests (2.8 a second), 0 failed requests, 0 rate-limited, 100% of 1,913 checks ok, no dropped iterations, 4 case conflicts
(409, expected). At most 6 virtual users were busy at once (40 reserved). All thresholds passed.

| Group           | p95   | Slowest request |
| --------------- | ----- | --------------- |
| signin          | 54 ms | 126 ms          |
| home            | 71 ms | 96 ms           |
| review          | 72 ms | 145 ms          |
| documents       | 59 ms | 142 ms          |
| interview       | 17 ms | 62 ms           |
| answer          | 33 ms | 1.56 s (one)    |
| case-create     | 28 ms | 31 ms           |
| upload-create   | 25 ms | 59 ms           |
| upload-put      | 6 ms  | 12 ms           |
| upload-complete | 49 ms | 118 ms          |

Limit found: none at 1/10 scale. No group crossed its threshold; the slowest p95 (review, 72 ms; home, 71 ms) is under a fifth of
the 400 ms budget, and home and review, the slowest groups, were no slower than in the smoke run. The one outlier is a single 1.56 s answer. The real limit, where a group first breaks its
threshold, lies above this rate; to find it, raise the rates in `lib/config.js` (the `peak` profile) in steps and rerun, and
record the rate at which the first group crosses. Absolute numbers are for one machine running the whole stack and k6.

## prod-vm (OP11)

`prod-vm.js` drives `https://prod.taxfiller.localhost` (anonymous probes, a registered user, a firm member's reads) with the
profiles smoke, load and stress: run it with `pnpm load:k6 <profile>`; see [docs/operations/capacity.md](../docs/operations/capacity.md).

### Smoke numbers (TP08b)

`pnpm perf:journeys smoke --insecure`, 2026-12-19, one virtual user for 30 s against `https://taxfiller.localhost` (k3s local-vm),
anonymous probe only, from the Windows host (k6 v2.x): 27 iterations, 81 requests (2.6 a second), 0 failed, 100% of 81 checks ok, no 429. All thresholds passed. The finish, register and records steps need accounts (taxpayer through Mailpit, a firm member) and
were not run. They are inspected (`k6 inspect`) and budgeted only; nothing was measured for them.

| Group      | p95    | p99        | Budget p95 / p99 |
| ---------- | ------ | ---------- | ---------------- |
| health     | 247 ms | 309 ms     | 400 / 3000       |
| flags      | 94 ms  | 244 ms     | 400 / 3000       |
| login-form | 78 ms  | not stated | 1500             |

Taken on a stack another agent was also using, so read it as "the route answers well inside the budget", not as capacity.
