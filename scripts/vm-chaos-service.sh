#!/usr/bin/env bash
# Q09 chaos: takes one application Deployment of the local-vm environment down (scale 0) and brings it back.
# Run (any OS; see scripts/lib/linux-host.mjs):
#   pnpm vm vm-chaos-service.sh down <deployment>      e.g. document-service, insights-service, document-worker-bg
#   pnpm vm vm-chaos-service.sh up <deployment>        back to the replica count recorded by `down`
#   pnpm vm vm-chaos-service.sh status <deployment>
#   pnpm vm vm-chaos-service.sh restore-all            every Deployment this script took down and did not restore
# Only the local-vm namespace `taxfiller` is accepted (CHAOS_NAMESPACE may name another local namespace, never prod).
# The replica count is kept in packages/e2e/chaos-results/state/<deployment>.replicas, so `up` after a crashed run
# still restores the right number. Exit: 0 done, 1 failed, 2 refused or bad usage, 4 no such Deployment.
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
NS="${CHAOS_NAMESPACE:-taxfiller}"
STATE="$REPO/packages/e2e/chaos-results/state"
TIMEOUT="${CHAOS_TIMEOUT:-300s}"
mkdir -p "$STATE"

case "$NS" in
taxfiller | taxfiller-dev) ;;
*)
  echo "refused: namespace $NS is not a chaos target (taxfiller, taxfiller-dev)" >&2
  exit 2
  ;;
esac

say() { echo "$(date -u +%FT%TZ) chaos-service: $*"; }

replicas_of() { kubectl -n "$NS" get deploy "$1" -o jsonpath='{.spec.replicas}'; }

down() {
  local d="$1" n ready
  n="$(replicas_of "$d" 2>/dev/null)" || {
    say "no Deployment $d in $NS"
    exit 4
  }
  if [ "${n:-0}" = "0" ]; then
    say "$d is already at 0 (nothing recorded, nothing to restore)"
    return 0
  fi
  # "replicas ready": a Deployment that was not serving before (no image, crash loop) is not waited for after `up`
  ready="$(kubectl -n "$NS" get deploy "$d" -o jsonpath='{.status.readyReplicas}')"
  [ -f "$STATE/$d.replicas" ] || echo "$n ${ready:-0}" >"$STATE/$d.replicas"
  kubectl -n "$NS" scale "deploy/$d" --replicas=0 >/dev/null
  kubectl -n "$NS" wait --for=delete pod -l "app=$d" --timeout=120s >/dev/null 2>&1 || true
  say "$d scaled from $n to 0"
}

up() {
  local d="$1" n=1 ready=1
  [ -f "$STATE/$d.replicas" ] && read -r n ready <"$STATE/$d.replicas"
  kubectl -n "$NS" scale "deploy/$d" --replicas="$n" >/dev/null
  if [ "${ready:-1}" = "0" ]; then
    rm -f "$STATE/$d.replicas"
    say "$d back at $n (it had no ready replica before the fault either, so not waited for)"
    return 0
  fi
  if kubectl -n "$NS" rollout status "deploy/$d" --timeout="$TIMEOUT" >/dev/null; then
    rm -f "$STATE/$d.replicas"
    say "$d back at $n and ready"
  else
    say "FAILED: $d did not become ready within $TIMEOUT (state file kept)"
    exit 1
  fi
}

restore_all() {
  local f d rc=0
  for f in "$STATE"/*.replicas; do
    [ -e "$f" ] || continue
    d="$(basename "$f" .replicas)"
    (up "$d") || rc=1
  done
  [ "$rc" = 0 ] && say "nothing left down"
  return "$rc"
}

cmd="${1:-}"
case "$cmd" in
down | up | status)
  [ -n "${2:-}" ] || {
    echo "usage: vm-chaos-service.sh $cmd <deployment>" >&2
    exit 2
  }
  case "$cmd" in
  down) down "$2" ;;
  up) up "$2" ;;
  status) kubectl -n "$NS" get deploy "$2" --no-headers ;;
  esac
  ;;
restore-all) restore_all ;;
*)
  echo "usage: vm-chaos-service.sh down|up|status <deployment> | restore-all" >&2
  exit 2
  ;;
esac
