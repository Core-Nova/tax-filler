# Chaos drills: method, alerts and results (OP12)

Three drills each kill one thing in one environment and time the way back: a service pod, the PostgreSQL primary, NATS. The
runbook (section 10, [runbook.md](runbook.md)) has the options, exit codes and targets; this page has the method, what alerting
exists, the results and the findings.

## Method

```powershell
pnpm chaos:drill --env dev --drill all --dry-run     # read-only: baseline and the plan of each drill
pnpm chaos:drill --env dev --drill pod               # or db, nats, all (sequential)
pnpm chaos:report                                    # result files as rows for the table below
```

`scripts/chaos-drill.mjs` (arguments: `--env dev|staging|local-vm|prod`, `--drill pod|db|nats|all`, `--deployment`, `--timeout`,
`--dry-run`, `--yes-prod`) does, per run:

1. **Baseline**: every Deployment and StatefulSet of the environment and its `-data` namespace must have all wanted replicas Ready,
   and the BFF health endpoint (`/api/v1/health`) must answer through the ingress. An unhealthy baseline stops the run (exit 4):
   a drill on a sick environment measures nothing. An environment whose namespace does not exist also exits 4.
2. **The drill**, `scripts/vm-chaos-drill.sh` on the Linux host: deletes one pod (a replica of the Deployment, `bff` by default;
   the CloudNativePG primary if a `Cluster` exists, else `postgres-0`; `nats-0`), polls until the replacement is Ready (database:
   answers `pg_isready`; NATS: JetStream answers and every stream and consumer is back), and prints the time to recover. For the pod
   drill a probe asks the ingress every 0.5 s meanwhile and counts failed requests (with 2 or more replicas none may fail).
3. **After**: the baseline checks again, so a service that did not reconnect (not Ready, or BFF health failing) shows as a failure.

Read-only except for the one deleted pod. No PVC, volume or data is touched; prod is refused without `--yes-prod`. Results are
written to `packages/e2e/chaos-results/drills/` (git-ignored, no personal data).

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

| Date (UTC) | Drill | Environment                     | Recovery | Alert | Result                                                                                                                                                                                                                                                                                       |
| ---------- | ----- | ------------------------------- | -------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-19 | all   | dev                             | not run  | n/a   | Namespace `taxfiller-dev` does not exist in the cluster (dev is not deployed; only `taxfiller`, `taxfiller-prod` and a parked `taxfiller-staging` exist). The VM had about 4.6 GB available with the prod rollout test running; deploying dev (about 4 GB, as `taxfiller`) was not attempted |
| 2026-12-19 | all   | local-vm (`taxfiller`), dry run | n/a      | n/a   | Baseline: 24 workloads, BFF health ok, `document-worker-bg` at 0/1 (not running). Plans resolved: pod `bff` (1 replica, requests will fail while it restarts), plain PostgreSQL `postgres-0` (no CloudNativePG), NATS with 13 streams and 73 consumers, backlog 0. Nothing was changed       |

**No drill has been executed against a live environment.** The first real run is `pnpm chaos:drill --env dev --drill all` once dev
is deployed, or on `taxfiller` when no e2e run depends on it; replace the first row above with the numbers then.

## Findings

Static, from reading the manifests and clients (to be confirmed by the first live run):

1. Every Deployment in `deploy/k8s/base/apps` has a readiness probe; no gap to fix.
2. All three NATS clients reconnect without a limit: the Kotlin library (`libs/messaging`, `maxReconnects(-1)`, consumers rebind),
   the BFF (`apps/bff/src/clients/natsBus.ts`) and document-service (`clients/bus.py`). No code change was needed; the "after"
   health check of the runner is what verifies it live.
3. Larger gaps, not fixed here: no alert reaches a person (Alertmanager, Y09 to Y13); plain PostgreSQL has one instance, so a
   database drill is an outage of the length of a pod restart (CloudNativePG, `vm-k8s-cnpg.sh`, is written but not installed);
   NATS is a single pod; `taxfiller` runs one replica of everything, so its pod drill cannot pass the zero-failures rule.

Assumption A-OP12: dev is not deployed on this machine and is not created by a drill task; the drills were therefore verified by
dry run on the one running local environment and by unit tests of the wrapper, not by a kill.
