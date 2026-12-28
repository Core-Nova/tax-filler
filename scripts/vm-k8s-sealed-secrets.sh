#!/usr/bin/env bash
# Sealed Secrets (S13): installs the controller 0.41.2 (Helm chart sealed-secrets 2.22.0) and the kubeseal CLI, fetches the
# public certificate, and backs up or restores the sealing keys. Run by the owner; no test or CI job runs it against the
# real cluster, and nothing in the repository calls it. Guide: deploy/platform/sealed-secrets/README.md, runbook 5.6.
#   pnpm vm vm-k8s-sealed-secrets.sh                 namespace and controller (idempotent)
#   pnpm vm vm-k8s-sealed-secrets.sh --kubeseal      the kubeseal CLI into /usr/local/bin (pinned, SHA-256 checked)
#   pnpm vm vm-k8s-sealed-secrets.sh --cert          the controller's current public certificate into
#                                                    deploy/platform/sealed-secrets/pub-cert.pem (public, commit it)
#   pnpm vm vm-k8s-sealed-secrets.sh --backup FILE   every sealing key (PRIVATE) into FILE, outside the repository, mode 600
#   pnpm vm vm-k8s-sealed-secrets.sh --restore FILE  put backed-up keys back, then restart the controller so it loads them
# The SHA-256 pins below are empty until the owner has checked them against the release (README, "Pin the downloads");
# the download steps refuse to run without them. KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
S="$REPO/deploy/platform/sealed-secrets"
NS=sealed-secrets
NAME=sealed-secrets-controller
KEY_LABEL=sealedsecrets.bitnami.com/sealed-secrets-key
# shellcheck disable=SC1091 # tool downloads for amd64 and arm64
. "$REPO/scripts/lib/vm-tools.sh"
CHART_VERSION=2.22.0
CHART_SHA256="${CHART_SHA256:-}" # sealed-secrets-2.22.0.tgz, release helm-v2.22.0
KUBESEAL_VERSION=0.41.2
# sealed-secrets_0.41.2_checksums.txt of the release, amd64 and arm64
KUBESEAL_SHA256="${KUBESEAL_SHA256-$(by_arch 666b5db6788ad1dedb56e2d97064e1cc3779aa77bbd6f4b56b62beeb1941ed79 8a73c0b252f6c0e8752a7a749da51f55a6e99dc5603e3bd29ed3c00ff9e82db2)}"
MODE="${1:-install}"
FILE="${2:-}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

usage() {
  echo "usage: vm-k8s-sealed-secrets.sh [--kubeseal | --cert | --backup FILE | --restore FILE]" >&2
  exit 2
}

need_pin() { # name value
  [ -n "$2" ] && return 0
  echo "$1 is not pinned yet: check the SHA-256 against the release (deploy/platform/sealed-secrets/README.md) and set it" >&2
  exit 1
}

install_controller() {
  need_pin CHART_SHA256 "$CHART_SHA256"
  if ! kubectl get priorityclass taxfiller-platform >/dev/null 2>&1; then
    echo "PriorityClass taxfiller-platform is missing (deploy/platform/priorityclasses)" >&2
    exit 1
  fi
  ensure_helm
  kubectl apply -k "$S"
  curl -fsSL "https://github.com/bitnami-labs/sealed-secrets/releases/download/helm-v${CHART_VERSION}/sealed-secrets-${CHART_VERSION}.tgz" -o "$TMP/chart.tgz"
  echo "$CHART_SHA256  $TMP/chart.tgz" | sha256sum -c -
  helm upgrade --install sealed-secrets "$TMP/chart.tgz" -n "$NS" -f "$S/values.yaml" --wait --timeout 5m
  kubectl wait --for=condition=Established crd/sealedsecrets.bitnami.com --timeout=120s
  kubectl -n "$NS" get deploy,pods
  echo "Controller installed. Back up its key now: pnpm vm vm-k8s-sealed-secrets.sh --backup <file outside the repository>"
}

install_kubeseal() {
  need_pin KUBESEAL_SHA256 "$KUBESEAL_SHA256"
  curl -fsSL "https://github.com/bitnami-labs/sealed-secrets/releases/download/v${KUBESEAL_VERSION}/kubeseal-${KUBESEAL_VERSION}-linux-$(vm_arch).tar.gz" -o "$TMP/kubeseal.tgz"
  echo "$KUBESEAL_SHA256  $TMP/kubeseal.tgz" | sha256sum -c -
  tar -xzf "$TMP/kubeseal.tgz" -C "$TMP" kubeseal
  sudo install -m 0755 "$TMP/kubeseal" /usr/local/bin/kubeseal
  kubeseal --version
}

fetch_cert() {
  kubeseal --controller-namespace "$NS" --controller-name "$NAME" --fetch-cert >"$TMP/cert.pem"
  grep -q -- '-----BEGIN CERTIFICATE-----' "$TMP/cert.pem" || {
    echo "the controller returned no certificate" >&2
    exit 1
  }
  mv "$TMP/cert.pem" "$S/pub-cert.pem"
  echo "wrote deploy/platform/sealed-secrets/pub-cert.pem (public; commit it so sealing works offline)"
}

# A backup file must be outside the repository (it holds private keys) and must not exist yet.
check_backup_path() {
  local dir abs
  [ -n "$FILE" ] || usage
  dir="$(cd "$(dirname "$FILE")" && pwd)"
  abs="$dir/$(basename "$FILE")"
  case "$abs/" in "$(cd "$REPO" && pwd)"/*)
    echo "refused: $FILE is inside the repository; keep sealing keys outside it" >&2
    exit 1
    ;;
  esac
}

backup_keys() {
  check_backup_path
  [ ! -e "$FILE" ] || {
    echo "refused: $FILE exists; choose a new name (keep every backup)" >&2
    exit 1
  }
  (
    umask 077
    kubectl -n "$NS" get secret -l "$KEY_LABEL" -o yaml >"$FILE"
  )
  echo "backed up $(grep -c "$KEY_LABEL" "$FILE") key(s) to $FILE (mode 600). Move it to the password manager, then delete it here."
}

restore_keys() {
  check_backup_path
  grep -q "$KEY_LABEL" "$FILE" || {
    echo "refused: $FILE holds no sealing key" >&2
    exit 1
  }
  kubectl apply -k "$S"
  kubectl apply -f "$FILE"
  if kubectl -n "$NS" get deploy "$NAME" >/dev/null 2>&1; then
    kubectl -n "$NS" rollout restart "deploy/$NAME"
    kubectl -n "$NS" rollout status "deploy/$NAME" --timeout=120s
  fi
  echo "keys restored; existing SealedSecrets decrypt again once the controller runs"
}

case "$MODE" in
install) install_controller ;;
--kubeseal) install_kubeseal ;;
--cert) fetch_cert ;;
--backup) backup_keys ;;
--restore) restore_keys ;;
*) usage ;;
esac
