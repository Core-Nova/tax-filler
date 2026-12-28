#!/usr/bin/env bash
# Installs the pinned file linters of CE08 on the Linux host into ~/.local/bin (no sudo):
# hadolint, kube-linter, actionlint (release binaries, SHA-256 checked), yamllint (pip, in its own virtualenv) and the
# markdownlint-cli2 container image (pulled by digest into the Docker Engine of this host; scripts/lint-md.mjs holds the same pin).
# kubeconform is installed elsewhere (scripts/vm-k8s-install.sh). Run (any OS):  pnpm vm vm-lint-tools-install.sh
# Versions are pinned here and in docs/engineering/coding-excellence.md; change both together.
#
# Checksums, one per processor (amd64, arm64): hadolint and actionlint publish theirs next to the release; kube-linter
# publishes no file, its sums are the digests GitHub records for the release's assets
# (https://api.github.com/repos/stackrox/kube-linter/releases/tags/v0.8.3).
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
# shellcheck disable=SC1091 # by_arch, vm_arch, fetch_tool
. "$REPO/scripts/lib/vm-tools.sh"

HADOLINT=2.12.0
HADOLINT_SHA="$(by_arch 56de6d5e5ec427e17b74fa48d51271c7fc0d61244bf5c90e828aab8362d55010 5798551bf19f33951881f15eb238f90aef023f11e7ec7e9f4c37961cb87c5df6)"
KUBE_LINTER=0.8.3
KUBE_LINTER_SHA="$(by_arch 1a6d8419b11971372971fdbc22682b684ebfb7cf1c39591662d1b6ca736c41df 802e1b09eabd08f6f0a060a6b8ab2bf7bc7e6bf4f673bb2692303704c84b3e22)"
ACTIONLINT=1.7.7
ACTIONLINT_SHA="$(by_arch 023070a287cd8cccd71515fedc843f1985bf96c436b7effaecce67290e7e0757 401942f9c24ed71e4fe71b76c7d638f66d8633575c4016efd2977ce7c28317d0)"
YAMLLINT=1.35.1
MARKDOWNLINT_IMAGE=davidanson/markdownlint-cli2@sha256:173cb697a255a8a985f2c6a83b4f7a8b3c98f4fb382c71c45f1c52e4d4fed63a # v0.18.1

bin="$HOME/.local/bin"
mkdir -p "$bin"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

fetch_tool "https://github.com/hadolint/hadolint/releases/download/v$HADOLINT/hadolint-Linux-$(by_arch x86_64 arm64)" "$HADOLINT_SHA" "$work/hadolint"
install -m 0755 "$work/hadolint" "$bin/hadolint"

fetch_tool "https://github.com/stackrox/kube-linter/releases/download/v$KUBE_LINTER/kube-linter-linux$(by_arch "" _arm64).tar.gz" "$KUBE_LINTER_SHA" "$work/kl.tgz"
tar -xzf "$work/kl.tgz" -C "$work" kube-linter
install -m 0755 "$work/kube-linter" "$bin/kube-linter"

fetch_tool "https://github.com/rhysd/actionlint/releases/download/v$ACTIONLINT/actionlint_${ACTIONLINT}_linux_$(vm_arch).tar.gz" "$ACTIONLINT_SHA" "$work/al.tgz"
tar -xzf "$work/al.tgz" -C "$work" actionlint
install -m 0755 "$work/actionlint" "$bin/actionlint"

venv="$HOME/.local/share/taxfiller-yamllint"
python3 -m venv "$venv"
"$venv/bin/pip" install --quiet "yamllint==$YAMLLINT"
ln -sf "$venv/bin/yamllint" "$bin/yamllint"

if command -v docker >/dev/null 2>&1; then
  docker pull --quiet "$MARKDOWNLINT_IMAGE" >/dev/null
else
  echo "docker not found: markdownlint-cli2 is skipped (install Docker Engine)" >&2
fi

echo "installed in $bin:"
"$bin/hadolint" --version
"$bin/kube-linter" version
"$bin/actionlint" -version | head -1
"$bin/yamllint" --version
