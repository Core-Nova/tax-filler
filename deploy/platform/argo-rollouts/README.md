# Argo Rollouts: canary releases with automatic rollback (OP05)

Argo Rollouts 1.11.0 (Helm chart `argo-rollouts` 2.44.1) releases a service in steps and aborts by itself when the analysis
fails. **Written and validated offline; not installed, and switched off for every environment**: the owner installs the controller
and, separately, lists a service in the `canary` set of an environment. The operation guide is
[runbook section 11](../../../docs/operations/runbook.md#11-canary-releases-op05).

| File                                         | What                                                                                                           |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `values.yaml`                                | values for the chart (pinned by SHA-256 in the scripts): one controller replica, 64 Mi requested, no dashboard |
| `namespace.yaml`, `kustomization.yaml`       | namespace `argo-rollouts`, Pod Security `restricted`                                                           |
| `scripts/vm-k8s-rollouts.sh`                 | install (owner): chart, CRDs, optional `kubectl argo rollouts` plugin (pinned binary, SHA-256)                 |
| `scripts/vm-rollouts-check.sh`               | offline checks (below)                                                                                         |
| `scripts/lib/k8s-canary.mjs`                 | what the overlay generator emits for a canaried service                                                        |
| `deploy/k8s/overlays/<env>/apps/canary.yaml` | GENERATED, exists only while an environment lists a service in `canary` (none does today)                      |

## What a canaried service gets

`scripts/k8s-gen-overlays.mjs` has two settings per environment, both off in `ENVS.prod`:

```js
canary: [],               // ['bff'] turns the canary on for the BFF; only services with a profile in k8s-canary.mjs are accepted
canaryPrometheus: false,  // true adds the Prometheus analysis (needs Y12 and a /metrics endpoint of the service)
```

With `canary: ['bff']` the overlay gets `apps/canary.yaml`:

- **Rollout `bff`**: `workloadRef` to the Deployment `bff`, which stays the only source of the pod template (image, probes, `preStop`,
  security context, priority class). `scaleDown: onsuccess`: the Deployment goes to 0 replicas when the Rollout is healthy.
  Going back is removing the name from the list (runbook 11.6 for the order). `maxUnavailable: 0`, `maxSurge: 1` as the Deployment.
- **Steps**: 25 % → pause 2 min → analysis (about 2 min) → 50 % → pause 2 min → analysis → 100 %.
- **Traffic routing: replica-based, no Ingress.** The BFF has no Ingress of its own: Kong calls the ClusterIP Service `bff`
  (`http://bff.<ns>.svc:8080`), and that Service selects stable and canary pods alike, so the share of requests that reach the
  canary follows the pod counts. ingress-nginx canary annotations (`canary-weight`) would only apply to traffic that enters through
  an Ingress that names the canary Service, and no Ingress names the BFF. Consequence: with 2 to 3 replicas the weights are coarse
  (25 % of 2 pods rounds up to 1 pod, which is about 50 % of requests), which is acceptable for a first, low-risk service.
- **Services `bff-stable` and `bff-canary`**: written without a selector; the controller sets and moves it. The analysis
  probes `bff-canary`, so it sees only canary pods whatever the weight.
- **AnalysisTemplate `bff-canary-probe`** (no Prometheus needed): the `web` provider, called by the controller, makes 8 requests 15 s
  apart to `bff-canary` on `/api/v1/health` (the JSON field `status` must be `UP`) and on `/api/v1/version` (a smoke path with no
  session). A non-2xx answer or a timeout is an error (two in a row abort), a wrong health value is a failure (a second
  failure aborts). Chosen over a `job` provider because it needs no image (nothing new for the Kyverno allow list), no pod in
  the restricted namespace and no probe image to pin by digest.
- **AnalysisTemplate `bff-canary-prometheus`** (only with `canaryPrometheus`): success rate (at least 0.99) and p95 latency (at most
  0.5 s) of the canary pods from `http_server_requests_seconds_*`. **Target, not working today**: Prometheus is not installed (Y12) and
  the BFF has no `/metrics`. With no series the queries return nothing, which the conditions accept; keep it off until both exist
  and the metric names and labels in `k8s-canary.mjs` match what the BFF exports.
- **NetworkPolicy `allow-rollouts-analysis-to-bff`**: the namespace denies ingress by default, so the controller (namespace
  `argo-rollouts`) is admitted to the BFF pods on 8080.
- **HPA** of the service targets the Rollout instead of the Deployment; the **PodDisruptionBudget** is unchanged (it selects pods by
  label, and the Rollout's pods carry the Deployment's labels; `minAvailable: 1` of 2 or more leaves room for a drain during a canary).
- **Argo CD** (`deploy/argocd/apps/applicationset.yaml`, hand-kept): `Rollout` `/spec/replicas` is ignored beside the Deployment's, so
  the HPA and the scale-down are not reverted by self-heal. Argo CD ships health checks for Rollouts: Paused shows as Suspended,
  a failed analysis as Degraded.

Services that must **not** be canaried: stateful ones and any with database migrations that the previous version cannot run against
(every Kotlin service owns a schema). The generator refuses a service without a profile.

## Checks without a cluster

```bash
node --test scripts/k8s-gen-overlays.test.mjs scripts/k8s-canary.test.mjs   # default emits nothing, canary for bff, refusals
pnpm vm vm-rollouts-check.sh      # helm template, kustomize, kubeconform, consistency of the canary render, Kyverno CLI
node scripts/k8s-gen-overlays.mjs --canary-preview <folder outside the repo> [--canary-services bff] [--canary-prometheus]
```

`vm-rollouts-check.sh` renders the committed prod overlay (it must hold no Rollout) and, in a temporary folder, the prod overlay
generated with the canary on, with and without the Prometheus analysis. It validates both with `kubeconform -strict` (Rollout,
AnalysisTemplate and the rest from the datree CRD catalog; the five CRDs of the chart have no offline schema and are skipped, which
the output states as `Skipped: 5`) and checks that the Rollout points at an existing Deployment, the HPA scales the Rollout, a
PodDisruptionBudget selects its pods and leaves room for one, and the Services and templates the steps name exist.

## Kyverno

The image prefix `quay.io/argoproj/argo-rollouts:` is in `deploy/platform/kyverno/policy-src/image-registries.yaml` and the namespace
`argo-rollouts` is an Audit namespace of the generated policies (`KYVERNO_EXTRA_AUDIT` in `scripts/k8s-gen-overlays.mjs`). The check
runs the Kyverno CLI on the controller Deployment.

## Not verified until a live rollout

Nothing here has run in a cluster. Open points, each tied to a first live test (runbook 11.9): that the `web` provider reads `status`
from the health JSON with `jsonPath` and compares it as the string `UP`; that stable and canary Services without a selector are set
by the controller and not flagged as drift by Argo CD (fallback: `ignoreDifferences` on `/spec/selector` of the two Services); how
Argo CD treats the sync operation while the Rollout is paused; the first adoption of a running Deployment (both groups of pods
run for a moment); that `scaleDown: onsuccess` is not undone by a later sync.
