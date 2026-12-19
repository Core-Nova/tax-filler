# Zero-downtime deploy test (Y15)

Question: does a person who is answering questions notice when every Deployment of the environment is replaced? The test
signs in a synthetic user, keeps working in the app, and restarts the Deployments one by one underneath.

## What runs

| Piece                                                                                                 | Where                                                                                                  |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| The walk (Playwright, own config, tag `@rollout`, skipped by the normal suite)                        | `packages/e2e/tests/rollout/zero-downtime.spec.ts`, config `packages/e2e/playwright.rollout.config.ts` |
| The driver (restarts every Deployment of a namespace in turn, waits for each rollout, checks Argo CD) | `scripts/vm-rollout-test.sh` (`pnpm vm vm-rollout-test.sh [namespace]`)                                |
| Both together, with the report                                                                        | `pnpm rollout:test [namespace]` (`packages/e2e/scripts/run-rollout.mjs`)                               |

The walk registers a synthetic account through the BFF (`@example.test`, the verification mail is read from Mailpit),
signs in through the identity form and then, until the driver says it is done (or `E2E_ROLLOUT_MINUTES` at least, at most
`E2E_ROLLOUT_MAX_MINUTES`):

- answers questions in the real UI (first option, a tick, a number; every fourth step goes back one question), so every
  answer is a save through BFF, filing-service and tax-engine;
- in parallel reads `/api/v1/flags`, `/api/v1/me`, `/api/v1/cases`, the interview of the case and the web app `/`
  every 700 ms through the session cookie.

It records every response of 400 or more (a 429 from Kong's own per-person limit is counted as `throttled`, not as an
outage), every request that fails at the network level, every page error and every step of the UI that did not finish
within 20 s, each with a timestamp, writes `packages/e2e/rollout-results/report.json` and fails when anything was
recorded. The driver writes `rollout-results/driver.log` (a line per restart and ready) and `driver-table.txt`; the
timestamps in both are UTC, so an incident can be matched to the Deployment that was rolling.

Run it:

```powershell
pnpm vm vm-k8s-apps.sh                       # once, if the manifests changed (local-vm)
pnpm rollout:test                            # local-vm: namespace taxfiller, https://taxfiller.localhost
$env:E2E_ROLLOUT_URL='https://prod.taxfiller.localhost'; $env:E2E_MAILPIT_NS='taxfiller-prod-data'
pnpm rollout:test taxfiller-prod             # prod (Argo CD managed), when prod is healthy (pnpm k8s:check)
```

Options: `ROLLOUT_ONLY="bff client"` restarts only those; `ROLLOUT_ROUNDS=2` restarts everything twice;
`E2E_ROLLOUT_PROBES_ONLY=1` skips the questionnaire and only probes (use it when the questionnaire of the environment
does not work for a reason unrelated to the deploy; the report says `mode: probes-only`). A Deployment with no ready
replica before the test (parked, crash looping) is skipped and logged. The driver never deletes or scales anything.

## Argo CD and `kubectl rollout restart`

`rollout restart` writes the annotation `kubectl.kubernetes.io/restartedAt` into the pod template. The Applications
(`deploy/argocd/apps/applicationset.yaml`) have `selfHeal: true` and ignore only `/spec/replicas`. Checked on
2026-12-18 on staging (`taxfiller-staging-apps`, auto-sync with selfHeal; `admin-web` restarted, Application watched for
90 s after a hard refresh): it stayed `Synced/Healthy` and the annotation stayed, so Argo CD does **not** revert it. Argo
CD compares only the fields that are in git; a field added by another manager (`kubectl-rollout`) is not drift. The
restart is therefore safe in prod with auto-sync on, and Argo CD's own "restart" action does the same thing (the same
annotation). The driver checks the Application after every restart and flags any other state than `Synced`.
Reproduce: `pnpm vm vm-argo-restart-probe.sh [namespace] [deployment]`.

## What was changed so that a rollout is clean

Found by reading the manifests against the failure modes of a rolling update (the test then confirms them):

