# Chaos drills: method, alerts and results (OP12)

Three drills each kill one thing in one environment and time the way back: a service pod, the PostgreSQL primary, NATS. The
runbook (section 10, [runbook.md](runbook.md)) has the options, exit codes and targets; this page has the method, what alerting
exists, the results and the findings. **Drills run in dev only, never in prod or staging** (owner decision 2026-12-20; the tools
refuse both, with no override). The first live run and its findings: [chaos-drills-2026-12.md](chaos-drills-2026-12.md).

```sh
pnpm vm chaos-drill.sh dev up        # dev from this checkout, one replica of the drill set (see the results page)
pnpm vm chaos-drill.sh dev pod|db|nats [--deployment NAME] [--dry-run]
pnpm vm chaos-drill.sh dev down      # scale dev to zero, volumes kept
```

`scripts/chaos-drill.sh` wraps the runner below with an ingress probe on `/api/v1/health` and `/api/v1/flags`, restart counts,
a readiness sampler, the database contents check (db), a sign-up while NATS is down and the identity outbox check (nats).

## Method

```powershell
pnpm chaos:drill --env dev --drill all --dry-run     # read-only: baseline and the plan of each drill
pnpm chaos:drill --env dev --drill pod               # or db, nats, all (sequential)
pnpm chaos:report                                    # result files as rows for the table below
```

`scripts/chaos-drill.mjs` (arguments: `--env dev|local-vm`, `--drill pod|db|nats|all`, `--deployment`, `--timeout`,
`--dry-run`; `prod` and `staging` are refused) does, per run:

1. **Baseline**: every Deployment and StatefulSet of the environment and its `-data` namespace must have all wanted replicas Ready,
   and the BFF health endpoint (`/api/v1/health`) must answer through the ingress. An unhealthy baseline stops the run (exit 4):
   a drill on a sick environment measures nothing. An environment whose namespace does not exist also exits 4.
2. **The drill**, `scripts/vm-chaos-drill.sh` on the Linux host: deletes one pod (a replica of the Deployment, `bff` by default;
   the CloudNativePG primary if a `Cluster` exists, else `postgres-0`; `nats-0`), polls until the replacement is Ready (database:
   answers `pg_isready`; NATS: JetStream answers and every stream and consumer is back), and prints the time to recover. For the pod
   drill a probe asks the ingress every 0.5 s meanwhile and counts failed requests (with 2 or more replicas none may fail).
3. **After**: the baseline checks again, so a service that did not reconnect (not Ready, or BFF health failing) shows as a failure.

Read-only except for the one deleted pod. No PVC, volume or data is touched; prod and staging are refused. Results are
written to `packages/e2e/chaos-results/drills/` (git-ignored, no personal data).

## Where the evidence lands

Every live drill writes two files with the same UTC time stamp in `packages/e2e/chaos-results/drills/` (git-ignored), in the
checkout the drill was started from (a run in a worktree writes into that worktree; copy the folder before removing it):

