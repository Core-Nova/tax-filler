#!/usr/bin/env bash
# Measures document-service test coverage (lines and branches, TP03) on the Linux host.
# Run (any OS):  pnpm vm vm-coverage-python.sh [pytest args...]
# The Windows run is very slow on a loaded machine, so this copies the repository (without the Windows virtualenv and
# caches) into ~/.cache/taxfiller/coverage and builds its own virtualenv there, so the repository's .venv is never
# touched. The git-ignored OCR data (services/document-service/tessdata) is copied along when present.
set -euo pipefail

REPO="${REPO:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
WORK="$HOME/.cache/taxfiller/coverage"
mkdir -p "$WORK"

if ! command -v uv >/dev/null 2>&1; then
  python3 -m venv "$WORK/uv-tool"
  "$WORK/uv-tool/bin/pip" install --quiet uv
  export PATH="$WORK/uv-tool/bin:$PATH"
fi

cd "$REPO"
# Several tests read files elsewhere in the repository (flags, contracts, docs, adapters), so the whole tree is copied.
rsync -a --delete \
  --exclude '.git' --exclude '.claude' --exclude 'node_modules' --exclude '.venv' --exclude '__pycache__' \
  --exclude '.*_cache' --exclude 'build' --exclude '.gradle' --exclude 'mutants' --exclude '.coverage' \
  "$REPO/" "$WORK/repo/"

cd "$WORK/repo/services/document-service"
export UV_PROJECT_ENVIRONMENT="$WORK/venv"
uv sync --frozen --quiet
start=$SECONDS
uv run --with pytest-cov --with pytest-xdist pytest -n "${PYTEST_WORKERS:-6}" --cov --cov-report=term-missing:skip-covered --durations=15 "$@" || true
echo "coverage run took $((SECONDS - start)) seconds"
