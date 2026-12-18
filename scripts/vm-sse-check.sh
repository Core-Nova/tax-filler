#!/usr/bin/env bash
# In-cluster check of the firm event stream (AX13-C): GET /api/firm/v1/events through ingress-nginx and Kong must stream, so
# the first frame (the BFF's heartbeat, every 25 s, or an event) arrives within 30 s instead of when the stream ends.
# Run (any OS):  SSE_TOKEN=<access token of a firm member, aud taxfiller-api> pnpm vm vm-sse-check.sh [host]
#   host defaults to taxfiller.localhost (the local-vm environment); TLS is checked against deploy/k8s/local-ca.crt.
# Needs the cluster up with a BFF image that has the firm event route, the kong.yml and the taxfiller-events Ingress of this
# repository applied (deploy/README.md), and a token: the script never makes or stores one. Exit 0 when a frame arrived
# in time, 1 when not, 2 when the check could not run.
set -euo pipefail
host="${1:-taxfiller.localhost}"
token="${SSE_TOKEN:-}"
[ -n "$token" ] || {
  echo "SSE_TOKEN is not set (bearer token of a firm member)" >&2
  exit 2
}
ca="${REPO:?REPO not set (run through pnpm vm)}/deploy/k8s/local-ca.crt"
out="$(mktemp)"
trap 'rm -f "$out"' EXIT
start=$(date +%s)
# -N: no curl buffering; the read ends at --max-time (the stream itself does not end)
curl -sS -N --ssl-no-revoke --cacert "$ca" --resolve "$host:443:127.0.0.1" --max-time 35 \
  -H "Authorization: Bearer $token" -H 'Accept: text/event-stream' \
  -D "$out.h" -o "$out" "https://$host/api/firm/v1/events" || true
status="$(head -1 "$out.h" | tr -d '\r')"
echo "status line: $status"
grep -i '^content-type' "$out.h" || true
case "$status" in *" 200"*) ;; *)
  echo "FAIL: the stream did not open" >&2
  exit 1
  ;;
esac
first="$(grep -m1 -E '^(:|id:|event:|data:)' "$out" || true)"
if [ -z "$first" ]; then
  echo "FAIL: no frame within 35 s: something between the browser and the BFF buffers the stream" >&2
  exit 1
fi
echo "first frame: $first (stream held $(($(date +%s) - start)) s)"
echo "OK: the stream reaches the client unbuffered"
