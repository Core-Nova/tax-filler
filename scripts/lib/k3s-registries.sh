#!/usr/bin/env bash
# The k3s registry configuration, in one place (S14). Sourced by vm-k8s-install.sh and vm-ghcr-proxy.sh, not run.
#   registries_yaml          the local registry only (localhost:5000, pushable)
#   registries_yaml ghcr     the same plus ghcr.io through the pull-through cache on localhost:5001
#   has_ghcr_mirror FILE     true when FILE already sends ghcr.io through the cache
# containerd still tries https://ghcr.io itself when the cache does not answer (k3s "default endpoint fallback").
GHCR_PROXY_PORT=5001

registries_yaml() {
  cat <<'YAML'
mirrors:
  "localhost:5000":
    endpoint:
      - "http://localhost:5000"
YAML
  [ "${1:-}" = ghcr ] || return 0
  cat <<YAML
  "ghcr.io":
    endpoint:
      - "http://localhost:${GHCR_PROXY_PORT}"
YAML
}

has_ghcr_mirror() {
  sudo grep -q '^  "ghcr.io":' "$1" 2>/dev/null
}
