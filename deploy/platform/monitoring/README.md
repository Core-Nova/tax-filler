# Monitoring (Y12)

Prometheus, Grafana, kube-state-metrics and the Prometheus operator (kube-prometheus-stack, slim), plus our scrape
definitions, alert rules and dashboards. **Written and validated offline; not installed** in the running cluster: the owner
runs the install script. The log stack (Y13: Loki and Grafana Alloy) is a second, separate install, see "Logs (Y13)" below.

| File                                                                     | What                                                                                                   |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `kube-prometheus-stack-values.yaml`                                      | values for chart 96.6.0 (pinned by SHA-256 in the scripts); what is left out is listed there           |
| `namespace.yaml`                                                         | namespace `monitoring`, Pod Security `restricted` (enforced)                                           |
| `monitors.yaml`                                                          | ServiceMonitors (Kotlin services, BFF, document-service API), PodMonitors (scan workers, cert-manager) |
| `rules.yaml`, `tests/rules.test.yaml`                                    | PrometheusRule with our alerts; promtool unit tests                                                    |
| `dashboards/`                                                            | one JSON per service plus the platform overview, **generated** by `scripts/monitoring-dashboards.mjs`  |
| `grafana-admin.env`                                                      | git-ignored, made by the install script (Grafana admin user and password)                              |
| `scripts/vm-k8s-monitoring.sh`, `scripts/vm-monitoring-check.sh`         | install (owner) and offline checks                                                                     |
| `loki-values.yaml`, `alloy-values.yaml`, `log-patterns.json`, `logging/` | log stack (Y13): see "Logs (Y13)" below                                                                |
| `tempo-values.yaml`, `logging/datasource-tempo.yaml`                     | trace store (OP04): see "Traces (OP04)" below                                                          |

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
| Kotlin services (13)                  | ServiceMonitor `taxfiller-spring-services`, `/actuator/prometheus` | served by libs/web in all 13 (identity: own chain permits it); NetworkPolicies `allow-scrape-<app>`       |
| BFF                                   | ServiceMonitor `taxfiller-bff`, `/metrics`                         | served on port 8080 (OP01); NetworkPolicy `allow-scrape-bff`                                              |
| document-service API                  | ServiceMonitor `taxfiller-document-service`, `/metrics`            | served on port 8085 (OP01); NetworkPolicy `allow-scrape-document-service`                                 |

### Services without metrics (report for the service owners; nothing here changes a service)

- **NetworkPolicy**: the application namespaces have default-deny ingress. `deploy/k8s/base/apps/policies/metrics-scrape.yaml`
  (generated by `pnpm k8s:gen` from the `app` selectors of every ServiceMonitor of `monitors.yaml` that selects services of
  the `taxfiller` namespace, and the ports of `contracts/service-calls.yaml`) admits pods labelled
  `app.kubernetes.io/name: prometheus` in `monitoring` to each scraped app's own port (Kotlin services, BFF, document-service
  API). The scan workers have their own rule (document-worker-metrics-ingress).
- **BFF and document-service API** now serve `/metrics` (OP01, section "The BFF and the document-service API" below). The
  BFF and document-service dashboards still show container panels only; their RED panels can use
  `http_server_requests_seconds` like the Spring ones.
- **notification-service**: no dead-letter counter. Alert `TaxfillerDeadLetterDeliveries` waits for
  `notification_delivery_dead_total` (a Micrometer counter `notification.delivery.dead`, labelled by channel, incremented
  when a record becomes `dead`, AF22).
- **ClamAV**: no exporter; the alert uses the Deployment. **Backups (P11)**: no CronJob exists yet; the alerts match a job
  or cronjob whose name contains `backup`.
- **ingress-nginx** (request metrics per host) is not scraped: the official cloud manifest the installer applies does not enable the metrics port (10254 is not exposed as a Service port); a PodMonitor would need `--enable-metrics` to be checked.

Until a service exports metrics its dashboard shows container panels only; the RED panels say "No data". The "service
down", restart, memory, PVC, certificate and clamd alerts do not depend on service metrics.

### What a service's metrics may carry (Kotlin services, libs/web `bg.taxfiller.web.metrics`; the BFF and document-service follow the same rules below)

