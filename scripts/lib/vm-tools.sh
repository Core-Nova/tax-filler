#!/usr/bin/env bash
# Shared helpers for the scripts that download command-line tools into the Linux host. Sourced, not run.
# Every tool has a pinned version and one SHA-256 per processor: amd64 (Intel and AMD, the WSL machine) and arm64
# (Apple silicon, where the Lima or OrbStack machine is an ARM Linux). Change a version and both sums together; they come
# from the checksum file of the release (kube-linter publishes none, see below).
#   . "$REPO/scripts/lib/vm-tools.sh"
#   ensure_helm              helm in /usr/local/bin (sudo), only when missing
#   ensure_helm_in DIR       the same without installing: in DIR, added to PATH
#   fetch_tool URL SHA FILE  download, compare, fail on a difference
#   vm_arch                  amd64 or arm64; fails on anything else
#   by_arch AMD64 ARM64      prints the value for this machine

HELM_VERSION="${HELM_VERSION:-v4.3.3}"

vm_arch() {
  case "${VM_ARCH:-$(uname -m)}" in
  x86_64 | amd64) echo amd64 ;;
  aarch64 | arm64) echo arm64 ;;
  *)
    echo "unsupported processor: ${VM_ARCH:-$(uname -m)} (amd64 and arm64 are)" >&2
    return 1
    ;;
  esac
}

by_arch() {
  local arch
  arch="$(vm_arch)" || return 1
  if [ "$arch" = arm64 ]; then echo "$2"; else echo "$1"; fi
}

fetch_tool() {
  curl -fsSL "$1" -o "$3" || return 1
  echo "$2  $3" | sha256sum -c --quiet - || {
    echo "checksum mismatch for $1" >&2
    return 1
  }
}

helm_binary() { # DIR -> DIR/helm
  local arch sum
  arch="$(vm_arch)" || return 1
  sum="${HELM_SHA256:-$(by_arch 6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656 4df87b2eb63600185b960efb3eb16524e4cc50a0165555943639fae4ca462637)}"
  fetch_tool "https://get.helm.sh/helm-${HELM_VERSION}-linux-${arch}.tar.gz" "$sum" "$1/helm.tgz" || return 1
  tar -xzf "$1/helm.tgz" -C "$1" --strip-components=1 "linux-${arch}/helm"
}

ensure_helm() {
  command -v helm >/dev/null 2>&1 && return 0
  local dir
  dir="$(mktemp -d)"
  helm_binary "$dir" && sudo install -m 0755 "$dir/helm" /usr/local/bin/helm || {
    rm -rf "$dir"
    return 1
  }
  rm -rf "$dir"
}

ensure_helm_in() {
  command -v helm >/dev/null 2>&1 && return 0
  mkdir -p "$1/bin" && helm_binary "$1/bin" && export PATH="$1/bin:$PATH"
}
