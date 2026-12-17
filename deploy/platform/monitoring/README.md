# Monitoring (Y12)

Prometheus, Grafana, kube-state-metrics and the Prometheus operator (kube-prometheus-stack, slim), plus our scrape
definitions, alert rules and dashboards. **Written and validated offline; not installed** in the running cluster: the owner
runs the install script. Loki and Promtail (Y13) have their own values file (`loki-values.yaml`) and are not part of this.

| File                                                             | What                                                                                                  |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `kube-prometheus-stack-values.yaml`                              | values for chart 96.6.0 (pinned by SHA-256 in the scripts); what is left out is listed there          |
| `namespace.yaml`                                                 | namespace `monitoring`, Pod Security `restricted` (enforced)                                          |
| `monitors.yaml`                                                  | ServiceMonitors (Kotlin services, BFF), PodMonitors (scan workers, cert-manager)                      |
| `rules.yaml`, `tests/rules.test.yaml`                            | PrometheusRule with our alerts; promtool unit tests                                                   |
| `dashboards/`                                                    | one JSON per service plus the platform overview, **generated** by `scripts/monitoring-dashboards.mjs` |
| `grafana-admin.env`                                              | git-ignored, made by the install script (Grafana admin user and password)                             |
| `scripts/vm-k8s-monitoring.sh`, `scripts/vm-monitoring-check.sh` | install (owner) and offline checks                                                                    |

## Install and open

```bash
pnpm vm vm-monitoring-check.sh      # offline checks first (below)
pnpm k8s:mem                        # the stack asks for about 0.9 GB
pnpm vm vm-k8s-monitoring.sh        # chart (SHA-256 checked), Secret grafana-admin, then `kubectl apply -k deploy/platform/monitoring`
pnpm vm vm-k8s-monitoring.sh --ours-only    # only our monitors, rules and dashboards (after a change)
```

Grafana: https://grafana.taxfiller.localhost (TLS from the local CA, issuer `taxfiller-ca`, same as Headlamp and Argo CD; the
user and password are in `deploy/platform/monitoring/grafana-admin.env`). Prometheus has no ingress:
`kubectl -n monitoring port-forward svc/monitoring-prometheus 9090`. The installer applies the namespace first; it is not
managed by Argo CD (like Gitea, Headlamp, Kyverno).

## Checks without a cluster

```bash
pnpm monitoring:test        # Node tests of the dashboard generator
pnpm monitoring:dashboards  # regenerate dashboards/ after a change to the generator or the service list
pnpm monitoring:check       # dashboards: drift from the generator, uid, queries; then vm-monitoring-check.sh (below)
pnpm vm vm-monitoring-check.sh
```

`vm-monitoring-check.sh` (Docker Engine in the VM, internet needed for the chart and images): `helm template` with the values
(40 chart objects), `kubectl kustomize` of this folder (26 objects), `kubeconform -strict` on all 66 (operator CRDs from the
datree catalog), `promtool check rules` and `promtool test rules` (container `quay.io/prometheus/prometheus:v3.17.0`),
JSON syntax of every dashboard, and the Kyverno CLI with the policies of Y11 (`deploy/platform/kyverno/policies`, without
signatures) on the rendered Deployments. The `monitoring` namespace is an Audit namespace of the generated policies
(`KYVERNO_EXTRA_AUDIT` in `scripts/k8s-gen-overlays.mjs`); the registry policy lists the five upstream images (Grafana, the
k8s-sidecar, the operator and its config reloader, Prometheus, kube-state-metrics). **Not checkable offline**: the
Prometheus StatefulSet, which the operator creates from the `Prometheus` object (the values set non-root, read-only root
file system and dropped capabilities on `prometheus` and `config-reloader`), and `init-config-reloader`. Read
`kubectl get policyreport -n monitoring` after the first install.

## Memory and disk (estimate)

Requests / limits from the values: Prometheus 400 Mi / 800 Mi, Grafana 128 Mi / 256 Mi (+ sidecar 48 Mi / 128 Mi), operator
64 Mi / 160 Mi, kube-state-metrics 32 Mi / 128 Mi, config reloader 16 Mi / 48 Mi: about 0.7 GB requested, 0.9 to 1.5 GB at
the limits. Expect roughly 0.7 to 1.0 GB in use for the current series count (4 environments, about 20 services), so check
`pnpm k8s:mem` before installing: the VM has 15 GB and normally runs close to 10 GB. Disk: Prometheus 4 Gi (3 days or 3 GB,
whichever comes first), Grafana 1 Gi, both `local-path` PVCs on drive C:. Images: about 0.8 GB pulled once.

## What is scraped, and what is not

