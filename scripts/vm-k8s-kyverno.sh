#!/usr/bin/env bash
# Installs Kyverno 1.20.0 (Helm chart 3.10.0, pinned by SHA-256) into the cluster and applies the policies of
# deploy/platform/kyverno (Y11). Idempotent. Run by the owner; no test or CI job runs it against the real cluster.
#   pnpm vm vm-k8s-kyverno.sh
# KUBECONFIG decides the cluster (default: the VM's k3s). `--policies-only` skips the install and applies the policies.
# The policies are Audit in dev and local-vm and Deny in staging and prod, per namespace (the generator decides),
# so applying them to the cluster that runs prod starts refusing non-compliant pods there at once: run
# `pnpm vm vm-kyverno-check.sh` first (manifests against policies, no cluster needed).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
K="$REPO/deploy/platform/kyverno"
MIN_FREE_GB="${MIN_FREE_GB:-3}"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
HELM_SHA256="${HELM_SHA256:-6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656}" # helm-v4.3.3-linux-amd64.tar.gz
CHART_VERSION=3.10.0
CHART_SHA256=55961392dc0821eb367323f0e9585c061dd4407ef7ada921bd56ea1642c2a301 # kyverno-3.10.0.tgz
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [ "${1:-}" != "--policies-only" ]; then
  free_c="$(df -BG --output=avail "$REPO" | tail -1 | tr -dc '0-9')"
  echo "free on the repository disk: ${free_c} GB"
  if ! kubectl get ns kyverno >/dev/null 2>&1 && [ "$((free_c - 1))" -lt "$MIN_FREE_GB" ]; then
    echo "not enough disk space on C: for the Kyverno images, stopping" >&2
    exit 1
  fi
  if ! command -v helm >/dev/null 2>&1; then
    curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-amd64.tar.gz" -o "$TMP/helm.tgz"
    echo "$HELM_SHA256  $TMP/helm.tgz" | sha256sum -c -
    tar -xzf "$TMP/helm.tgz" -C "$TMP" linux-amd64/helm
    sudo install -m 0755 "$TMP/linux-amd64/helm" /usr/local/bin/helm
  fi
  curl -fsSL "https://kyverno.github.io/kyverno/kyverno-${CHART_VERSION}.tgz" -o "$TMP/kyverno.tgz"
  echo "$CHART_SHA256  $TMP/kyverno.tgz" | sha256sum -c -
  helm upgrade --install kyverno "$TMP/kyverno.tgz" -n kyverno --create-namespace -f "$K/values.yaml" --wait --timeout 8m
  kubectl wait --for=condition=Established crd/validatingpolicies.policies.kyverno.io \
    crd/imagevalidatingpolicies.policies.kyverno.io crd/policyexceptions.policies.kyverno.io --timeout=120s
fi

kubectl apply -k "$K"
kubectl get validatingpolicies,imagevalidatingpolicies
echo "violations: kubectl get policyreport -A"
