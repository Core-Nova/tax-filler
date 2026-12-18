#!/usr/bin/env bash
# P06a: checks the generated NATS server configs and runs a throwaway NATS with the per-service users, for the probes
# of each client (docs/operations/runbook.md 5.5).
#   vm-nats-auth-check.sh test     nats-server -t on deploy/k8s/base/data/nats/nats.conf (random passwords) and infra/nats/nats.conf
#   vm-nats-auth-check.sh start    NATS with infra/nats/nats.conf (development passwords) on port ${NATS_CHECK_PORT:-14222}
#   vm-nats-auth-check.sh logs     permission violations the server logged since start
#   vm-nats-auth-check.sh stop     removes it (and its data)
# Never touches the compose NATS (4222) or the cluster.
set -euo pipefail
REPO="${REPO:-$(cd "$(dirname "$0")/.." && pwd)}"
IMAGE=nats:2.10-alpine
NAME=taxfiller-nats-auth-check
PORT="${NATS_CHECK_PORT:-14222}"

password_env() { # one -e NATS_PASSWORD_<USER>=<random> per user the k8s config names
  grep -o '\$NATS_PASSWORD_[A-Z_]*' "$REPO/deploy/k8s/base/data/nats/nats.conf" | sort -u | while read -r v; do
    printf -- '-e %s=nats-%s ' "${v#\$}" "$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  done
}

case "${1:-}" in
  test)
    # shellcheck disable=SC2046 # one word per -e flag
    docker run --rm $(password_env) -v "$REPO/deploy/k8s/base/data/nats/nats.conf:/etc/nats/nats.conf:ro" \
      "$IMAGE" -t -c /etc/nats/nats.conf
    docker run --rm -v "$REPO/infra/nats/nats.conf:/etc/nats/nats.conf:ro" "$IMAGE" -t -c /etc/nats/nats.conf
    ;;
  start)
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    docker run -d --name "$NAME" -p "$PORT:4222" --tmpfs /data \
      -v "$REPO/infra/nats/nats.conf:/etc/nats/nats.conf:ro" "$IMAGE" -c /etc/nats/nats.conf >/dev/null
    for _ in $(seq 1 30); do
      docker logs "$NAME" 2>&1 | grep -q 'Server is ready' && { echo "nats ready on port $PORT"; exit 0; }
      sleep 1
    done
    docker logs "$NAME" >&2
    exit 1
    ;;
  logs)
    docker logs "$NAME" 2>&1 | grep -i 'violation' || echo "no violations logged"
    ;;
  stop)
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    echo "removed $NAME"
    ;;
  *)
    echo "usage: vm-nats-auth-check.sh test|start|logs|stop" >&2
    exit 2
    ;;
esac
