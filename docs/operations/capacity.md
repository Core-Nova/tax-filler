# Capacity and load test of the prod environment (OP11)

What the k6 scenarios in [perf/prod-vm.js](../../perf/prod-vm.js) cover, how to run them, what the smoke run showed and
what the owner fills in after a full run. The older scripts under [perf/](../../perf/README.md) (Q08, TP04h, TP08)
model the end-of-March peak against a local dev stack; this one targets `prod.taxfiller.localhost` in the VM.

## Scenarios

One file, three scenarios, chosen with `LOAD_SCENARIOS` or `--scenarios` (default `anon`). Each scenario has its own
thresholds in [perf/budgets.json](../../perf/budgets.json) (journeys `prod-vm-anon`, `prod-vm-user`, `prod-vm-firm`):
a miss makes k6 exit non-zero. A 429 anywhere fails the run (`rate_limited`), and 99% of checks must pass.

| Scenario | Covers                                                                                                                       | Needs                                                                          | Writes                            | Budgets (p95)                                       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------- | --------------------------------------------------- |
| `anon`   | `GET /api/v1/health`, `GET /api/v1/flags`, `GET /api/v1/auth/login` (302 to identity, not followed)                          | nothing                                                                        | none                              | health 400 ms, flags 400 ms, login redirect 1500 ms |
| `user`   | A registered synthetic user: sign-in through identity (code flow, PKCE), home, one case, three interview reads and answers   | `LOAD_MAILPIT_URL` (the verification mail of the accounts `setup()` registers) | a synthetic account and case each | sign-in 1500, home, case, interview, answer 400 ms  |
| `firm`   | A firm member: sign-in with second factor, Today, client list, first client's file (reads only; no time entries or invoices) | `LOAD_FIRM_EMAILS`, `LOAD_FIRM_PASSWORD`, `LOAD_FIRM_TOTP_SECRETS`             | none                              | sign-in 2000, Today 800, clients 400, file 800 ms   |

The `user` scenario registers accounts the way `peak.js` and `packages/e2e` do (public register route, address on
`example.test`, throw-away e2e password, verification token read from Mailpit), so the target must be able to reach a
Mailpit. Synthetic data only: no personal or tax data is sent. The firm accounts are made once by the owner in a firm used
for load (`packages/e2e/tests/firm/world.ts`, `makeFirm`); a firm needs staff approval, so the script cannot create one.
The target host must be local (`*.localhost`, `*.test`) or named in `LOAD_ALLOW_HOST`.

The three anonymous routes are the only BFF reads that answer without a session on prod today; other public-looking routes
(`/api/v1/jurisdictions`, `/api/v1/legal`, `/api/v1/help/articles`) answered 404 on 2026-12-19, so they are not driven.

## Profiles

`LOAD_PROFILE` (set by the runner from its first argument), `ramping-vus` executor. The numbers are VUs for `anon`;
`user` runs 30% of them and `firm` 20%, never fewer than 1. A VU signs in once and keeps its session.

| Profile | Stages (anon VUs)                                                | Purpose                                                        | Who runs it |
| ------- | ---------------------------------------------------------------- | -------------------------------------------------------------- | ----------- |
| smoke   | 1 VU, 30 s                                                       | The script and the route work; measures nothing about capacity | anyone      |
| load    | 2 min to 20, 5 min at 20, 1 min down                             | A busy period, thresholds must hold                            | owner       |
| stress  | 2 min to 20, 3 min to 50, 3 min to 100, 3 min to 200, 2 min down | Find the first group that breaks, then the first resource      | owner       |

Load and stress send real traffic to the prod environment of the VM and, with `user`, create accounts: run them in a quiet
hour, with the owner watching (below). They are not part of `pnpm test` or CI. `pnpm perf:inspect` checks the syntax of the
script without sending anything.

## How to run

```bash
pnpm load:k6 smoke                                  # anon only, 30 s
pnpm load:k6 smoke --scenarios anon,user,firm       # needs the variables in the table above
pnpm load:k6 load --scenarios anon,user,firm        # owner
pnpm load:k6 stress --scenarios anon,user           # owner
```

Options: `--scenarios a,b`, `--base-url URL` (default `https://prod.taxfiller.localhost`, or `LOAD_BASE_URL`),
`--insecure`. The runner ([scripts/load-k6.mjs](../../scripts/load-k6.mjs)) calls k6 and writes the k6 summary to
`build/load/<profile>-<timestamp>.json` (git-ignored). The exit status is k6's: non-zero when a threshold is crossed.

TLS: the ingress certificate comes from the local CA in `deploy/k8s/local-ca.crt` (git-ignored; `LOAD_CA_CERT` names
another copy). On Linux and macOS the runner hands it to k6 through `SSL_CERT_FILE`. **k6 on Windows ignores
`SSL_CERT_FILE` and reads the Windows certificate store**, so there the CA has to be trusted by the machine (owner's
decision; it changes a security setting) or the run needs `--insecure`, which passes `--insecure-skip-tls-verify` to k6.
Use `--insecure` only as a fallback and only against this local, owner-controlled host.

## Smoke results