| Gap                                                                                                                                 | Fix                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A pod got SIGTERM and stopped answering while Services and the ingress still sent requests to it (endpoint removal is asynchronous) | `lifecycle.preStop.sleep: 5` on every application container (`deploy/k8s/base/apps/*/deployment.yaml`; the built-in sleep action needs no shell in the image)    |
| Spring Boot services stop at once on SIGTERM and cut requests in flight (Spring's default is `immediate`)                           | `SERVER_SHUTDOWN=graceful` and `SPRING_LIFECYCLE_TIMEOUT_PER_SHUTDOWN_PHASE=20s` in every Spring ConfigMap (5 s preStop + 20 s drain fits the 30 s grace period) |

Already right and checked: `strategy: RollingUpdate` with `maxUnavailable: 0, maxSurge: 1`; readiness probes on real
health paths; a startup probe, so the readiness probe does not start early; prod has two replicas per service and a
PodDisruptionBudget (`minAvailable: 1`) for each service except the scan workers (single replica by design, queue-driven);
the BFF closes the HTTP server, NATS and Redis on SIGTERM (`apps/bff/src/server.ts`); uvicorn (document-service) and
nginx (client, admin-web) and Kong (STOPSIGNAL QUIT) drain on their stop signal.

Not fixed, by design: local-vm, dev and staging have one replica per service. With `maxUnavailable: 0` a rolling restart
still never removes the only ready pod before the new one is ready, so the test applies there too, but node drains and
crashes are not covered and a PodDisruptionBudget on one replica would block drains, so there is none. Zero downtime is
claimed only for prod (two replicas, PDB).

## Results

Each run: date, environment, duration, requests, errors. Newest first.

### 2026-12-19, prod (`taxfiller-prod`, 2 replicas, PDBs), anonymous probes

- Command: `pnpm rollout:test taxfiller-prod --anonymous --minutes 3` (new options: `--anonymous --probes-only --only a,b --rounds n --minutes n --url origin`; `packages/e2e/scripts/rollout-args.mjs`, tested by `rollout-args.test.mjs`).
- Signing in was impossible: `identity-service` has been in CrashLoopBackOff for weeks in prod (`IDENTITY_SIGNING_KEK must be set when the issuer is https`, an owner-run secret), so the run is the anonymous mode (`E2E_ROLLOUT_ANONYMOUS=1`: `/api/v1/flags`, `/api/v1/health` and the web app `/` through Kong, no sign-up). No questionnaire was answered.
- Restarted: filing-service 52 s, tax-engine 41 s, admin-web 12 s, bff 33 s, client 16 s, kong 30 s (identity-service skipped: no ready replica). Argo CD stayed `Synced` (Degraded because of identity-service) before, during and 20 s after.
- Duration 215 s, 853 probes (three loops, one every 700 ms each), none throttled. Errors: **0**.
- Caveat: prod was running the manifests from before the `preStop` and graceful-shutdown change (live Deployments have no `preStop`; Argo CD syncs from Gitea, which was not pushed to), so this run measures the old configuration. A short probe of only the web app is a weak load; repeat after the next sync, with identity-service healthy, for the questionnaire walk.

### 2026-12-18, local-vm (`taxfiller`, 1 replica each), probes only

- Environment: local-vm, 17 Deployments restarted (`document-worker-bg` skipped: its image was never built), after the
  `preStop` and graceful-shutdown change was applied (`pnpm vm vm-k8s-apps.sh`).
- Command: `E2E_ROLLOUT_PROBES_ONLY=1 ROLLOUT_ROUNDS=3 pnpm rollout:test`.
- Duration 370 s, 51 rollouts (3 rounds, services first, then admin-web, bff, client, kong), each 1 to 11 s.
- Requests: 1536 probes (flags, me, health, web app) through ingress and Kong, three loops, one every 700 ms each, none throttled.
- Errors: **0** (no status of 400 or more, no network error). Argo CD does not manage this namespace.
- Earlier runs of one round: 334 probes and 504 probes, 0 errors.

Not covered by that run, and why: the questionnaire walk (answers and saves through BFF, filing-service and tax-engine) could
not be run in this environment. Prod was not usable either: `taxfiller-prod-apps` is `Degraded` (`identity-service`, 3 pods in
CrashLoopBackOff for weeks; only 7 of the services are deployed there), so nobody can sign in. In local-vm the BFF image
(built 2026-12-18) calls `/v1/cases`, but `filing-service:dev` was built on 2026-11-25, before the `/v1` prefix (PV14), so
`GET /api/v1/cases` answers 404 for every signed-in user, and `tax-engine` and `filing-service` built from the committed
HEAD do not start against this environment's databases (`engine_svc` password authentication fails; filing migration 24
fails). The spec checks this before it starts (`GET /api/v1/cases` must answer 200) and stops with a message instead of
reporting a pass. Once the images and databases of an environment agree (`pnpm k8s:smoke` passes, the e2e journeys pass), run
`pnpm rollout:test` without `E2E_ROLLOUT_PROBES_ONLY`, then on prod when `pnpm k8s:check` is green:
add the result here.

Open: the questionnaire walk in prod (needs identity-service running there, and the preStop change synced).
