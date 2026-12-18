#!/usr/bin/env bash
# On-demand mutation testing of the document extraction rules with mutmut (TP06). Not part of pytest or lint.
# Run (any OS):  pnpm vm vm-mutation-python.sh [mutmut run args...]      (under 2 minutes)
# mutmut does not run on native Windows, so this runs on the Linux host. It copies the repository (without the
# Windows virtualenv, caches and build output) into ~/.cache/taxfiller/mutation and builds its own virtualenv there
# (UV_PROJECT_ENVIRONMENT), so the repository's .venv is never touched. Scope and tests: [tool.mutmut] in
# services/document-service/pyproject.toml. The score is printed at the end.
set -euo pipefail

REPO="${REPO:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
WORK="$HOME/.cache/taxfiller/mutation"
mkdir -p "$WORK"

if ! command -v uv >/dev/null 2>&1; then
  python3 -m venv "$WORK/uv-tool"
  "$WORK/uv-tool/bin/pip" install --quiet uv
  export PATH="$WORK/uv-tool/bin:$PATH"
fi

cd "$REPO"
rsync -a --delete --relative \
  --exclude '.venv' --exclude '__pycache__' --exclude '.*_cache' --exclude 'mutants' \
  services/document-service services/tax-engine/src/main/resources contracts "$WORK/repo/"

cd "$WORK/repo/services/document-service"
export UV_PROJECT_ENVIRONMENT="$WORK/venv"
uv sync --frozen --quiet
rm -rf mutants
uv run mutmut run "$@" || true
uv run mutmut results --all true > "$WORK/results.txt" || true
grep -v -E ': (killed|timeout)' "$WORK/results.txt" > "$WORK/survivors.txt" || true
killed=$(grep -c -E ': (killed|timeout)' "$WORK/results.txt" || true)
total=$(grep -c ': ' "$WORK/results.txt" || true)
echo "survivors and other non-killed mutants: $WORK/survivors.txt"
echo "mutation score: $killed of $total mutants killed (a timeout counts as killed)"
