#!/usr/bin/env bash
# Semgrep over the tracked Kotlin, TypeScript and Python sources (CE09). Run by scripts/scan-semgrep.mjs; by hand:
#   pnpm vm vm-semgrep.sh        (prints the JSON report on stdout, the log on stderr)
# The sources are copied to a temporary directory on the host's own disk first: reading thousands of files through the
# WSL mount of drive C: made one run take longer than ten minutes. No account, no login, no telemetry (--metrics=off).
# The rule packs are the open-source packs of the public registry, fetched anonymously; .semgrepignore lists what is skipped.
set -euo pipefail
R="${REPO:-$(git rev-parse --show-toplevel)}"
export PATH="$HOME/.local/bin:$PATH"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$R"
# The file list comes from build/scan/semgrep-files.txt (scan-semgrep.mjs writes it with the git of the machine that
# owns the checkout: git worktrees cannot be read from the Linux side on Windows); by hand it is taken from git.
list=build/scan/semgrep-files.txt
if [ ! -f "$list" ]; then
  list="$work.list"
  git ls-files -- '*.kt' '*.ts' '*.tsx' '*.js' '*.mjs' '*.py' .semgrepignore >"$list"
fi
tr '\n' '\0' <"$list" | xargs -0 cp --parents -t "$work"
cd "$work"
SEMGREP_ENABLE_VERSION_CHECK=0 semgrep scan --config p/kotlin --config p/typescript --config p/python \
  --metrics=off --disable-version-check --json --quiet --timeout 30 ./
