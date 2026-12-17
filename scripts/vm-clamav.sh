#!/usr/bin/env bash
# ClamAV (clamd) of docker-compose.yml, profile `clamav` (P08: malware scan of uploads).
# Run (any OS):  pnpm vm vm-clamav.sh up|eicar|down
#   up     start clamd and wait until it answers (the first start loads the signatures: about a minute)
#   eicar  scan the EICAR test string (built here from parts) and a clean text with clamdscan --stream;
#          exits 0 when the first is FOUND and the second OK
#   down   stop and remove the clamav container (the signature volume stays)
# From Windows (or the host) the scanner answers at localhost:${CLAMD_PORT:-3310}; the document-service test
# `CLAMD_TEST_ADDRESS=localhost:3310 uv run pytest tests/test_malware.py` scans against it.
set -euo pipefail
cd "${REPO:?REPO is set by scripts/lib/linux-host.mjs}"
compose=(docker compose --profile clamav -f docker-compose.yml)

case "${1:-}" in
  up)
    "${compose[@]}" up -d --wait --wait-timeout 300 clamav
    "${compose[@]}" exec -T clamav clamdscan --version
    ;;
  eicar)
    part1='X5O!P%@AP[4\PZX54(P^)7CC)7}$'
    part2='EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'
    # clamdscan exits 1 on a finding: read its answer, not its exit code
    found=$(printf '%s%s' "$part1" "$part2" | "${compose[@]}" exec -T clamav clamdscan --stream --no-summary - || true)
    clean=$(printf 'a clean synthetic text\n' | "${compose[@]}" exec -T clamav clamdscan --stream --no-summary - || true)
    echo "eicar: ${found}"
    echo "clean: ${clean}"
    [[ "$found" == *FOUND* && "$clean" == *": OK"* ]]
    ;;
  down)
    "${compose[@]}" rm -s -f clamav
    ;;
  *)
    echo "usage: vm-clamav.sh up|eicar|down" >&2
    exit 2
    ;;
esac
