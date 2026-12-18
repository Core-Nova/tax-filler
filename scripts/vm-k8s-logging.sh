#!/usr/bin/env bash
# Installs the log and trace stack (Y13, OP04): Grafana Tempo (chart grafana/tempo 1.24.4, single binary, filesystem storage, 7 days) and Loki (chart grafana/loki 7.7.0, single binary, filesystem storage) and Grafana Alloy
# (chart grafana/alloy 1.17.0, DaemonSet) with deploy/platform/monitoring/{loki,alloy}-values.yaml, then our part
# (kubectl apply -k deploy/platform/monitoring/logging: the Alloy pipeline ConfigMap, the Grafana data source, scrape
# definitions, alert rules). Both charts are pinned by SHA-256. Idempotent. Run by the owner; no test or CI job runs it
# against the real cluster, and nothing in the repository calls it.
#   pnpm vm vm-k8s-logging.sh
#   pnpm vm vm-k8s-logging.sh --ours-only      only our part: after `pnpm logging:gen` (a changed pattern) or a rule change
# Before the first run: the monitoring stack of Y12 is installed (`pnpm vm vm-k8s-monitoring.sh`), `pnpm vm vm-logging-check.sh`
# (offline checks) and `pnpm k8s:mem` (Loki and Alloy ask for about 0.3 GB, README of deploy/platform/monitoring).
# Retention is 14 days (loki-values.yaml, limits_config.retention_period); the chart keeps the volume when the release goes.
# KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
M="$REPO/deploy/platform/monitoring"
MIN_FREE_GB="${MIN_FREE_GB:-3}"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
HELM_SHA256="${HELM_SHA256:-6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656}" # helm-v4.3.3-linux-amd64.tar.gz
LOKI_CHART_VERSION=7.7.0
LOKI_CHART_SHA256=174c803546f65879a5b4dac60d2780621fd69bc790c1e66de936046e43ccbc43 # loki-7.7.0.tgz
ALLOY_CHART_VERSION=1.17.0
ALLOY_CHART_SHA256=e2af4b49a3daac2ef6710c3ee77ea05bee785aa994964b808648a16a90c0147b # alloy-1.17.0.tgz
TEMPO_CHART_VERSION=1.24.4
TEMPO_CHART_SHA256=f1f6e318d5bca3b5097cb676077796cdf8135beb2c1f71c4d14614ccf9b0081b # tempo-1.24.4.tgz
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if ! kubectl get crd servicemonitors.monitoring.coreos.com prometheusrules.monitoring.coreos.com >/dev/null 2>&1; then
  echo "the monitoring stack (Y12) is not installed: run 'pnpm vm vm-k8s-monitoring.sh' first" >&2
  exit 1
fi
if ! kubectl get priorityclass taxfiller-platform >/dev/null 2>&1; then
  echo "PriorityClass taxfiller-platform is missing (deploy/platform/priorityclasses)" >&2
  exit 1
fi

if [ "${1:-}" != "--ours-only" ]; then
  free_c="$(df -BG --output=avail "$REPO" | tail -1 | tr -dc '0-9')"
  echo "free on the repository disk: ${free_c} GB"
  if ! kubectl -n monitoring get statefulset loki >/dev/null 2>&1 && [ "$((free_c - 1))" -lt "$MIN_FREE_GB" ]; then
    echo "not enough disk space on C: for the Loki volume and images, stopping" >&2
    exit 1
  fi
  if ! command -v helm >/dev/null 2>&1; then
    curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-amd64.tar.gz" -o "$TMP/helm.tgz"
    echo "$HELM_SHA256  $TMP/helm.tgz" | sha256sum -c -
    tar -xzf "$TMP/helm.tgz" -C "$TMP" linux-amd64/helm
    sudo install -m 0755 "$TMP/linux-amd64/helm" /usr/local/bin/helm
  fi
  curl -fsSL "https://github.com/grafana/helm-charts/releases/download/helm-loki-${LOKI_CHART_VERSION}/loki-${LOKI_CHART_VERSION}.tgz" -o "$TMP/loki.tgz"
  echo "$LOKI_CHART_SHA256  $TMP/loki.tgz" | sha256sum -c -
  curl -fsSL "https://github.com/grafana/helm-charts/releases/download/alloy-${ALLOY_CHART_VERSION}/alloy-${ALLOY_CHART_VERSION}.tgz" -o "$TMP/alloy.tgz"
  echo "$ALLOY_CHART_SHA256  $TMP/alloy.tgz" | sha256sum -c -
  curl -fsSL "https://github.com/grafana/helm-charts/releases/download/tempo-${TEMPO_CHART_VERSION}/tempo-${TEMPO_CHART_VERSION}.tgz" -o "$TMP/tempo.tgz"
  echo "$TEMPO_CHART_SHA256  $TMP/tempo.tgz" | sha256sum -c -
fi

# the pipeline ConfigMap must exist before the Alloy pods start
kubectl apply -k "$M/logging"

if [ "${1:-}" != "--ours-only" ]; then
  helm upgrade --install loki "$TMP/loki.tgz" -n monitoring -f "$M/loki-values.yaml" --wait --timeout 10m
  helm upgrade --install alloy "$TMP/alloy.tgz" -n monitoring -f "$M/alloy-values.yaml" --wait --timeout 5m
  helm upgrade --install tempo "$TMP/tempo.tgz" -n monitoring -f "$M/tempo-values.yaml" --wait --timeout 5m
fi

kubectl -n monitoring get pods -l 'app.kubernetes.io/name in (loki,alloy,tempo)'
echo "Grafana: https://grafana.taxfiller.localhost, Explore, data source Loki (the data source ConfigMap is picked up by the sidecar within a minute)"
echo "Traces (OP04): Grafana, Explore, data source Tempo; services send OTLP/HTTP to http://tempo.monitoring.svc.cluster.local:4318 once their MANAGEMENT_OTLP_TRACING_ENDPOINT is set (docs/engineering/tracing.md)"
echo "Check that no personal data arrives: docs/operations/runbook.md section 6.4"
