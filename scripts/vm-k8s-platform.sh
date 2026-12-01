#!/usr/bin/env bash
# Applies the small platform pieces that are not part of Argo CD's work: the PriorityClasses and
# Headlamp (https://headlamp.taxfiller.localhost). Gitea and Argo CD have their own scripts
# (vm-k8s-gitea.sh, vm-k8s-argocd.sh). Idempotent; refuses to pull images when drive C: would drop
# under MIN_FREE_GB (default 3) afterwards.
#   pnpm vm vm-k8s-platform.sh
set -euo pipefail
export KUBECONFIG="$HOME/.kube/config"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
MIN_FREE_GB="${MIN_FREE_GB:-3}"

free_c="$(df -BG --output=avail "$REPO" | tail -1 | tr -dc '0-9')"
echo "free on the repository disk: ${free_c} GB"
kubectl apply -k "$REPO/deploy/platform/priorityclasses"
if ! kubectl get ns headlamp >/dev/null 2>&1 && [ "$((free_c - 1))" -lt "$MIN_FREE_GB" ]; then
  echo "not enough disk space on C: for the Headlamp image, stopping" >&2
  exit 1
fi
kubectl apply -k "$REPO/deploy/platform/headlamp"
kubectl -n headlamp rollout status deploy/headlamp --timeout=400s
kubectl -n headlamp wait --for=condition=Ready certificate/headlamp-tls --timeout=120s
echo "Headlamp: https://headlamp.taxfiller.localhost  (token: kubectl -n headlamp create token headlamp-view)"
