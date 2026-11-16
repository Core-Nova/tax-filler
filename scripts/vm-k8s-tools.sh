#!/usr/bin/env bash
# Installs small command-line tools in the VM under /usr/local/bin: kubeconform (manifest validation)
# and k9s (terminal UI for the cluster). Idempotent; skips what is installed.
#   wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/.../scripts/vm-k8s-tools.sh | bash"
set -euo pipefail
KUBECONFORM_VERSION="${KUBECONFORM_VERSION:-v0.7.0}"
K9S_VERSION="${K9S_VERSION:-v0.50.18}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if ! command -v kubeconform >/dev/null 2>&1; then
  curl -fsSL "https://github.com/yannh/kubeconform/releases/download/${KUBECONFORM_VERSION}/kubeconform-linux-amd64.tar.gz" | tar -xz -C "$TMP" kubeconform
  sudo install -m 0755 "$TMP/kubeconform" /usr/local/bin/kubeconform
fi
kubeconform -v

if ! command -v k9s >/dev/null 2>&1; then
  curl -fsSL "https://github.com/derailed/k9s/releases/download/${K9S_VERSION}/k9s_Linux_amd64.tar.gz" | tar -xz -C "$TMP" k9s
  sudo install -m 0755 "$TMP/k9s" /usr/local/bin/k9s
fi
k9s version -s | head -3
df -h / | tail -1
