#!/usr/bin/env bash
# Self-hosted GitHub Actions runner in the cluster (S16): actions-runner-controller 0.15.1 and the scale set `taxfiller-vm`
# (ephemeral pods, one at a time, no privileged container). Run by the owner; no test or CI job runs it against the real
# cluster, and nothing in the repository calls it. Guide: deploy/platform/actions-runner/README.md, runbook 8.6.
#   pnpm vm vm-k8s-actions-runner.sh --image    build the runner image and push it to localhost:5000
#   pnpm vm vm-k8s-actions-runner.sh            namespaces, policies, Secret, controller and scale set (idempotent)
#   pnpm vm vm-k8s-actions-runner.sh --remove   scale set, controller and namespaces (the CRDs stay)
# The credentials (a GitHub App) come from the git-ignored deploy/platform/actions-runner/arc-app.env and are never printed
# or passed as arguments. KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
set +x
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
A="$REPO/deploy/platform/actions-runner"
ENV_FILE="${ARC_ENV_FILE:-$A/arc-app.env}"
CA_FILE="$REPO/deploy/k8s/local-ca.crt"
IMAGE=localhost:5000/taxfiller/vm-runner
IMAGE_TAG=1 # the same tag as in runner-values.yaml; raise both together
CHARTS=oci://ghcr.io/actions/actions-runner-controller-charts
CHART_VERSION=0.15.1
# SHA-256 of the two chart archives: the layer digests in the manifests ghcr.io serves for 0.15.1 (read 2026-12-29)
CONTROLLER_SHA256="${CONTROLLER_SHA256-248807b8ff55fd1a5cc7bb5250558092a162637cfb875ba041eddeeaa51cd747}"
SCALE_SET_SHA256="${SCALE_SET_SHA256-233b3c53a7c5ebe91f24ca87736f4b76caf1ae2079482a1d036da828cbe247b1}"
# shellcheck disable=SC1091 # tool downloads for amd64 and arm64
. "$REPO/scripts/lib/vm-tools.sh"
# shellcheck source=lib/env-file.sh
. "$REPO/scripts/lib/env-file.sh"
umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

need_pin() { # name value
  [ -n "$2" ] && return 0
  echo "$1 is not pinned: take the SHA-256 from the official release (deploy/platform/actions-runner/README.md) and set it" >&2
  exit 1
}

build_image() {
  docker build -t "$IMAGE:$IMAGE_TAG" "$A"
  docker push "$IMAGE:$IMAGE_TAG"
}

fetch_chart() { # chart sha256
  helm pull "$CHARTS/$1" --version "$CHART_VERSION" -d "$TMP"
  echo "$2  $TMP/$1-$CHART_VERSION.tgz" | sha256sum -c --quiet - || {
    echo "checksum mismatch for the chart $1 $CHART_VERSION" >&2
    exit 1
  }
}

apply_secret() {
  local key_file
  require_env_file "$ENV_FILE"
  require_value "$ENV_FILE" ARC_APP_ID '^[A-Za-z0-9.]+$' >"$TMP/app_id"
  require_value "$ENV_FILE" ARC_APP_INSTALLATION_ID '^[0-9]+$' >"$TMP/installation_id"
  key_file="$(require_value "$ENV_FILE" ARC_APP_PRIVATE_KEY_FILE '^/')"
  check_private_key "$key_file"
  kubectl -n arc-runners create secret generic arc-github-app \
    --from-file=github_app_id="$TMP/app_id" \
    --from-file=github_app_installation_id="$TMP/installation_id" \
    --from-file=github_app_private_key="$key_file" --dry-run=client -o yaml |
    kubectl apply --server-side --force-conflicts --field-manager=taxfiller-arc -f - >/dev/null
  echo "secret arc-runners/arc-github-app applied"
}

check_prerequisites() {
  need_pin CONTROLLER_SHA256 "$CONTROLLER_SHA256"
  need_pin SCALE_SET_SHA256 "$SCALE_SET_SHA256"
  require_env_file "$ENV_FILE"
  [ -f "$CA_FILE" ] || {
    echo "missing $CA_FILE (made by vm-k8s-data.sh)" >&2
    exit 1
  }
  curl -fsS -o /dev/null "http://localhost:5000/v2/taxfiller/vm-runner/manifests/$IMAGE_TAG" \
    -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json' || {
    echo "the image $IMAGE:$IMAGE_TAG is not in the local registry: run vm-k8s-actions-runner.sh --image first" >&2
    exit 1
  }
  kubectl get priorityclass taxfiller-platform taxfiller-dev >/dev/null
}

install_runner() {
  local env
  check_prerequisites
  ensure_helm
  fetch_chart gha-runner-scale-set-controller "$CONTROLLER_SHA256"
  fetch_chart gha-runner-scale-set "$SCALE_SET_SHA256"
  kubectl apply -k "$A"
  apply_secret
  kubectl -n arc-runners create configmap taxfiller-local-ca --from-file=local-ca.crt="$CA_FILE" --dry-run=client -o yaml |
    kubectl apply -f -
  for env in dev staging; do
    if kubectl get namespace "taxfiller-$env-data" >/dev/null 2>&1; then
      kubectl apply -f "$A/mailpit-access/$env.yaml"
    else
      echo "namespace taxfiller-$env-data is missing: run this script again once $env exists (Mailpit access)" >&2
    fi
  done
  helm upgrade --install arc-controller "$TMP/gha-runner-scale-set-controller-$CHART_VERSION.tgz" -n arc-system \
    -f "$A/controller-values.yaml" --wait --timeout 5m
  helm upgrade --install taxfiller-vm "$TMP/gha-runner-scale-set-$CHART_VERSION.tgz" -n arc-runners \
    -f "$A/runner-values.yaml" --wait --timeout 5m
  kubectl -n arc-system get pods
  echo "Installed. GitHub: repository Settings, Actions, Runners must list the scale set taxfiller-vm."
}

# The scale set goes first: the controller has to be there to unregister it from GitHub and clear its finalizers.
remove_runner() {
  local left
  helm uninstall taxfiller-vm -n arc-runners --ignore-not-found --wait --timeout 5m
  for _ in $(seq 1 60); do
    left="$(kubectl -n arc-runners get autoscalingrunnersets.actions.github.com -o name 2>/dev/null || true)"
    [ -z "$left" ] && break
    sleep 3
  done
  [ -z "$left" ] || {
    echo "the scale set is still being removed ($left); the controller stays until it is gone, run --remove again" >&2
    exit 1
  }
  helm uninstall arc-controller -n arc-system --ignore-not-found --wait --timeout 5m
  kubectl delete -f "$A/mailpit-access" --ignore-not-found
  kubectl delete -k "$A" --ignore-not-found
  echo "removed; the CRDs of actions.github.com stay. Uninstall or delete the GitHub App on GitHub as well."
}

case "${1:-install}" in
install) install_runner ;;
--image) build_image ;;
--remove) remove_runner ;;
*)
  echo "usage: vm-k8s-actions-runner.sh [--image | --remove]" >&2
  exit 2
  ;;
esac
