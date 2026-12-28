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
# shellcheck disable=SC1091 # tool downloads for amd64 and arm64
. "$REPO/scripts/lib/vm-tools.sh"
CHART_VERSION=2.44.1
CHART_SHA256=2bb1ec95c88266adf1ca9b532fcfbd5eddacf029cdf78c5c504f38a6741920ae # argo-rollouts-2.44.1.tgz
PLUGIN_VERSION=v1.11.0
# argo-rollouts-checksums.txt of the release, amd64 and arm64
PLUGIN_SHA256="$(by_arch 92df089d553c103842471212928b4f041619f0e6efbe86ebdf3f53298b6f41c6 e8eabd941bf3322368b94421afcfbedd4a1ea54330e242759a5d0ecc60892d7a)"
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
    echo "not enough disk space for the Argo Rollouts image, stopping" >&2
    exit 1
  fi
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
  curl -fsSL "https://github.com/argoproj/argo-rollouts/releases/download/${PLUGIN_VERSION}/kubectl-argo-rollouts-linux-$(vm_arch)" -o "$TMP/kubectl-argo-rollouts"
  echo "$PLUGIN_SHA256  $TMP/kubectl-argo-rollouts" | sha256sum -c -
  sudo install -m 0755 "$TMP/kubectl-argo-rollouts" /usr/local/bin/kubectl-argo-rollouts
  kubectl argo rollouts version --short || true
}

check_cluster
install_controller
if [ "$MODE" = "--plugin" ]; then install_plugin; fi
kubectl -n argo-rollouts get deploy,pods
echo "Controller installed. Rollouts exist only for services listed in the canary set of an environment (runbook section 11)."
