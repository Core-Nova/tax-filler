#!/usr/bin/env bash
# Makes or updates the image pull Secret `ghcr-pull` (S14) in the apps namespace of one environment, from the git-ignored
# deploy/platform/ghcr/ghcr-pull.env. Run by the owner; no test or CI job runs it against the real cluster.
#   pnpm vm vm-k8s-ghcr-pull-secret.sh <dev|staging|prod>
# Idempotent: run it again after changing the token. The token is never printed and never a process argument: builtins
# write it into a file of mode 600 that kubectl reads and that is deleted on exit. Guide: deploy/platform/ghcr/README.md.
# KUBECONFIG decides the cluster (default: the VM's k3s). GHCR_ENV_FILE points at another env file (tests).
set -euo pipefail
set +x # a caller's `bash -x` must not trace the token
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
ENV_FILE="${GHCR_ENV_FILE:-$REPO/deploy/platform/ghcr/ghcr-pull.env}"
SECRET=ghcr-pull
# shellcheck source=lib/env-file.sh
. "$REPO/scripts/lib/env-file.sh"

case "${1:-}" in
dev | staging | prod) NS="taxfiller-$1" ;;
*)
  echo "usage: vm-k8s-ghcr-pull-secret.sh <dev|staging|prod>" >&2
  exit 2
  ;;
esac

require_env_file "$ENV_FILE"
user="$(require_value "$ENV_FILE" GHCR_USER '^[A-Za-z0-9-]+$')"
token="$(require_value "$ENV_FILE" GHCR_PULL_TOKEN '^[A-Za-z0-9_]+$')"
case "$token" in github_pat_*)
  echo "GHCR_PULL_TOKEN is a fine-grained token; ghcr.io accepts only a classic token with the scope read:packages" >&2
  exit 1
  ;;
esac

if ! kubectl get namespace "$NS" >/dev/null 2>&1; then
  echo "namespace $NS does not exist yet: run vm-k8s-env-secrets.sh $1 first" >&2
  exit 1
fi

umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
auth="$(printf '%s:%s' "$user" "$token" | base64 | tr -d '\n')"
printf '{"auths":{"ghcr.io":{"auth":"%s"}}}\n' "$auth" >"$TMP/config.json"

# server-side apply: the client-side one would keep a second copy of the token in the last-applied annotation
kubectl -n "$NS" create secret generic "$SECRET" --type=kubernetes.io/dockerconfigjson \
  --from-file=.dockerconfigjson="$TMP/config.json" --dry-run=client -o yaml |
  kubectl apply --server-side --force-conflicts --field-manager=taxfiller-ghcr-pull -f - >/dev/null
echo "secret $NS/$SECRET applied (ghcr.io, user $user)"
