#!/usr/bin/env bash
# Installs Argo Rollouts 1.11.0 (Helm chart argo-rollouts 2.44.1, pinned by SHA-256) into the cluster (OP05): the controller
# and the CRDs Rollout, AnalysisTemplate, ClusterAnalysisTemplate, AnalysisRun and Experiment. Idempotent. Run by the owner; no
# test or CI job runs it against the real cluster, and nothing in the repository calls it. It does NOT turn a canary on: that
# is the `canary` set of an environment in scripts/k8s-gen-overlays.mjs (runbook section 11).
#   pnpm vm vm-k8s-rollouts.sh             controller and CRDs
#   pnpm vm vm-k8s-rollouts.sh --plugin    also the kubectl plugin `kubectl argo rollouts` (pinned binary, SHA-256 checked)
# Before the first run: `pnpm vm vm-rollouts-check.sh` (offline checks) and `pnpm k8s:mem` (the controller asks for 64 Mi).
# Install this BEFORE a commit that enables a canary: Argo CD cannot create a Rollout while the CRD is missing.
# KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
R="$REPO/deploy/platform/argo-rollouts"
MIN_FREE_GB="${MIN_FREE_GB:-3}"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
HELM_SHA256="${HELM_SHA256:-6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656}" # helm-v4.3.3-linux-amd64.tar.gz
CHART_VERSION=2.44.1
CHART_SHA256=2bb1ec95c88266adf1ca9b532fcfbd5eddacf029cdf78c5c504f38a6741920ae # argo-rollouts-2.44.1.tgz
PLUGIN_VERSION=v1.11.0
PLUGIN_SHA256=92df089d553c103842471212928b4f041619f0e6efbe86ebdf3f53298b6f41c6 # kubectl-argo-rollouts-linux-amd64 of v1.11.0
MODE="${1:-all}"
case "$MODE" in all | --plugin) ;; *)
  echo "usage: vm-k8s-rollouts.sh [--plugin]" >&2
  exit 2
  ;;
esac
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

check_cluster() {
  if ! kubectl get priorityclass taxfiller-platform >/dev/null 2>&1; then
    echo "PriorityClass taxfiller-platform is missing (deploy/platform/priorityclasses)" >&2
    exit 1
  fi
  local free_c
  free_c="$(df -BG --output=avail "$REPO" | tail -1 | tr -dc '0-9')"
  echo "free on the repository disk: ${free_c} GB"
  if ! kubectl get ns argo-rollouts >/dev/null 2>&1 && [ "$((free_c - 1))" -lt "$MIN_FREE_GB" ]; then
    echo "not enough disk space on C: for the Argo Rollouts image, stopping" >&2
    exit 1
  fi
}

ensure_helm() {
  command -v helm >/dev/null 2>&1 && return 0
  curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-amd64.tar.gz" -o "$TMP/helm.tgz"
  echo "$HELM_SHA256  $TMP/helm.tgz" | sha256sum -c -
  tar -xzf "$TMP/helm.tgz" -C "$TMP" linux-amd64/helm
  sudo install -m 0755 "$TMP/linux-amd64/helm" /usr/local/bin/helm
}

install_controller() {
  ensure_helm
  kubectl apply -k "$R"
  curl -fsSL "https://github.com/argoproj/argo-helm/releases/download/argo-rollouts-${CHART_VERSION}/argo-rollouts-${CHART_VERSION}.tgz" -o "$TMP/argo-rollouts.tgz"
  echo "$CHART_SHA256  $TMP/argo-rollouts.tgz" | sha256sum -c -
  helm upgrade --install argo-rollouts "$TMP/argo-rollouts.tgz" -n argo-rollouts -f "$R/values.yaml" --wait --timeout 5m
  kubectl wait --for=condition=Established crd/rollouts.argoproj.io crd/analysistemplates.argoproj.io \
    crd/analysisruns.argoproj.io --timeout=120s
}

install_plugin() {
  curl -fsSL "https://github.com/argoproj/argo-rollouts/releases/download/${PLUGIN_VERSION}/kubectl-argo-rollouts-linux-amd64" -o "$TMP/kubectl-argo-rollouts"
  echo "$PLUGIN_SHA256  $TMP/kubectl-argo-rollouts" | sha256sum -c -
  sudo install -m 0755 "$TMP/kubectl-argo-rollouts" /usr/local/bin/kubectl-argo-rollouts
  kubectl argo rollouts version --short || true
}

check_cluster
install_controller
if [ "$MODE" = "--plugin" ]; then install_plugin; fi
kubectl -n argo-rollouts get deploy,pods
echo "Controller installed. Rollouts exist only for services listed in the canary set of an environment (runbook section 11)."