- **Where**: `/actuator/prometheus` on the service's `http` port, next to the health checks, without a token
  (`METRICS_PATH` is public in the bearer filter whatever `public-paths` says). Not reachable from outside: the ingress
  sends only `/api`, the OIDC paths and `/` onward, and Kong routes only named paths (`scripts/kong-e2e.test.mjs` asserts
  `/actuator/health` and `/actuator/prometheus` are not routed). Inside the cluster only the service's callers (call map)
  and Prometheus reach the port.
- **How a service gets it**: nothing to write. libs/web brings `micrometer-registry-prometheus` (BOM version) and adds
  `prometheus` to whatever `management.endpoints.web.exposure.include` the service lists (nothing else is exposed).
  `taxfiller.metrics.prometheus.enabled=false` opts a service out.
- **Tags**: the common tag `service` (`spring.application.name`); `environment` and the authoritative `service` come
  from the ServiceMonitor relabelings. HTTP server series carry `method`, `status`, `outcome`, `exception`, `error` and
  `uri`.
- **Cardinality rule**: `uri` is the route **template** (`/v1/cases/{id}`) or a fixed word (`NOT_FOUND`, `UNKNOWN`,
  `REDIRECTION`, `root`), never a raw path; a literal segment that could be an id becomes `{}`; at most 100 distinct
  values per meter (`management.metrics.web.server.max-uri-tags`). Client calls keep `uri` only for real templates, else
  `none`. `method` outside the HTTP methods becomes `OTHER`. Any tag value of any meter that looks like an e-mail
  address, a UUID or a run of six or more digits becomes `redacted`. No user, case, firm or document id, no e-mail
  address in any tag: a new custom meter uses codes only (`MetricTagGuard` is the safety net, not the rule).
- **Buckets**: `http.server.requests` has SLO buckets 0.05, 0.1, 0.25, 0.5, 1, 1.5, 2.5 and 5 s (+Inf), enough for the
  p95 panels and `TaxfillerHighLatencyP95` (1.5 s), without the ~70 buckets of a full percentile histogram.
- Tests: `libs/web` `MetricsEndpointTest`, `MetricTagGuardTest`; one `MetricsEndpointTest` each in tax-engine,
  billing-service and audit-service.

### The BFF and the document-service API (OP01)

- **Where**: `GET /metrics` on the service's `http` port (BFF 8080, document-service API 8085), no session and no token
  (`apps/bff/src/routes/metrics.ts`, `services/document-service/src/docscan/api/metrics.py`). The BFF registers it outside
  `/api`. Not reachable from outside: the ingress sends only `/api`, the OIDC paths and `/` (to the web apps), Kong routes
  only named paths, and `scripts/kong-e2e.test.mjs` asserts `/metrics` is not routed (`apps/bff/test/metrics.test.ts` and
  `services/document-service/tests/test_api_metrics.py` also read the Kong and ingress route lists). Inside the cluster only
  Prometheus reaches the port beyond the service's callers (`allow-scrape-bff`, `allow-scrape-document-service`).
- **Series**: `http_server_requests_seconds{method, uri, status}` (histogram, the SLO buckets above) has the Micrometer name on
  purpose, so `TaxfillerHigh5xxRate` and `TaxfillerHighLatencyP95` cover both without a rule of their own; `uri` is the
  route template (`/api/v1/cases/:id` in the BFF, `/v1/files/{file_id}` in document-service) or `NOT_FOUND`, `status` the
  code. Scrapes themselves are not counted. The BFF also serves the default process and Node.js metrics (client
  `@prometheus-io/client`, the maintained successor of the deprecated `prom-client`) and
  `bff_downstream_requests_seconds{downstream, outcome}` (one attempt of a call to another service, by configured service
  name and `2xx`..`5xx` / `timeout` / `network`); document-service adds `process_start_time_seconds` and
  `process_cpu_seconds_total`.
- **Label rule**: the same guard as `MetricTagGuard` (`apps/bff/src/metricLabels.ts`, `docscan.api.metrics`): a literal path
  segment that looks like an id becomes `{}`, a method outside the HTTP methods `OTHER`, any value that looks like an
  e-mail address, a UUID or six or more digits `redacted`. No user, firm, case or document id and no token is a label.
- **Safety**: recording never breaks a request (a throwing collector is swallowed); a failed render answers 503 on the
  scrape only.

### The messaging path (OP19, libs/messaging)

