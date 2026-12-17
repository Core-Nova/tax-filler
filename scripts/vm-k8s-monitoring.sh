#!/usr/bin/env bash
# Installs the monitoring stack (Y12): kube-prometheus-stack 96.6.0 (Helm chart pinned by SHA-256) with
# deploy/platform/monitoring/kube-prometheus-stack-values.yaml, then our monitors, alert rules and dashboards
# (kubectl apply -k deploy/platform/monitoring). Idempotent. Run by the owner; no test or CI job runs it against the
# real cluster, and nothing in the repository calls it.
#   pnpm vm vm-k8s-monitoring.sh
#   pnpm vm vm-k8s-monitoring.sh --ours-only      skip the chart: only our monitors, rules and dashboards
# Before the first run: `pnpm vm vm-monitoring-check.sh` (offline: helm template, kubeconform, promtool, Kyverno CLI) and
# `pnpm k8s:mem` (the stack asks for about 0.9 GB of memory: README of deploy/platform/monitoring).
# The Grafana admin password is made once into the git-ignored deploy/platform/monitoring/grafana-admin.env (and the
# Secret monitoring/grafana-admin); the script never prints it.
# KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
M="$REPO/deploy/platform/monitoring"
MIN_FREE_GB="${MIN_FREE_GB:-3}"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
HELM_SHA256="${HELM_SHA256:-6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656}" # helm-v4.3.3-linux-amd64.tar.gz
CHART_VERSION=96.6.0
CHART_SHA256=126cc78bfd5fc34bd54e1d4532338cc0d17109b0ac279511d77153233c50e8ba # kube-prometheus-stack-96.6.0.tgz
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
rand() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24; }

if [ "${1:-}" != "--ours-only" ]; then
  free_c="$(df -BG --output=avail "$REPO" | tail -1 | tr -dc '0-9')"
  echo "free on the repository disk: ${free_c} GB"
  if ! kubectl get ns monitoring >/dev/null 2>&1 && [ "$((free_c - 1))" -lt "$MIN_FREE_GB" ]; then
    echo "not enough disk space on C: for the monitoring images, stopping" >&2
    exit 1
  fi
  if ! command -v helm >/dev/null 2>&1; then
    curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-amd64.tar.gz" -o "$TMP/helm.tgz"
    echo "$HELM_SHA256  $TMP/helm.tgz" | sha256sum -c -
    tar -xzf "$TMP/helm.tgz" -C "$TMP" linux-amd64/helm
    sudo install -m 0755 "$TMP/linux-amd64/helm" /usr/local/bin/helm
  fi
  curl -fsSL "https://github.com/prometheus-community/helm-charts/releases/download/kube-prometheus-stack-${CHART_VERSION}/kube-prometheus-stack-${CHART_VERSION}.tgz" -o "$TMP/chart.tgz"
  echo "$CHART_SHA256  $TMP/chart.tgz" | sha256sum -c -

  kubectl apply -f "$M/namespace.yaml"
  if [ ! -f "$M/grafana-admin.env" ]; then
    printf 'GRAFANA_ADMIN_USER=admin\nGRAFANA_ADMIN_PASSWORD=%s\n' "$(rand)" >"$M/grafana-admin.env"
    chmod 600 "$M/grafana-admin.env"
    echo "wrote deploy/platform/monitoring/grafana-admin.env (git-ignored)"
  fi
  # shellcheck disable=SC1091
  . "$M/grafana-admin.env"
  kubectl -n monitoring create secret generic grafana-admin \
    --from-literal=admin-user="$GRAFANA_ADMIN_USER" --from-literal=admin-password="$GRAFANA_ADMIN_PASSWORD" \
    --dry-run=client -o yaml | kubectl apply -f - >/dev/null

  helm upgrade --install monitoring "$TMP/chart.tgz" -n monitoring -f "$M/kube-prometheus-stack-values.yaml" --wait --timeout 10m
  kubectl wait --for=condition=Established crd/servicemonitors.monitoring.coreos.com crd/podmonitors.monitoring.coreos.com \
    crd/prometheusrules.monitoring.coreos.com --timeout=120s
fi

kubectl apply -k "$M"
kubectl -n monitoring get pods
echo "Grafana: https://grafana.taxfiller.localhost  (user and password: deploy/platform/monitoring/grafana-admin.env)"
echo "Prometheus (no ingress): kubectl -n monitoring port-forward svc/monitoring-prometheus 9090"
