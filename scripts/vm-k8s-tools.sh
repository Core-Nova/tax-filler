#!/usr/bin/env bash
# Installs small command-line tools in the VM under /usr/local/bin: kubeconform (manifest validation)
# and k9s (terminal UI for the cluster). Idempotent; skips what is installed.
#   pnpm vm vm-k8s-tools.sh
set -euo pipefail
KUBECONFORM_VERSION="${KUBECONFORM_VERSION:-v0.7.0}"
K9S_VERSION="${K9S_VERSION:-v0.50.18}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
# shellcheck disable=SC1091 # tool downloads for amd64 and arm64
. "$REPO/scripts/lib/vm-tools.sh"
# checksum files of the two releases, amd64 and arm64
KUBECONFORM_SHA="$(by_arch c31518ddd122663b3f3aa874cfe8178cb0988de944f29c74a0b9260920d115d3 cc907ccf9e3c34523f0f32b69745265e0a6908ca85b92f41931d4537860eb83c)"
K9S_SHA="$(by_arch 0b697ed4aa80997f7de4deeed6f1fba73df191b28bf691b1f28d2f45fa2a9e9b d3dcc051d6be26ee911c00f583412802ebe203a189e51bc079332cb410c83b38)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if ! command -v kubeconform >/dev/null 2>&1; then
  fetch_tool "https://github.com/yannh/kubeconform/releases/download/${KUBECONFORM_VERSION}/kubeconform-linux-$(vm_arch).tar.gz" "$KUBECONFORM_SHA" "$TMP/kubeconform.tgz"
  tar -xzf "$TMP/kubeconform.tgz" -C "$TMP" kubeconform
  sudo install -m 0755 "$TMP/kubeconform" /usr/local/bin/kubeconform
fi
kubeconform -v

if ! command -v k9s >/dev/null 2>&1; then
  fetch_tool "https://github.com/derailed/k9s/releases/download/${K9S_VERSION}/k9s_Linux_$(vm_arch).tar.gz" "$K9S_SHA" "$TMP/k9s.tgz"
  tar -xzf "$TMP/k9s.tgz" -C "$TMP" k9s
  sudo install -m 0755 "$TMP/k9s" /usr/local/bin/k9s
fi
k9s version -s | head -3
df -h / | tail -1
