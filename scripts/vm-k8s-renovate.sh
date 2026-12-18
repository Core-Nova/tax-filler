#!/usr/bin/env bash
# Installs the self-hosted Renovate (OP06): namespace, the CronJob (suspended) and the Secret `renovate`, made from the
# git-ignored deploy/platform/renovate/renovate.env. Idempotent. Run by the owner; no test or CI job runs it against the
# real cluster, and nothing in the repository calls it. It creates no account and no token, and it does not run Renovate.
#   pnpm vm vm-k8s-renovate.sh                 apply the manifests and the Secret; the CronJob stays suspended
#   pnpm vm vm-k8s-renovate.sh --enable        also un-suspend the weekly CronJob
#   pnpm vm vm-k8s-renovate.sh --run-once      start one Job now from the CronJob and follow its log
# Before the first run: the bot account and its token (deploy/platform/renovate/README.md), `pnpm vm vm-uptime-check.sh`
# (offline checks). KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
R="$REPO/deploy/platform/renovate"
ENV_FILE="$R/renovate.env"

if ! kubectl get priorityclass taxfiller-platform >/dev/null 2>&1; then
  echo "PriorityClass taxfiller-platform is missing (deploy/platform/priorityclasses)" >&2
  exit 1
fi
if [ ! -f "$ENV_FILE" ]; then
  echo "missing $ENV_FILE: copy renovate.env.example and fill in the Gitea token (README.md, 'Bot account and token')" >&2
  exit 1
fi
# shellcheck disable=SC1090
token="$(set -a && . "$ENV_FILE" && printf '%s' "${RENOVATE_TOKEN:-}")"
if [ -z "$token" ]; then
  echo "RENOVATE_TOKEN is empty in $ENV_FILE" >&2
  exit 1
fi

kubectl apply -f "$R/namespace.yaml"
# only the keys that have a value go into the Secret; the values are never printed
args=(--from-literal="RENOVATE_TOKEN=$token")
# shellcheck disable=SC1090
github_token="$(set -a && . "$ENV_FILE" && printf '%s' "${RENOVATE_GITHUB_COM_TOKEN:-}")"
if [ -n "$github_token" ]; then
  args+=(--from-literal="RENOVATE_GITHUB_COM_TOKEN=$github_token")
fi
kubectl -n renovate create secret generic renovate "${args[@]}" --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -k "$R"

if [ "${1:-}" = "--enable" ]; then
  kubectl -n renovate patch cronjob renovate --type merge -p '{"spec":{"suspend":false}}'
  echo "CronJob renovate enabled (Monday 03:00 Europe/Sofia)"
fi
if [ "${1:-}" = "--run-once" ]; then
  job="renovate-manual-$(date +%Y%m%d%H%M%S)"
  kubectl -n renovate create job "$job" --from=cronjob/renovate
  kubectl -n renovate wait --for=condition=Ready pod -l "job-name=$job" --timeout=300s || true
  kubectl -n renovate logs -f "job/$job"
fi
kubectl -n renovate get cronjob renovate