| Target                                | How                                                                | State today                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| kubelet, cAdvisor, kube-state-metrics | chart                                                              | works: container memory and CPU, restarts, replicas, PVC usage, node conditions                           |
| cert-manager controller               | PodMonitor `cert-manager`, port `http-metrics`                     | works once installed (certificate expiry)                                                                 |
| scan workers (`docscan_scan_pending`) | PodMonitor `taxfiller-document-workers`, port 9102                 | works, but the NetworkPolicy lets the `monitoring` namespace in already (document-worker-metrics-ingress) |
| Kotlin services (13)                  | ServiceMonitor `taxfiller-spring-services`, `/actuator/prometheus` | **no endpoint yet**, see below                                                                            |
| BFF                                   | ServiceMonitor `taxfiller-bff`, `/metrics`                         | **no endpoint yet**                                                                                       |

### Services without metrics (report for the service owners; nothing here changes a service)

- **All Kotlin services** (admin, audit, billing, compliance, conversation, filing, identity, insights, notification,
  practice, submission, tax-engine, work): `management.endpoints.web.exposure.include` is `health,info`, and
  `io.micrometer:micrometer-registry-prometheus` is not a dependency (`buildSrc/.../taxfiller.spring-service.gradle.kts`
  has the actuator; `libs/web` only micrometer-core). To light up the RED and JVM panels: add the registry to the
  convention plugin, expose `prometheus`, set `management.metrics.distribution.percentiles-histogram.http.server.requests=true`
  (the p95 panels and alert need buckets) and let `/actuator/prometheus` through the security filter only for the
  monitoring namespace (it is not in `public-paths`, so the JWT filter answers 401 today), preferably on a separate
  management port.
- **NetworkPolicy**: the application namespaces have default-deny ingress. Only the scan workers admit `monitoring`.
  Every other service needs an ingress rule from `kubernetes.io/metadata.name: monitoring` on its port (base/apps/policies).
- **BFF**: no `/metrics` (a `prom-client` registry with `http_request_duration_seconds` and the default process metrics is
  the usual choice; then adapt the BFF dashboard).
- **document-service API**: no `/metrics` on the API; the worker has it.
- **notification-service**: no dead-letter counter. Alert `TaxfillerDeadLetterDeliveries` waits for
  `notification_delivery_dead_total` (a Micrometer counter `notification.delivery.dead`, labelled by channel, incremented
  when a record becomes `dead`, AF22).
- **ClamAV**: no exporter; the alert uses the Deployment. **Backups (P11)**: no CronJob exists yet; the alerts match a job
  or cronjob whose name contains `backup`.
- **ingress-nginx** (request metrics per host) is not scraped: the official cloud manifest the installer applies does not enable the metrics port (10254 is not exposed as a Service port); a PodMonitor would need `--enable-metrics` to be checked.

Until a service exports metrics its dashboard shows container panels only; the RED panels say "No data". The "service
down", restart, memory, PVC, certificate and clamd alerts do not depend on service metrics.

## Dashboards

`pnpm monitoring:dashboards` writes one JSON per folder of `deploy/k8s/base/apps` that has a Deployment (kind by name:
`spring` by default, `node` for the BFF, `static` for client, admin-web and Kong, `python` for document-service), one for
the scan worker, and `platform-overview`. Each service dashboard has an environment variable (namespace), RED panels
(requests per second by status class, 5xx ratio, p50/p95/p99, slowest endpoints), JVM (heap, non-heap, threads, GC, CPU) and
the container row (memory against limit, CPU, replicas, restarts, network). A ConfigMap per dashboard with the label
`grafana_dashboard: "1"` is loaded by the Grafana sidecar (folder Taxfiller). The stock Kubernetes dashboards are off
(`defaultDashboardsEnabled: false`); change that in the values if you want them. Panels hold no user, e-mail or document
labels: nothing personal is in a metric.

## Alerts

No Alertmanager (nothing receives pages; the stack is read, see "Decisions"). Firing alerts show in Grafana (Alerting,
Prometheus data source) and in the platform overview. The table of our alerts with the first check is in
[the runbook, section 6](../../../docs/operations/runbook.md). The chart's default rules add the Kubernetes basics
(`KubePodCrashLooping`, `KubePersistentVolumeFillingUp`, `Watchdog`, Prometheus and operator health).

## Decisions

- Alertmanager and node-exporter are off (memory, privileged namespace); node pressure comes from kube-state-metrics.
  Switch Alertmanager on when there is somewhere to send alerts (`alertmanager.enabled`, plus a receiver in the values).
- Retention is 3 days or 3 GB. Metrics are for "what is wrong now", not history.
- The admission webhook of the operator is off (single node, no extra Jobs and certificates).
- The control-plane scrapes (etcd, scheduler, controller manager, proxy) are off: k3s runs them inside one process.
- The `monitoring` namespace is enforced `restricted`; Kyverno only audits it, like gitea and headlamp.
