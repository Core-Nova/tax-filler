#!/usr/bin/env bash
# Installs the pinned Semgrep open-source engine (CE09) on the Linux host into its own virtualenv, linked from
# ~/.local/bin/semgrep (no sudo, PyPI only, no account, no login). Run (any OS):  pnpm vm vm-semgrep-install.sh
# The version is pinned here and in docs/engineering/coding-excellence.md; change both together.
set -euo pipefail

SEMGREP=1.100.0

venv="$HOME/.local/share/taxfiller-semgrep"
mkdir -p "$HOME/.local/bin"
python3 -m venv "$venv"
# semgrep imports pkg_resources through opentelemetry, which setuptools 81 and later no longer ship
"$venv/bin/pip" install --quiet "semgrep==$SEMGREP" "setuptools<81"
ln -sf "$venv/bin/semgrep" "$HOME/.local/bin/semgrep"
SEMGREP_ENABLE_VERSION_CHECK=0 "$HOME/.local/bin/semgrep" --version --metrics=off
