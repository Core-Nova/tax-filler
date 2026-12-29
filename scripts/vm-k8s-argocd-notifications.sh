#!/usr/bin/env bash
# Argo CD notifications as GitHub commit statuses (S21): the controller, its configuration and its Secret. Run by the owner;
# no test or CI job runs it against the real cluster, and nothing in the repository calls it. Off until this has run.
#   pnpm vm vm-k8s-argocd-notifications.sh            Secret, configuration and controller (idempotent)
#   pnpm vm vm-k8s-argocd-notifications.sh --remove   take all of it away again; Argo CD itself is not touched
# Read deploy/argocd/notifications/README.md first: a status reaches GitHub only when the synced commit exists there.
# The credentials (a GitHub App) come from the git-ignored deploy/argocd/notifications/notifications.env and are never
# printed or passed as arguments. KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
set +x
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
N="$REPO/deploy/argocd/notifications"
ENV_FILE="${NOTIFICATIONS_ENV_FILE:-$N/notifications.env}"
SECRET=argocd-notifications-secret
# shellcheck source=lib/env-file.sh
. "$REPO/scripts/lib/env-file.sh"
umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

install_notifications() {
  local key_file
  require_env_file "$ENV_FILE"
  require_value "$ENV_FILE" GITHUB_APP_ID '^[0-9]+$' >"$TMP/app_id"
  require_value "$ENV_FILE" GITHUB_APP_INSTALLATION_ID '^[0-9]+$' >"$TMP/installation_id"
  key_file="$(require_value "$ENV_FILE" GITHUB_APP_PRIVATE_KEY_FILE '^/')"
  check_private_key "$key_file"
  kubectl -n argocd get deployment argocd-server >/dev/null || {
    echo "Argo CD is not installed (scripts/vm-k8s-argocd.sh)" >&2
    exit 1
  }
  kubectl -n argocd create secret generic "$SECRET" \
    --from-file=github-appID="$TMP/app_id" \
    --from-file=github-installationID="$TMP/installation_id" \
    --from-file=github-privateKey="$key_file" --dry-run=client -o yaml |
    kubectl apply --server-side --force-conflicts --field-manager=taxfiller-notifications -f - >/dev/null
  echo "secret argocd/$SECRET applied"
  kubectl apply -k "$N"
  kubectl -n argocd rollout restart deploy/argocd-notifications-controller
  kubectl -n argocd rollout status deploy/argocd-notifications-controller --timeout=300s
  echo "On. The Applications ask for a status once deploy/argocd/apps is applied: kubectl apply -k deploy/argocd/apps"
}

case "${1:-install}" in
install) install_notifications ;;
--remove)
  kubectl delete -k "$N" --ignore-not-found
  kubectl -n argocd delete secret "$SECRET" --ignore-not-found
  ;;
*)
  echo "usage: vm-k8s-argocd-notifications.sh [--remove]" >&2
  exit 2
  ;;
esac