2026-12-19, Windows host (k6 v2.4.0) to `https://prod.taxfiller.localhost` (prod, 2 replicas), `pnpm load:k6 smoke --insecure`
(the Windows store does not trust the local CA), scenario `anon`, 1 VU, 30 s. `user` and `firm` were not run (no Mailpit
or firm accounts for prod).

| Group      | Requests | p95 (ms) | p99 (ms) | Failed |
| ---------- | -------- | -------- | -------- | ------ |
| health     | 24       | 202      | 794      | 0      |
| flags      | 24       | 387      | 587      | 0      |
| login-form | 24       | 73       | -        | 0      |

72 requests, 0 failed, 0 rate-limited, 100% of 72 checks ok, all thresholds passed. The first smoke attempts crossed
the first guesses of 200 ms (health) and 300 ms (flags): single requests took 1 to 2.5 s (probably the first TLS
handshake and a cold path through the ingress), so the budgets were set to the testing skill's 400 ms p95 and 3000 ms p99.
With 24 samples a p99 is the slowest request: treat these as a check that the route works, not as capacity. Previous
(rejected) smoke attempts with a wrong trust setting are not results.

## Resources and what to watch

- VM: Ubuntu 24.04 under WSL 2, 12 logical processors, 15 GB memory ([deploy/README.md](../../deploy/README.md)), disk on drive C:.
  k3s, Argo CD, Gitea, the data services and every environment share it, so a load run on prod competes with whatever else
  is unparked: run `pnpm k8s:mem` first and park dev and staging (`pnpm k8s:park dev`, `pnpm k8s:park staging`).
- prod: 2 replicas per service, HPA 2 to 3 at 70% CPU, priority class `taxfiller-prod` 1000 (evicted last). k6 runs on the
  Windows host, outside the VM, so its own CPU is not taken from the cluster.
- PostgreSQL: the manifests set `max_connections=300` (`deploy/k8s/base/data/postgres.yaml`, CloudNativePG cluster the same
  value); confirm the live value with `SHOW max_connections` before the run. Each copy of a service opens at most 5
  connections and keeps 1 when idle, so an idle prod uses about 30. At the worst (3 copies of everything, a rollout of
  everything at that moment, 10 reserved) the pools ask for exactly 300; `scripts/db-connections.test.mjs` fails when a new
  service or a larger pool breaks that. Watch `SELECT count(*) FROM pg_stat_activity` and `hikaricp_connections_pending`, and stop
  when the count passes 80% of the limit.
- NATS: slow consumers and pending messages (`/healthz`, `/connz?subs=1` on the monitoring port), mainly during `user` runs
  that start scans and notifications.
- Pods: `kubectl top pods -n taxfiller-prod` (CPU against requests, memory against limits), restarts and OOM kills
  (`kubectl get pods -n taxfiller-prod -w`), and whether the HPA scaled to 3. Argo CD may show the prod app out of sync if a
  replica count is changed by hand: do not.
- The BFF rate limits (30 registrations per 5 minutes per address, sign-in limits) produce 429 long before the services do;
  the run fails on the first one, which tells you the limit, not the capacity. Keep `LOAD_POOL` under the registration limit.
- Stop the run at once on: any 5xx rate over 1%, a pod restarting, PostgreSQL connections over 80%, VM memory over 90%.

## Full run template (owner)

Fill one block per run. Record the commit of the repository and of the deployed images next to the date.

| Field                                          | Value |
| ---------------------------------------------- | ----- |
| Date, commit, images deployed                  |       |
| Profile, scenarios, LOAD_POOL                  |       |
| Other environments parked?                     |       |
| VM memory before / peak                        |       |
| PostgreSQL `max_connections`, peak connections |       |
| HPA replicas (start / peak)                    |       |

| Scenario / group       | VUs at plateau | Requests / s | p95 (ms) | p99 (ms) | Failed % | 429s | Budget met? |
| ---------------------- | -------------- | ------------ | -------- | -------- | -------- | ---- | ----------- |
| anon: health           |                |              |          |          |          |      |             |
| anon: flags            |                |              |          |          |          |      |             |
| anon: login-form       |                |              |          |          |          |      |             |
| user: signin           |                |              |          |          |          |      |             |
| user: home             |                |              |          |          |          |      |             |
| user: case-create      |                |              |          |          |          |      |             |
| user: interview        |                |              |          |          |          |      |             |
| user: answer           |                |              |          |          |          |      |             |
| firm: firm-signin      |                |              |          |          |          |      |             |
| firm: firm-today       |                |              |          |          |          |      |             |
| firm: firm-clients     |                |              |          |          |          |      |             |
| firm: firm-client-file |                |              |          |          |          |      |             |

| Resource at the peak                                                               | Value | Limit | Note |
| ---------------------------------------------------------------------------------- | ----- | ----- | ---- |
| Pod CPU, busiest service                                                           |       |       |      |
| Pod memory, busiest service                                                        |       |       |      |
| PostgreSQL connections                                                             |       |       |      |
| NATS pending / slow consumers                                                      |       |       |      |
| First group over its budget (stress)                                               |       |       |      |
| Capacity note (VUs or requests per second the 2 replicas carry inside the budgets) |       |       |      |
