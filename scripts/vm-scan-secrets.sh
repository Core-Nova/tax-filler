#!/usr/bin/env bash
# gitleaks over the repository, in a container (P03). Run: pnpm vm vm-scan-secrets.sh [diff | history | range <git range>]
# (scripts/scan.mjs calls this and applies the allowlist, use `pnpm scan:secrets`).
#   diff      uncommitted changes, staged or not (default; what a developer has before committing; untracked files
#             count once they are added with git add -N)
#   history   every commit of every branch (CI on main)
#   range     the commits of a git log range, e.g. origin/main..HEAD (CI on a pull request)
# Writes build/scan/gitleaks.json, redacted: it holds rule, file, line and commit, never the secret.
# The configuration is .gitleaks.toml.
set -euo pipefail
R="${REPO:-$(git rev-parse --show-toplevel)}"
IMAGE="${GITLEAKS_IMAGE:-zricethezav/gitleaks:v8.30.1}"
MODE="${1:-diff}"
mkdir -p "$R/build/scan"
rm -f "$R/build/scan/gitleaks.json"
common=(--config /repo/.gitleaks.toml --report-format json --report-path /out/gitleaks.json --redact --no-banner --exit-code 0)
run() {
  docker run --rm -v "$R":/repo:ro -v "$R/build/scan":/out -w /repo \
    -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0='*' \
    "$IMAGE" "$@"
}
case "$MODE" in
  diff) run git /repo "${common[@]}" --pre-commit ;;
  history) run git /repo "${common[@]}" ;;
  range) run git /repo "${common[@]}" --log-opts "${2:?usage: vm-scan-secrets.sh range <git range>}" ;;
  *) echo "unknown mode $MODE (diff | history | range <git range>)" >&2; exit 2 ;;
esac
[ -f "$R/build/scan/gitleaks.json" ] || echo '[]' > "$R/build/scan/gitleaks.json"
echo "gitleaks ($MODE): build/scan/gitleaks.json"
