#!/usr/bin/env bash
# Installs CloudNativePG for prod (Y09): the operator (Helm chart cloudnative-pg 0.29.2 = operator 1.30.2) and the Barman
# Cloud plugin (chart plugin-barman-cloud 0.9.0 = plugin v0.16.0, needs cert-manager), both into namespace cnpg-system, each
# chart pinned by SHA-256; then the Secrets of the prod database cluster (outside git) and, when the Prometheus operator
# CRDs exist, our PodMonitors and alert rules. Idempotent. Run by the owner; no test or CI job runs it against the real
# cluster, and nothing in the repository calls it. It does NOT create the cluster: Argo CD does, from
# deploy/k8s/base/data-cnpg through overlays/prod/data, after `pnpm git:sync` (runbook section 7).
#   pnpm vm vm-k8s-cnpg.sh                  operator, plugin, secrets, monitoring (if its CRDs exist)
#   pnpm vm vm-k8s-cnpg.sh --secrets-only   only the Secrets pg-role-<service> and pg-backup-s3 in taxfiller-prod-data
#   pnpm vm vm-k8s-cnpg.sh --ours-only      only namespace, Secrets and monitoring (no chart): after a values change use the full run
# Before the first run: `pnpm vm vm-cnpg-check.sh` (offline: helm template, kubeconform, promtool) and `pnpm k8s:mem`
# (operator, plugin and the two instances ask for about 1.2 GB of memory in all).
# Needs the prod namespaces and Secrets: `pnpm vm vm-k8s-env-secrets.sh prod` first. No secret value is printed or put on a
# command line (they go through files in a private temporary folder).
# KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
P="$REPO/deploy/platform/cnpg"
APP_NS="${APP_NS:-taxfiller-prod}"
DATA_NS="${DATA_NS:-taxfiller-prod-data}"
MIN_FREE_GB="${MIN_FREE_GB:-3}"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
HELM_SHA256="${HELM_SHA256:-6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656}" # helm-v4.3.3-linux-amd64.tar.gz
OPERATOR_CHART_VERSION=0.29.2
OPERATOR_CHART_SHA256=9df3f074ecaa8af10277ad155899470618ea9a565d7c7c48187bdc7887655960 # cloudnative-pg-0.29.2.tgz
PLUGIN_CHART_VERSION=0.9.0
PLUGIN_CHART_SHA256=7fb78e89f25c18737e5649ae3c5e840065052f89757d541eaf310a1706ebd7dd # plugin-barman-cloud-0.9.0.tgz
# the services of the database layout (infra/postgres/init/01-service-databases.sh); the role of each is <name>_svc
SERVICES="identity filing document submission audit notification admin practice work conversation compliance accounting billing insights engine"
MODE="${1:-all}"
case "$MODE" in all | --secrets-only | --ours-only) ;; *)
  echo "usage: vm-k8s-cnpg.sh [--secrets-only|--ours-only]" >&2
  exit 2
  ;;
esac
TMP="$(mktemp -d)"
chmod 700 "$TMP"
trap 'rm -rf "$TMP"' EXIT

secret_value() { # namespace secret key -> value on stdout, empty when missing
  kubectl -n "$1" get secret "$2" -o "jsonpath={.data.$3}" 2>/dev/null | base64 -d 2>/dev/null || true
}

make_secrets() {
  kubectl get ns "$DATA_NS" >/dev/null 2>&1 || {
    echo "namespace $DATA_NS is missing: run pnpm vm vm-k8s-env-secrets.sh prod first" >&2
    exit 1
  }
  # the services read SERVICE_DB_PASSWORD from the Secret data-credentials of their namespace: the role passwords are the same
  # value, so the services need no change when they switch to the new cluster
  secret_value "$APP_NS" data-credentials SERVICE_DB_PASSWORD >"$TMP/dbpass"
  secret_value "$DATA_NS" data-credentials S3_ACCESS_KEY >"$TMP/s3key"
  secret_value "$DATA_NS" data-credentials S3_SECRET_KEY >"$TMP/s3secret"
  for f in dbpass s3key s3secret; do
    [ -s "$TMP/$f" ] || {
      echo "no $f in data-credentials ($APP_NS or $DATA_NS): run pnpm vm vm-k8s-env-secrets.sh prod first" >&2
      exit 1
    }
  done
  for svc in $SERVICES; do
    printf '%s' "${svc}_svc" >"$TMP/user"
    kubectl -n "$DATA_NS" create secret generic "pg-role-$svc" --type=kubernetes.io/basic-auth \
      --from-file=username="$TMP/user" --from-file=password="$TMP/dbpass" --dry-run=client -o yaml |
      kubectl label --local -f - cnpg.io/reload=true taxfiller.io/part-of=cnpg -o yaml |
      kubectl apply -f - >/dev/null
  done
  kubectl -n "$DATA_NS" create secret generic pg-backup-s3 \
    --from-file=ACCESS_KEY_ID="$TMP/s3key" --from-file=ACCESS_SECRET_KEY="$TMP/s3secret" --dry-run=client -o yaml |
    kubectl label --local -f - taxfiller.io/part-of=cnpg -o yaml |
    kubectl apply -f - >/dev/null
  echo "secrets applied in $DATA_NS: pg-role-<service> x$(echo $SERVICES | wc -w), pg-backup-s3"
}