Every Kotlin service with an outbox relay, a durable NATS consumer or a NATS connection exports these through
`/actuator/prometheus` (libs/messaging `MessagingMetrics` registers them on Micrometer's global registry, to which Spring Boot
binds the service's registry; nothing to configure). Tags are names fixed in code, never a subject with an id or a payload:

| Series                                                                                                   | Tags                 | Alert                                                     |
| -------------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------- |
| `taxfiller_outbox_unpublished`, `taxfiller_outbox_oldest_unpublished_seconds` (every 15 s)               | `outbox`             | `TaxfillerOutboxStuck` (oldest row over 5 min)            |
| `taxfiller_outbox_published_total`, `taxfiller_outbox_publish_failures_total`                            | `outbox`, `kind`     | `TaxfillerOutboxRelayFailing`                             |
| `taxfiller_messaging_consumer_pending`, `taxfiller_messaging_consumer_ack_pending` (every 30 s)          | `stream`, `consumer` | `TaxfillerConsumerLagHigh`, `TaxfillerConsumerLagGrowing` |
| `taxfiller_messaging_consumer_parked_total`, `taxfiller_messaging_consumer_given_up_total`               | `stream`, `consumer` | `TaxfillerEventParked`, `TaxfillerEventGivenUp`           |
| `taxfiller_messaging_nats_disconnected`, `..._nats_disconnects_total`, `..._nats_connect_failures_total` | `client`             | `TaxfillerNatsClientDisconnected`                         |

`kind` is `publish` (one row) or `pass` (the relay could not read its table). The alerts **wait for** images built with this
change; filing-service runs its own relay (`bg.taxfiller.filing.event.OutboxRelay`) and has no outbox series until it moves
to the library's. The synthetic check `TaxfillerDeepHealthFailing` reads the BFF's own `http_server_requests_seconds` for
`GET /api/v1/health/deep`, which Uptime Kuma calls every minute (monitor "API with database", `../uptime-kuma`); the BFF
answers 200 only when identity-service's `/actuator/health` (its database included) is `UP`.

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

## Logs (Y13)

Loki (chart `grafana/loki` 7.7.0, single binary, filesystem storage) and Grafana Alloy (chart `grafana/alloy` 1.17.0, DaemonSet)
collect the container logs of the taxfiller namespaces (`taxfiller`, `-dev`, `-staging`, `-prod` and their `-data`
namespaces; nothing from `monitoring`, `kube-system`, `gitea`, `argocd`) and make them readable in Grafana (data source
Loki, Explore, and a log row on every service dashboard). **Written and validated offline; not installed**: the owner runs
the install script after Y12 is installed.

| File                                                       | What                                                                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `loki-values.yaml`, `alloy-values.yaml`                    | chart values (pinned by SHA-256 in the scripts); the reasons for each choice are in the file headers                       |
| `log-patterns.json`                                        | the personal-data expressions: **single source** of the Alloy masking stages, of the tests and of the LogQL of the runbook |
| `logging/alloy/config.alloy`                               | the Alloy pipeline, **generated** from `log-patterns.json` by `scripts/log-pii-patterns.mjs` (`pnpm logging:gen`)          |
| `logging/` (kustomize)                                     | ConfigMap `alloy-config`, Grafana data source `Loki`, ServiceMonitors, alert rules (`rules.yaml`)                          |
| `logging/tests/logging.test.yaml`                          | promtool unit tests of the log alerts                                                                                      |
| `scripts/vm-k8s-logging.sh`, `scripts/vm-logging-check.sh` | install (owner) and offline checks                                                                                         |

```bash
pnpm logging:check                  # patterns: drift of the generated file, tests; then vm-logging-check.sh
pnpm k8s:mem                        # Loki and Alloy ask for about 0.3 GB (limits: 0.7 GB)
pnpm vm vm-k8s-logging.sh           # needs the Y12 stack; charts checked by SHA-256, then helm install of both, then `kubectl apply -k logging`
pnpm vm vm-k8s-logging.sh --ours-only    # only our part (after `pnpm logging:gen`, a rule change)
```

`vm-logging-check.sh` does what `vm-monitoring-check.sh` does for Y12: `helm template` of both charts (9 and 5 objects) plus
our 5, `kubeconform -strict`, `promtool check rules` and `test rules`, **`alloy validate`** of the generated pipeline
(container `grafana/alloy:v1.23.0`, the chart's appVersion), and the Kyverno CLI with the policies of Y11 (images, resources,
pod security) on the rendered StatefulSet and DaemonSet. The image prefixes `docker.io/grafana/loki:` and
`docker.io/grafana/alloy:` are in the image allow list (`policy-src/image-registries.yaml`); the config reloader image of
Alloy was already allowed (`quay.io/prometheus-operator/`).

### How the pipeline works

1. `discovery.kubernetes` lists the pods **of its own node** (`NODE_NAME`), `discovery.relabel` keeps the taxfiller
   namespaces and sets the labels `namespace`, `pod`, `container`, `app`. Four labels, no more (Loki streams stay few).
2. `loki.source.kubernetes` reads the logs **through the Kubernetes API** (`pods/log`), not from `/var/log` on the host. That
   is why the DaemonSet needs no `hostPath` and no root, and passes the `restricted` Pod Security level and Kyverno. The
   price: a little more API-server work than file tailing; at this size it does not matter. Its RBAC is narrowed to pods,
   pod logs and namespaces (the chart's default also reads Secrets and ConfigMaps cluster-wide). The cluster-wide read of
   `pods/log` stays: to restrict it to the taxfiller namespaces, install Roles per namespace (`rbac.namespaces`), which
   must then be repeated when an environment is added.
3. `loki.process` runs one `stage.match` per pattern of `log-patterns.json`: a line that matches is **counted**
   (`loki_process_custom_pii_masked_<kind>_total`, labelled with the log's namespace, app, pod, container; never with the
   text) and the matching part is **replaced** (`[email]`, `[iban]`, `[personal-number]`, `[phone]`, `[token]`, the same
   words as the Kotlin `Redactor` in `libs/web`, so a masked value looks the same wherever it was masked). Masked, not
   dropped: the rest of the line still helps to find the fault.
4. `loki.write` pushes to `http://loki.monitoring.svc.cluster.local:3100`. Loki has no authentication (`auth_enabled: false`,
   single tenant) and no ingress; only Grafana and Alloy in the cluster reach it (Grafana is behind its own login).

Defence in depth, not a replacement: the rule is that **services do not log personal data**. The Kotlin services already
mask with the `Redactor` before the line leaves the JVM (those show as `[email]` in Loki and do not count here); the BFF and
document-service do not, so a hit in Alloy is most often one of them. Every hit raises `TaxfillerPersonalDataInLogs`.

### What the expressions can and cannot do

Alloy's expressions are RE2 (no look-around, no arithmetic). So: **ЕГН** is matched by shape (ten digits whose first six
are a possible birth date), not by the mod-11 check digit; **IBAN** by shape, not by mod 97. That over-masks: every valid number is caught, and some invalid ones too. `scripts/log-audit.mjs` (P04) does check the
digits on a copy of the logs. People born before 1920 are not matched on purpose: epoch seconds from 2027 look like such a
number. Phone numbers: international (`+` and 9 to 15 digits) and Bulgarian mobile in national form (`08x`, `09x`). Names
and addresses cannot be recognised by a pattern at all; the rule and the log-capture tests of the services cover those.
`scripts/log-pii-patterns.test.mjs` runs sample lines, a sweep over every well-formed ЕГН from 1920 to 2026, and a
cross-check against the log audit's own detector through the same expressions Alloy gets. Unverified until the first install: that
Alloy puts the log's labels on the custom metrics (the alert works without them but then names no service).

### Retention and storage

14 days (`limits_config.retention_period: 336h`, enforced by Loki's compactor; `reject_old_samples` after 7 days,
`max_query_lookback` 14 days), a 5 Gi `local-path` volume on drive C:, kept when the release is removed (delete the claim
`storage-loki-0` on purpose to drop the logs). Why 14 days: it covers the longest gap between a release and someone
reading about it (two weekends and a holiday), and a defect is almost always found within that time. Longer is not needed
for the audit trail (that is audit-service, five years by the DPIA); shorter would lose the evidence for a Monday
investigation after a long weekend. The DPIA draft (`docs/legal/dpia-draft.md`, section 4, "Logs and traces" and gap G13)
has no stated period yet; **14 days is a proposal for the DPO to confirm** (the logs are meant to hold no personal data, so
the period is a proportionality question about operational data, not a statutory one). The privacy notice makes no promise
about log retention. Prometheus keeps 3 days; Loki is longer because a log line is read when a person reports a problem,
not when a threshold is crossed.

Storage is the filesystem, not SeaweedFS: SeaweedFS lives in the data namespaces with its own backup and network rules, and
sending logs there would give the log stack a dependency on the data stores it is meant to help diagnose. One replica on one
volume: a node loss loses the logs, which is acceptable (the audit trail does not live here). Volume of a normal day: a few
hundred MB at most with INFO logging in four environments; the alert `TaxfillerLokiVolumeFillingUp` warns below 15% free.

### Memory

Requests / limits: Loki 200 Mi / 512 Mi (`GOMEMLIMIT` 450 MiB), Alloy 64 Mi / 192 Mi, its config reloader 16 Mi / 48 Mi: about
0.3 GB requested, up to 0.75 GB at the limits, on top of the Y12 stack. On 2026-12-18 the VM had 6.0 GB available (`pnpm k8s:mem`:
9.7 of 15.8 GB used).

## Traces (OP04)

Grafana Tempo (chart `grafana/tempo` 1.24.4, Tempo 2.9.0, single binary) stores the OpenTelemetry traces of the services and the
BFF. **Written and validated offline; not installed**: it is the third chart of the same owner-run script as Loki and Alloy
(`pnpm vm vm-k8s-logging.sh`, checks `pnpm vm vm-logging-check.sh`; both pin the chart by SHA-256 and render it with
`tempo-values.yaml`). `pnpm vm vm-k8s-logging.sh --ours-only` applies only the data sources and monitors.

| File                                              | What                                                                                                     |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `tempo-values.yaml`                               | chart values; the reasons for each choice are in the file header                                         |
| `logging/datasource-tempo.yaml`                   | Grafana data source `Tempo` with trace to logs (Loki, by trace id); `logging/datasource.yaml` links back |
| `logging/monitors.yaml`                           | ServiceMonitor `tempo` next to those of Loki and Alloy                                                   |
| `policy-src/image-registries.yaml` (Kyverno, Y11) | `docker.io/grafana/tempo:` added to the image allow list (`pnpm k8s:gen` writes `policies/`)             |

- **Storage and retention**: filesystem on a 3 Gi `local-path` PVC (`storage-tempo-0`), **7 days** (`tempo.retention: 168h`,
  the compactor deletes older blocks). One replica: a node loss loses the traces, acceptable (the audit trail is
  audit-service). Per tenant limits: 5 MB/s ingest, 2 MB per trace.
- **Memory**: request 192 Mi, limit 512 Mi, on top of the 0.3 GB of Loki and Alloy; check `pnpm k8s:mem` first.
- **Receivers**: OTLP gRPC 4317 and HTTP 4318 on the Service `tempo` (`tempo.monitoring.svc.cluster.local`), no authentication,
  no ingress (like Loki: only the cluster reaches it, Grafana has its own login). The chart cannot remove its Jaeger and
  OpenCensus receivers; nothing sends to them. There is **no collector or Alloy trace pipeline**: the services export OTLP
  directly, so no trace data passes through a component that could hold it. Alloy stays a log shipper.
- **Service side**: nothing in the cluster exports yet. The endpoint and the sampling ratio are set per environment after the
  install, see [tracing.md](../../../docs/engineering/tracing.md#in-the-cluster-op04).
- **No personal or tax data**: spans are redacted where they are made (tracing.md, "What a span may carry"); Tempo adds no
  attribute of its own.
- Kyverno: the `Tempo` StatefulSet is checked offline with the policies of Y11 (images, resources, pod security) like Loki.

## Status page and uptime checks (OP02)

Uptime Kuma runs beside this stack, in its own namespace `uptime-kuma`, and is documented in [../uptime-kuma/README.md](../uptime-kuma/README.md): HTTP checks of the health URLs of every environment (`monitors.json`), a public status page with coarse component names (`https://status.taxfiller.localhost`) and the admin UI behind a login on `status-admin.taxfiller.localhost`. **Written and validated offline; not installed** (`pnpm vm vm-uptime-check.sh`, then the owner runs `pnpm vm vm-k8s-uptime.sh`). It is independent of Prometheus: it sees what a visitor sees, Prometheus what the pods report.
