#!/usr/bin/env bash
# Installs the pinned file linters of CE08 on the Linux host into ~/.local/bin (no sudo):
# hadolint, kube-linter, actionlint (release binaries, SHA-256 checked), yamllint (pip, in its own virtualenv) and the
# markdownlint-cli2 container image (pulled by digest into the Docker Engine of this host; scripts/lint-md.mjs holds the same pin).
# kubeconform is installed elsewhere (scripts/vm-k8s-install.sh). Run (any OS):  pnpm vm vm-lint-tools-install.sh
# Versions are pinned here and in docs/engineering/coding-excellence.md; change both together.
#
# Checksums: hadolint and actionlint publish theirs next to the release (checked when pinned).
# kube-linter publishes NO checksum: its pinned hash below comes from a single download and was never compared with
# a second source. The owner must re-verify it (for example against a download on another network, or by building
# the tag from source) before relying on this script.
set -euo pipefail

HADOLINT=2.12.0
HADOLINT_SHA=56de6d5e5ec427e17b74fa48d51271c7fc0d61244bf5c90e828aab8362d55010
KUBE_LINTER=0.7.2
KUBE_LINTER_SHA=8a0f8ba6c28910acd4886cc4d501ed32f3d404a53ac5e72c45a0dd893fcadb03 # single download, not published: re-verify
ACTIONLINT=1.7.7
ACTIONLINT_SHA=023070a287cd8cccd71515fedc843f1985bf96c436b7effaecce67290e7e0757 # actionlint_1.7.7_checksums.txt
YAMLLINT=1.35.1
MARKDOWNLINT_IMAGE=davidanson/markdownlint-cli2@sha256:173cb697a255a8a985f2c6a83b4f7a8b3c98f4fb382c71c45f1c52e4d4fed63a # v0.18.1

bin="$HOME/.local/bin"
mkdir -p "$bin"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

fetch() { # url sha256 outfile
  curl -fsSL -o "$work/$3" "$1"
  echo "$2  $work/$3" | sha256sum -c --quiet - || {
    echo "checksum mismatch for $1" >&2
    exit 1
  }
}

fetch "https://github.com/hadolint/hadolint/releases/download/v$HADOLINT/hadolint-Linux-x86_64" "$HADOLINT_SHA" hadolint
install -m 0755 "$work/hadolint" "$bin/hadolint"

fetch "https://github.com/stackrox/kube-linter/releases/download/v$KUBE_LINTER/kube-linter-linux.tar.gz" "$KUBE_LINTER_SHA" kl.tgz
tar -xzf "$work/kl.tgz" -C "$work" kube-linter
install -m 0755 "$work/kube-linter" "$bin/kube-linter"

fetch "https://github.com/rhysd/actionlint/releases/download/v$ACTIONLINT/actionlint_${ACTIONLINT}_linux_amd64.tar.gz" "$ACTIONLINT_SHA" al.tgz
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
