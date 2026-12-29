#!/usr/bin/env bash
# Pull-through cache for ghcr.io (S14): a second registry container, `taxfiller-ghcr-proxy` on localhost:5001. The local
# registry on localhost:5000 is not touched and stays pushable (a registry in proxy mode refuses every push, so the two
# cannot be one). Run by the owner; nothing in the repository calls it. Guide: deploy/platform/ghcr/README.md.
#   pnpm vm vm-ghcr-proxy.sh up           start or update the cache container (idempotent; does not change k3s)
#   pnpm vm vm-ghcr-proxy.sh mirror-on    let k3s pull ghcr.io images through the cache (registries.yaml, restarts k3s)
#   pnpm vm vm-ghcr-proxy.sh mirror-off   back to pulling from ghcr.io directly (restarts k3s)
#   pnpm vm vm-ghcr-proxy.sh status       container, cached repositories, mirror on or off
#   pnpm vm vm-ghcr-proxy.sh down         remove the container (refused while the mirror is on); the cached layers stay
# The credentials come from the git-ignored deploy/platform/ghcr/ghcr-pull.env and go into a root-only file, not into
# arguments or the container's environment (`docker inspect` shows both).
set -euo pipefail
set +x # a caller's `bash -x` must not trace the token
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
ENV_FILE="${GHCR_ENV_FILE:-$REPO/deploy/platform/ghcr/ghcr-pull.env}"
TEMPLATE="$REPO/deploy/platform/ghcr/proxy-config.yml.tpl"
REGISTRIES="${K3S_REGISTRIES:-/etc/rancher/k3s/registries.yaml}"
CONF_DIR="${GHCR_PROXY_CONF_DIR:-/etc/taxfiller/ghcr-proxy}"
NAME=taxfiller-ghcr-proxy
VOLUME=taxfiller-ghcr-proxy
# registry 3.1.5, the index digest: amd64 and arm64
IMAGE=registry:3.1.5@sha256:b16f50434f3fc0f545c4b340b166b0d80f229c027859729bff1407396d006586
# shellcheck source=lib/env-file.sh
. "$REPO/scripts/lib/env-file.sh"
# shellcheck source=lib/k3s-registries.sh
. "$REPO/scripts/lib/k3s-registries.sh"
URL="http://localhost:$GHCR_PROXY_PORT"

answers() { curl -fsS -o /dev/null "$URL/v2/" 2>/dev/null; }

write_config() {
  local user token secret text
  require_env_file "$ENV_FILE"
  user="$(require_value "$ENV_FILE" GHCR_USER '^[A-Za-z0-9-]+$')"
  token="$(require_value "$ENV_FILE" GHCR_PULL_TOKEN '^[A-Za-z0-9_]+$')"
  secret="$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
  text="$(tr -d '\r' <"$TEMPLATE")"
  text="${text//@USER@/$user}"
  text="${text//@TOKEN@/$token}"
  text="${text//@HTTP_SECRET@/$secret}"
  sudo install -d -m 0700 "$CONF_DIR"
  sudo install -m 0600 /dev/null "$CONF_DIR/config.yml"
  printf '%s\n' "$text" | sudo tee "$CONF_DIR/config.yml" >/dev/null
}

up() {
  write_config
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  # loopback only: the cache serves private images to whoever can reach it, without asking for a password
  docker run -d --name "$NAME" --restart=always -p "127.0.0.1:$GHCR_PROXY_PORT:5000" --memory 256m \
    -v "$CONF_DIR/config.yml:/etc/distribution/config.yml:ro" -v "$VOLUME:/var/lib/registry" "$IMAGE" >/dev/null
  for _ in $(seq 1 30); do
    answers && break
    sleep 1
  done
  answers || {
    echo "the cache does not answer on $URL; see: docker logs $NAME" >&2
    exit 1
  }
  echo "cache for ghcr.io on $URL; k3s uses it only after: vm-ghcr-proxy.sh mirror-on"
}

# Writes registries.yaml (mode: "ghcr" or empty) and restarts k3s only when the file changed; running pods keep running.
set_mirror() {
  local tmp
  tmp="$(mktemp)"
  registries_yaml "$1" >"$tmp"
  if sudo cmp -s "$tmp" "$REGISTRIES"; then
    echo "$REGISTRIES already has this setting"
  else
    sudo install -m 0644 "$tmp" "$REGISTRIES"
    sudo systemctl restart k3s
    echo "wrote $REGISTRIES and restarted k3s"
  fi
  rm -f "$tmp"
}

status() {
  docker ps -a --filter "name=^$NAME\$" --format '{{.Names}} {{.Image}} {{.Status}}'
  if answers; then curl -fsS "$URL/v2/_catalog"; else echo "no answer on $URL"; fi
  if has_ghcr_mirror "$REGISTRIES"; then echo "k3s mirror: on"; else echo "k3s mirror: off"; fi
}

case "${1:-}" in
up) up ;;
mirror-on)
  answers || {
    echo "the cache does not answer on $URL: run vm-ghcr-proxy.sh up first" >&2
    exit 1
  }
  set_mirror ghcr
  ;;
mirror-off) set_mirror "" ;;
status) status ;;
down)
  if has_ghcr_mirror "$REGISTRIES"; then
    echo "k3s still pulls through the cache: run vm-ghcr-proxy.sh mirror-off first" >&2
    exit 1
  fi
  docker rm -f "$NAME" >/dev/null
  echo "removed $NAME; cached layers stay in the Docker volume $VOLUME, credentials in $CONF_DIR"
  ;;
*)
  echo "usage: vm-ghcr-proxy.sh up|mirror-on|mirror-off|status|down" >&2
  exit 2
  ;;
esac