if [ "$MODE" = all ]; then
  free_c="$(df -BG --output=avail "$REPO" | tail -1 | tr -dc '0-9')"
  echo "free on the repository disk: ${free_c} GB"
  if ! kubectl get ns cnpg-system >/dev/null 2>&1 && [ "$((free_c - 1))" -lt "$MIN_FREE_GB" ]; then
    echo "not enough disk space on C: for the CloudNativePG images, stopping" >&2
    exit 1
  fi
  kubectl get crd certificates.cert-manager.io >/dev/null 2>&1 || {
    echo "cert-manager is not installed (the plugin needs it)" >&2
    exit 1
  }
  if ! command -v helm >/dev/null 2>&1; then
    curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-amd64.tar.gz" -o "$TMP/helm.tgz"
    echo "$HELM_SHA256  $TMP/helm.tgz" | sha256sum -c -
    tar -xzf "$TMP/helm.tgz" -C "$TMP" linux-amd64/helm
    sudo install -m 0755 "$TMP/linux-amd64/helm" /usr/local/bin/helm
  fi
  REL="https://github.com/cloudnative-pg/charts/releases/download"
  curl -fsSL "$REL/cloudnative-pg-v${OPERATOR_CHART_VERSION}/cloudnative-pg-${OPERATOR_CHART_VERSION}.tgz" -o "$TMP/operator.tgz"
  echo "$OPERATOR_CHART_SHA256  $TMP/operator.tgz" | sha256sum -c -
  curl -fsSL "$REL/plugin-barman-cloud-v${PLUGIN_CHART_VERSION}/plugin-barman-cloud-${PLUGIN_CHART_VERSION}.tgz" -o "$TMP/plugin.tgz"
  echo "$PLUGIN_CHART_SHA256  $TMP/plugin.tgz" | sha256sum -c -

  kubectl apply -f "$P/namespace.yaml"
  helm upgrade --install cnpg "$TMP/operator.tgz" -n cnpg-system -f "$P/operator-values.yaml" --wait --timeout 5m
  kubectl wait --for=condition=Established crd/clusters.postgresql.cnpg.io crd/backups.postgresql.cnpg.io \
    crd/scheduledbackups.postgresql.cnpg.io crd/databases.postgresql.cnpg.io --timeout=120s
  helm upgrade --install plugin-barman-cloud "$TMP/plugin.tgz" -n cnpg-system -f "$P/plugin-values.yaml" --wait --timeout 5m
  kubectl wait --for=condition=Established crd/objectstores.barmancloud.cnpg.io --timeout=120s
  kubectl -n cnpg-system rollout status deploy/plugin-barman-cloud --timeout=180s
fi

[ "$MODE" = --ours-only ] && kubectl apply -f "$P/namespace.yaml"
make_secrets

if [ "$MODE" != --secrets-only ]; then
  if kubectl get crd podmonitors.monitoring.coreos.com prometheusrules.monitoring.coreos.com >/dev/null 2>&1; then
    kubectl apply -k "$P/monitoring"
  else
    echo "monitoring CRDs (Y12) are not installed: skipped deploy/platform/cnpg/monitoring; run this script again after vm-k8s-monitoring.sh"
  fi
fi
kubectl -n cnpg-system get pods
echo "Next: sync prod (pnpm git:sync, only with the owner's go-ahead), then docs/operations/runbook.md section 7."
