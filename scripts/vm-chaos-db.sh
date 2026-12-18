#!/usr/bin/env bash
# Q09 chaos: a slow (or stalled) PostgreSQL in the local-vm environment, with tc netem inside the database pod's network
# namespace. The pod image needs no tools and no capability: the VM is the k3s node, so `nsenter` from the host enters
# the pod's namespace and sets a qdisc on its eth0, which delays everything the database sends (every query answer).
# Run (any OS; see scripts/lib/linux-host.mjs):
#   pnpm vm vm-chaos-db.sh slow        delay every packet leaving the database by CHAOS_DB_DELAY_MS (default 1500)
#   pnpm vm vm-chaos-db.sh stall       drop everything the database sends (connections hang until their timeouts)
#   pnpm vm vm-chaos-db.sh restore     remove the qdisc (also done by a restart of the pod)
#   pnpm vm vm-chaos-db.sh status
#   pnpm vm vm-chaos-db.sh check       can this host do it (tc, sch_netem, nsenter, crictl)? exit 0 yes, 3 no
# Target: pod postgres-0 of namespace taxfiller-data (CHAOS_DATA_NAMESPACE, CHAOS_DB_POD). Nothing else is touched and
# no data is changed. Exit: 0 done, 1 failed, 2 refused or bad usage, 3 this host cannot inject latency.
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
NS="${CHAOS_DATA_NAMESPACE:-taxfiller-data}"
POD="${CHAOS_DB_POD:-postgres-0}"
DELAY="${CHAOS_DB_DELAY_MS:-1500}"
STATE="$REPO/packages/e2e/chaos-results/state"
mkdir -p "$STATE"

case "$NS" in
taxfiller-data | taxfiller-dev-data) ;;
*)
  echo "refused: namespace $NS is not a chaos target (taxfiller-data, taxfiller-dev-data)" >&2
  exit 2
  ;;
esac
[[ "$DELAY" =~ ^[0-9]{1,5}$ ]] || {
  echo "CHAOS_DB_DELAY_MS must be a number of milliseconds" >&2
  exit 2
}

say() { echo "$(date -u +%FT%TZ) chaos-db: $*"; }

need() {
  command -v "$1" >/dev/null 2>&1 || {
    say "missing tool on this host: $1 ($2)"
    exit 3
  }
}

preflight() {
  need tc "apt install iproute2"
  need nsenter "util-linux"
  need kubectl "k3s"
  sudo -n true 2>/dev/null || {
    say "passwordless sudo is needed"
    exit 3
  }
  if ! sudo modprobe sch_netem 2>/dev/null && ! grep -qs sch_netem /proc/modules /lib/modules/"$(uname -r)"/modules.builtin; then
    say "kernel module sch_netem is not available (the WSL kernel may lack it); use the service and worker faults only"
    exit 3
  fi
}

crictl() { sudo k3s crictl "$@"; }

pod_pid() {
  local cid pid
  cid="$(kubectl -n "$NS" get pod "$POD" -o jsonpath='{.status.containerStatuses[0].containerID}')" || return 1
  cid="${cid#containerd://}"
  [ -n "$cid" ] || {
    say "pod $POD has no running container"
    return 1
  }
  pid="$(crictl inspect --output go-template --template '{{.info.pid}}' "$cid")"
  [[ "$pid" =~ ^[0-9]+$ ]] || {
    say "no process id for container of $POD"
    return 1
  }
  echo "$pid"
}

inpod() {
  local pid
  pid="$(pod_pid)"
  sudo nsenter -t "$pid" -n "$@"
}

apply() {
  preflight
  case "$1" in
  slow) inpod tc qdisc replace dev eth0 root netem delay "${DELAY}ms" ;;
  stall) inpod tc qdisc replace dev eth0 root netem loss 100% ;;
  esac
  echo "$1" >"$STATE/db.netem"
  say "$POD: $1 injected (delay setting ${DELAY} ms, used by slow only)"
}

restore() {
  # a restarted pod has a fresh namespace without the qdisc, so a failing delete is not an error
  if command -v tc >/dev/null 2>&1 && [ -f "$STATE/db.netem" ]; then
    inpod tc qdisc del dev eth0 root 2>/dev/null || true
  fi
  rm -f "$STATE/db.netem"
  say "$POD: network back to normal"
}

case "${1:-}" in
slow | stall) apply "$1" ;;
restore) restore ;;
status) inpod tc qdisc show dev eth0 ;;
check)
  preflight
  pod_pid >/dev/null
  say "this host can inject latency into $POD"
  ;;
*)
  echo "usage: vm-chaos-db.sh slow|stall|restore|status|check" >&2
  exit 2
  ;;
esac
