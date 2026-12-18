#!/usr/bin/env bash
# Installs Uptime Kuma (OP02): uptime checks and the public status page (deploy/platform/uptime-kuma). Idempotent. Run
# by the owner; no test or CI job runs it against the real cluster, and nothing in the repository calls it.
#   pnpm vm vm-k8s-uptime.sh                  install, create the account, load the monitors, then expose the ingresses
#   pnpm vm vm-k8s-uptime.sh --monitors-only  only load monitors.json and the status page (after editing it)
# Order matters: the first visitor of a fresh Uptime Kuma creates the admin account, so the Ingresses are applied only
# after this script has created it (through a port forward). The generated login is in the git-ignored
# deploy/platform/uptime-kuma/uptime-kuma-admin.env (mode 600); it is never printed.
# Before the first run: `pnpm vm vm-uptime-check.sh` (offline checks) and `pnpm k8s:mem` (the pod asks for 128 Mi).
# KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
U="$REPO/deploy/platform/uptime-kuma"
CA="${CA:-$REPO/deploy/k8s/local-ca.crt}"
ENV_FILE="$U/uptime-kuma-admin.env"
MIN_FREE_GB="${MIN_FREE_GB:-3}"
NODE_IMAGE="${NODE_IMAGE:-docker.io/library/node:22.12.0-alpine}"
SOCKETIO_CLIENT_VERSION=4.8.1
LOCAL_PORT="${LOCAL_PORT:-13001}"
PF_PID=""
trap '[ -z "$PF_PID" ] || kill "$PF_PID" 2>/dev/null || true' EXIT

# Runs the loader in a throw-away Node container; socket.io-client is installed inside it (nothing in the repo changes).
run_loader() {
  docker run --rm --network host --env-file "$ENV_FILE" \
    -e "KUMA_URL=http://127.0.0.1:${LOCAL_PORT}" -e KUMA_CLIENT_DIR=/tmp/client \
    -v "$U:/work:ro" -w /work "$NODE_IMAGE" \
    sh -c 'mkdir -p /tmp/client && npm install --prefix /tmp/client --no-audit --no-fund --loglevel=error "socket.io-client@'"$SOCKETIO_CLIENT_VERSION"'" && node load-monitors.mjs "$@"' sh "$@"
}

make_admin_env() {
  [ -f "$ENV_FILE" ] && return 0
  umask 077
  printf 'KUMA_USER=status-admin\nKUMA_PASSWORD=%s\n' "$(openssl rand -base64 24 | tr -d '/+=\n')" >"$ENV_FILE"
  echo "created $ENV_FILE (git-ignored)"
}

check_cluster() {
  if ! kubectl get priorityclass taxfiller-platform >/dev/null 2>&1; then
    echo "PriorityClass taxfiller-platform is missing (deploy/platform/priorityclasses)" >&2
    exit 1
  fi
  if ! kubectl get clusterissuer taxfiller-ca >/dev/null 2>&1; then
    echo "ClusterIssuer taxfiller-ca is missing (pnpm k8s:up installs cert-manager and the local CA)" >&2
    exit 1
  fi
  if [ ! -f "$CA" ]; then
    echo "local CA certificate not found: $CA" >&2
    exit 1
  fi
}

install_workload() {
  local free_c
  free_c="$(df -BG --output=avail "$REPO" | tail -1 | tr -dc '0-9')"
  echo "free on the repository disk: ${free_c} GB"
  if ! kubectl get ns uptime-kuma >/dev/null 2>&1 && [ "$((free_c - 1))" -lt "$MIN_FREE_GB" ]; then
    echo "not enough disk space on C: for the Uptime Kuma volume and image, stopping" >&2
    exit 1
  fi
  kubectl apply -f "$U/namespace.yaml"
  kubectl -n uptime-kuma create configmap local-ca --from-file=local-ca.crt="$CA" --dry-run=client -o yaml | kubectl apply -f -
  kubectl apply -k "$U"
}

# The monitors call https://<host>/..., and *.taxfiller.localhost does not resolve inside a pod: point every monitored
# host at the cluster IP of ingress-nginx (the pod then reaches the real Ingress, TLS and routing included).
set_host_aliases() {
  local ip hosts patch
  ip="$(kubectl -n ingress-nginx get svc ingress-nginx-controller -o jsonpath='{.spec.clusterIP}')"
  hosts="$(run_loader --print-hosts)"
  patch="$(printf '%s\n' "$hosts" | python3 -c '
import json, sys
ip = sys.argv[1]
names = [h.strip() for h in sys.stdin if h.strip()]
print(json.dumps({"spec": {"template": {"spec": {"hostAliases": [{"ip": ip, "hostnames": names}]}}}}))' "$ip")"
  kubectl -n uptime-kuma patch deployment uptime-kuma --type merge -p "$patch"
}

load_monitors() {
  make_admin_env
  kubectl -n uptime-kuma rollout status deploy/uptime-kuma --timeout=400s
  kubectl -n uptime-kuma port-forward svc/uptime-kuma "${LOCAL_PORT}:80" >/dev/null 2>&1 &
  PF_PID=$!
  for _ in $(seq 1 30); do
    curl -fsS -o /dev/null "http://127.0.0.1:${LOCAL_PORT}/" && break
    sleep 1
  done
  run_loader --setup
  run_loader --sync
}

if [ "${1:-}" = "--monitors-only" ]; then
  load_monitors
  exit 0
fi
check_cluster
make_admin_env
install_workload
set_host_aliases
load_monitors
kubectl apply -k "$U/ingress"
kubectl -n uptime-kuma wait --for=condition=Ready certificate/uptime-kuma-tls --timeout=120s
echo "Status page: https://status.taxfiller.localhost"
echo "Admin UI:    https://status-admin.taxfiller.localhost  (login in $ENV_FILE; allow list as the admin panel)"
echo "Add the two hosts to the Windows hosts file only if your resolver does not map *.localhost to 127.0.0.1"
