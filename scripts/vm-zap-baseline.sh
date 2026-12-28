#!/usr/bin/env bash
# OWASP ZAP baseline scan (passive rules only, plus the spider) against the LOCAL stack (P10).
# Run: pnpm security:zap [web|bff|identity|all]   (= pnpm vm vm-zap-baseline.sh ...)
# Targets are localhost only; the script refuses anything else. Defaults (override with the variables):
#   ZAP_WEB_URL=http://localhost:8082   ZAP_BFF_URL=http://localhost:8080   ZAP_IDENTITY_URL=http://localhost:8081
# The VM cannot reach the Windows host as "localhost" (WSL 2 NAT), so the host name is replaced by the address
# the VM routes to the host (its default gateway); in a Mac's Lima VM through host.lima.internal; on Linux and in CI "localhost" is used with --network host.
# Rules: .zap/rules.tsv (all targets) and .zap/rules.<target>.tsv (accepted findings, each with its reason). Reports: build/zap/<target>.html and .json (git-ignored).
# Exit: 0 clean (every alert fixed or accepted in the rules file), 1 otherwise. Needs the stack running; starts nothing.
set -uo pipefail
R="${REPO:-$(git rev-parse --show-toplevel)}"
IMAGE="${ZAP_IMAGE:-ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c}" # stable = 2.17.1
WHICH="${1:-all}"
OUT="$R/build/zap"
mkdir -p "$OUT"
chmod 777 "$OUT"

declare -A URLS=(
  [web]="${ZAP_WEB_URL:-http://localhost:8082}/"
  [bff]="${ZAP_BFF_URL:-http://localhost:8080}/api/v1/health"
  [identity]="${ZAP_IDENTITY_URL:-http://localhost:8081}/login"
)
case "$WHICH" in all) NAMES=(web bff identity) ;; web | bff | identity) NAMES=("$WHICH") ;; *)
  echo "usage: vm-zap-baseline.sh [web|bff|identity|all]" >&2
  exit 2
  ;;
esac

HOST_ADDR=localhost
NET=(--network host)
if grep -qi microsoft /proc/version 2>/dev/null && ! curl -s -m 2 -o /dev/null "${URLS[bff]}"; then
  HOST_ADDR="$(ip route show default | awk '{print $3}')"
  NET=()
elif MAC_ADDR="$(getent ahostsv4 host.lima.internal | awk 'NR==1{print $1}')" && [ -n "$MAC_ADDR" ] &&
  ! curl -s -m 2 -o /dev/null "${URLS[bff]}"; then
  HOST_ADDR="$MAC_ADDR" # a Mac's Lima VM: the app runs as processes of the Mac
fi

status=0
for n in "${NAMES[@]}"; do
  url="${URLS[$n]}"
  case "$url" in http://localhost[:/]* | http://127.0.0.1[:/]* | https://localhost[:/]*) ;; *)
    echo "refusing non-local target $url" >&2
    exit 2
    ;;
  esac
  target="${url/localhost/$HOST_ADDR}"
  # common rules, then the ones of this target only (.zap/rules.<target>.tsv)
  cat "$R/.zap/rules.tsv" "$R/.zap/rules.$n.tsv" >"$OUT/rules.tsv" 2>/dev/null || cp "$R/.zap/rules.tsv" "$OUT/rules.tsv"
  echo "== ZAP baseline: $n ($url)"
  docker run --rm "${NET[@]}" -v "$OUT":/zap/wrk:rw "$IMAGE" zap-baseline.py \
    -t "$target" -c rules.tsv -r "$n.html" -J "$n.json" -m 2 -T 10 -I >"$OUT/$n.log" 2>&1
  tail -n 4 "$OUT/$n.log"
  # -I keeps ZAP's own exit code at 0; the verdict is read from its summary line: FAIL or WARN left after the
  # rules file (IGNOREd alerts are counted separately and stay in the report) fails the run.
  summary=$(grep -E '^FAIL-NEW:' "$OUT/$n.log" | tail -n 1)
  if [ -z "$summary" ]; then
    echo "$n: no result (see $OUT/$n.log)"
    status=1
  elif ! echo "$summary" | grep -qE 'FAIL-NEW: 0.*FAIL-INPROG: 0.*WARN-NEW: 0.*WARN-INPROG: 0'; then
    grep -E '^(WARN|FAIL)-' "$OUT/$n.log" | grep -v '^FAIL-NEW:'
    echo "$n: alerts left after the rules file (report: build/zap/$n.html)"
    status=1
  fi
done
exit $status
