#!/usr/bin/env bash
# osv-scanner over lock files, in a container (P03). Run: pnpm vm vm-scan-osv.sh <lockfile>...   (paths relative to the
# repository; scripts/scan.mjs calls this and applies the severity policy, use `pnpm scan:deps`).
# Writes build/scan/osv.json. Exit 0 whether or not vulnerabilities were found; non-zero only when the scan failed.
set -euo pipefail
R="${REPO:-$(git rev-parse --show-toplevel)}"
IMAGE="${OSV_SCANNER_IMAGE:-ghcr.io/google/osv-scanner:v2.8.0}"
[ $# -gt 0 ] || {
  echo "usage: vm-scan-osv.sh <lockfile>..." >&2
  exit 2
}
mkdir -p "$R/build/scan"
args=()
for f in "$@"; do args+=(-L "$f"); done
set +e
docker run --rm -v "$R":/src:ro -w /src "$IMAGE" scan source --format json "${args[@]}" \
  >"$R/build/scan/osv.json" 2>"$R/build/scan/osv.log"
code=$?
set -e
# osv-scanner exits 1 when it found vulnerabilities; the policy decides what that means
if [ "$code" -gt 1 ]; then
  cat "$R/build/scan/osv.log" >&2
  exit "$code"
fi
echo "osv-scanner: $(grep -c 'Scanned' "$R/build/scan/osv.log" || true) lock files scanned"