| File                                       | Written by                                                                         | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<stamp>-<drill>-<namespace>.txt`          | `vm-chaos-drill.sh`                                                                | the result, `key=value` (recovery, target, alert, verdict, `evidence=` the file below); `pnpm chaos:report` reads these                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `<stamp>-<drill>-<namespace>.evidence.log` | `vm-chaos-drill.sh`, `chaos-drill.sh` and `chaos-drill.mjs`, each its own sections | runner: its `/api/v1/me` probe samples, counts by status code and the failure window after the fault, the deleted pod, the database mode and primary, JetStream streams and consumers with their backlog before and after, the alert states. Wrapper: its probe samples on `/api/v1/health` and `/api/v1/flags` with counts by path and status and the failure window, readiness samples every 2 s, container restarts before and after, `flyway_schema_history` rows per database before and after (db), the identity outbox before, after the sign-up and after recovery, stream message counts and the Mailpit message count (nats), the HTTP status of the sign-up, `/actuator/health` per service, counts of known log lines per Deployment (`Failed to validate connection`, `Connection refused`, `outbox event not published`, `verification email not published`, `AuthenticationException`, `AuthorizationError`), pod and host memory before and after. `chaos-drill.mjs`: the baseline and after health |
| `<stamp>-up-<namespace>.evidence.log`      | `chaos-drill.sh dev up`                                                            | how long `up` took and the memory afterwards                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

The evidence holds counts, names, times and status codes only: no log text, no tokens or passwords, no e-mail address. The NATS
drill signs up **one fixed drill account per environment** (`chaos-drill-<env>@example.test`; identity has no account deletion a
script can use without a signed-in session, so the account is reused rather than a new one made each run, and no database row is
edited). Its random password goes to `curl` on stdin; neither the address nor the password is printed or written. Only the first
NATS drill in an environment creates the account and its `user.registered` outbox row; a later one re-registers it, which writes
no outbox row and only asks for a new verification link, and the evidence says which of the two happened. A dry run writes no
file. `pnpm chaos:test` (also part of `pnpm test`; the CI `scripts` job runs every `scripts/*.test.mjs`) checks all of this
against fakes of `kubectl` and `curl`.

## Next live run (checklist)

What to rerun so the items marked **not verified** in [chaos-drills-2026-12.md](chaos-drills-2026-12.md) get evidence. Run from
the main checkout, outside business hours, with the owner's word.

1. `pnpm vm vm-k8s-env-secrets.sh dev`, then `pnpm vm chaos-drill.sh dev up`: the `up` evidence records the time it took and the
   memory (the "5-minute `up`" and the memory figures).
2. `pnpm vm chaos-drill.sh dev pod --deployment bff`, twice: the wrapper's probe counts, the 502 and the timeout, the failure
   window, readiness samples and restarts; compare the runner's failed count with the wrapper's (2 against 3 last time).
3. `pnpm vm chaos-drill.sh dev pod --deployment filing-service`: the readiness samples of `filing-service`, no restarts.
4. `pnpm vm chaos-drill.sh dev db`: `flyway_schema_history` rows before and after, `/actuator/health` after, the count of
   `Failed to validate connection` (the Hikari reconnects).
5. `pnpm vm chaos-drill.sh dev nats`, at least twice (it ran once): the sign-up's HTTP status, the outbox counts, the `IDENTITY`
   stream count, the Mailpit count (finding 4) and the counts of `verification email not published` and `Connection refused`.
   The first run creates the drill account; the second shows the repeat sign-up path. Since OP18 (needs an identity image
   built from that change) the sign-up answers 202 with NATS down, its `notify.email.requested` row waits in the identity
   outbox and is sent once NATS is back (one message in Mailpit); `verification email not published` should no longer appear.
6. `pnpm chaos:report` for the table rows; name the new result and evidence files on a new results page; then
   `pnpm vm chaos-drill.sh dev down`.
7. Not covered by these files: **alerts**, which need Prometheus and Alertmanager installed first (Y09 to Y13, OP04) and then a
   fault held past the `for:` window (OP20). Kong's refusal of the look-ahead route (finding 1) is fixed (OP16): `kong.yml`
   has no look-around, `scripts/kong-config-parse.test.mjs` (in `pnpm gateway:check`) loads it and every overlay copy in a
   real `kong:3.8.0` with `kong config parse`, and `chaos-drill.sh dev up` applies the dev overlay's Kong configuration
   unchanged (it no longer writes a rewritten `kong.yml`).
8. Alerts to expect once monitoring is installed (OP19, held past the window): **db** `TaxfillerStatefulSetDown` (postgres, 2 min),
   `TaxfillerDeepHealthFailing` (2 min of 503 from `/api/v1/health/deep`, needs Uptime Kuma) and `TaxfillerOutboxRelayFailing`
   (`kind=pass`); **nats** `TaxfillerStatefulSetDown` (nats, 2 min), `TaxfillerNatsClientDisconnected` (1 min),
   `TaxfillerOutboxRelayFailing` (`kind=publish`), then `TaxfillerOutboxStuck` once a row is 5 min old; **pod** none with 2
   replicas. A drill shorter than the window shows them `pending` at most.

## What alerting exists (and which alert a drill would trigger)

| Piece                                                                                                | State on 2026-12-19                     | Would see a drill?                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Prometheus rules (`TaxfillerServiceDown`, `TaxfillerStatefulSetDown`, `TaxfillerPodRestartingOften`) | written, **not installed** (Y09 to Y13) | Would only go `pending`: the rules need 5 min (restarts: 3 in 30 min); a pod drill with 2 replicas shows nothing, which is correct. The runner records "monitoring not installed, alert check skipped" |
| Alertmanager                                                                                         | **not built**: no delivery to a person  | No                                                                                                                                                                                                     |
| Uptime Kuma (OP02)                                                                                   | written, **not installed**              | When installed, its HTTP monitors of the ingress hosts (retry window of a minute or more) would turn red only if the BFF is unreachable longer than that; the pod drill with 1 replica may do          |
| GlitchTip (OP01)                                                                                     | written, **not installed**              | Errors only: the BFF would report failed upstream calls during a database or NATS outage; no alert on an absent service                                                                                |

So today **no alert fires for any drill; none can**. That is itself the finding: an outage of the database or NATS up to 5 minutes
reaches no person.

## Results

| Date (UTC) | Drill                               | Environment                     | Recovery      | Alert         | Result                                                                                                                                                                                                                                                                                       |
| ---------- | ----------------------------------- | ------------------------------- | ------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-19 | all                                 | dev                             | not run       | n/a           | Namespace `taxfiller-dev` does not exist in the cluster (dev is not deployed; only `taxfiller`, `taxfiller-prod` and a parked `taxfiller-staging` exist). The VM had about 4.6 GB available with the prod rollout test running; deploying dev (about 4 GB, as `taxfiller`) was not attempted |
| 2026-12-19 | all                                 | local-vm (`taxfiller`), dry run | n/a           | n/a           | Baseline: 24 workloads, BFF health ok, `document-worker-bg` at 0/1 (not running). Plans resolved: pod `bff` (1 replica, requests will fail while it restarts), plain PostgreSQL `postgres-0` (no CloudNativePG), NATS with 13 streams and 73 consumers, backlog 0. Nothing was changed       |
| 2026-12-20 | pod (bff, filing-service), db, nats | dev (trimmed)                   | 7.5 to 17.5 s | none possible | All passed; no container restarted. Details, the alert analysis and eight findings: [chaos-drills-2026-12.md](chaos-drills-2026-12.md)                                                                                                                                                       |

The first two rows are history: the live run is the third.

## Findings

Static, from reading the manifests and clients (to be confirmed by the first live run):

1. Every Deployment in `deploy/k8s/base/apps` has a readiness probe; no gap to fix.
2. All three NATS clients reconnect without a limit: the Kotlin library (`libs/messaging`, `maxReconnects(-1)`, consumers rebind),
   the BFF (`apps/bff/src/clients/natsBus.ts`) and document-service (`clients/bus.py`). No code change was needed; the "after"
   health check of the runner is what verifies it live.
3. Larger gaps, not fixed here: no alert reaches a person (Alertmanager, Y09 to Y13); plain PostgreSQL has one instance, so a
   database drill is an outage of the length of a pod restart (CloudNativePG, `vm-k8s-cnpg.sh`, is written but not installed);
   NATS is a single pod; `taxfiller` runs one replica of everything, so its pod drill cannot pass the zero-failures rule.

Assumption A-OP12 (2026-12-19, superseded on 2026-12-20): dev was not deployed and the drills were verified by dry run only. On
2026-12-20 dev was brought up from the checkout with `chaos-drill.sh dev up` and the drills ran live there.
