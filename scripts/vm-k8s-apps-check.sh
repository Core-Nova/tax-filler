#!/usr/bin/env bash
# Verifies the applications in the k3s cluster. Exit code 0 = all checks passed.
# Run (any OS; see scripts/lib/linux-host.mjs):
#   pnpm vm vm-k8s-apps-check.sh
# The rate-limit check uses up the login quota of this client IP for about a minute; it runs last.
export KUBECONFIG="$HOME/.kube/config"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
CA="$REPO/deploy/k8s/local-ca.crt"
FAIL=0
ok() { echo "PASS  $*"; }
bad() {
  echo "FAIL  $*"
  FAIL=1
}
BASE=https://taxfiller.localhost
c() { curl -sS -m 15 --cacert "$CA" --resolve taxfiller.localhost:443:127.0.0.1 "$@"; }

echo "== pods"
kubectl -n taxfiller get pods
NOT_READY="$(kubectl -n taxfiller get pods --no-headers | awk '{split($2,a,"/"); if (a[1]!=a[2] || $3!="Running") print $1}')"
for a in identity-service tax-engine filing-service submission-service document-service document-worker-bg notification-service \
  practice-service work-service conversation-service compliance-service accounting-service insights-service billing-service \
  admin-service audit-service bff client admin-web kong; do
  kubectl -n taxfiller get pods -l app=$a --no-headers | grep -q Running || NOT_READY="$NOT_READY $a(missing)"
done
[ -z "$NOT_READY" ] && ok "all app pods Ready" || bad "not ready: $NOT_READY"

echo "== through ingress (+ Kong)"
OUT="$(c -o /tmp/index.html -w '%{http_code} %{content_type}' $BASE/)"
echo "$OUT" | grep -q '^200 text/html' && grep -qi '<html' /tmp/index.html && ok "/ serves the web app ($OUT)" || bad "/ -> $OUT"
OUT="$(c -w ' %{http_code}' $BASE/api/v1/health)"
echo "$OUT" | grep -q '"UP".* 200$' && ok "/api/v1/health via ingress+Kong: $OUT" || bad "/api/v1/health: $OUT"
ISS="$(c $BASE/.well-known/openid-configuration | grep -o '"issuer":"[^"]*"')"
[ "$ISS" = '"issuer":"https://taxfiller.localhost"' ] && ok "discovery $ISS" || bad "discovery issuer: '$ISS'"
JW="$(c -o /dev/null -w '%{http_code}' $BASE/oauth2/jwks)"
[ "$JW" = 200 ] && ok "/oauth2/jwks 200" || bad "/oauth2/jwks $JW"
H="$(c -D - -o /dev/null -H 'X-Request-Id: check-12345' $BASE/api/v1/health | tr -d '\r' | grep -i '^x-request-id')"
echo "$H" | grep -q 'check-12345' && ok "X-Request-Id echoed ($H)" || bad "X-Request-Id: '$H'"
H="$(c -D - -o /dev/null $BASE/api/v1/health | tr -d '\r' | grep -i '^x-request-id')"
[ -n "$H" ] && ok "X-Request-Id generated ($H)" || bad "X-Request-Id not generated"
R="$(c -D - -o /dev/null "$BASE/oauth2/authorize?response_type=code&client_id=taxfiller-bff&scope=openid&code_challenge=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG&code_challenge_method=S256&redirect_uri=$BASE/api/v1/auth/callback&state=x" | tr -d '\r' | grep -i '^location')"
echo "$R" | grep -q 'https://taxfiller.localhost/login' && ok "identity builds https URLs ($R)" || bad "authorize redirect: '$R'"

echo "== admin host"
AD=https://admin.taxfiller.localhost
ca() { curl -sS -m 15 --cacert "$CA" --resolve admin.taxfiller.localhost:443:127.0.0.1 "$@"; }
OUT="$(ca -o /tmp/admin.html -w '%{http_code} %{content_type}' $AD/)"
echo "$OUT" | grep -q '^200 text/html' && grep -qi 'Tax filler admin' /tmp/admin.html && ok "admin / serves the admin app ($OUT)" || bad "admin / -> $OUT"
H="$(ca -D - -o /dev/null $AD/ | tr -d '\r' | grep -i '^content-security-policy')"
echo "$H" | grep -q "frame-ancestors 'none'" && ok "admin CSP set" || bad "admin CSP missing: '$H'"
OUT="$(ca -o /dev/null -w '%{http_code}' $AD/api/admin/me)"
[ "$OUT" = 401 ] || [ "$OUT" = 200 ] && ok "admin /api/admin reaches the BFF ($OUT)" || bad "admin /api/admin/me -> $OUT"
OUT="$(c -o /dev/null -w '%{http_code}' $BASE/api/admin/me)"
[ "$OUT" = 404 ] && ok "/api/admin on the taxpayer host is 404" || bad "taxpayer host /api/admin -> $OUT"

echo "== network policy"
# a new pod can reach anything, or nothing, for an instant until its rules are programmed: wait before the attempt
probe() { # namespace, host, port, [pod labels]
  kubectl -n "$1" run "probe-$RANDOM" --rm -i --restart=Never --quiet --image=redis:7-alpine ${4:+--labels=$4} --command -- \
    sh -c "sleep 2; nc -z -w 4 $2 $3 && echo OPEN || echo CLOSED" </dev/null 2>/dev/null | grep -Eo 'OPEN|CLOSED' | tail -1
}
r="$(probe default bff.taxfiller.svc 8080)"
[ "$r" = CLOSED ] && ok "default -> bff:8080 blocked" || bad "default -> bff:8080 got '$r'"
r="$(probe default identity-service.taxfiller.svc 8081)"
[ "$r" = CLOSED ] && ok "default -> identity:8081 blocked" || bad "default -> identity:8081 got '$r'"
r="$(probe taxfiller bff.taxfiller.svc 8080)"
[ "$r" = CLOSED ] && ok "unlabelled pod in taxfiller -> bff blocked" || bad "unlabelled -> bff got '$r'"
r="$(probe taxfiller bff.taxfiller.svc 8080 app=client)"
[ "$r" = CLOSED ] && ok "client pod -> bff blocked" || bad "client -> bff got '$r'"
r=CLOSED
for _ in 1 2 3; do
  r="$(probe taxfiller bff.taxfiller.svc 8080 app=kong)"
  [ "$r" = OPEN ] && break
done
[ "$r" = OPEN ] && ok "kong pod -> bff allowed" || bad "kong -> bff got '$r'"
r="$(probe taxfiller tax-engine.taxfiller.svc 8083 app=bff)"
[ "$r" = OPEN ] && ok "bff -> tax-engine allowed" || bad "bff -> tax-engine got '$r'"
r=CLOSED
for _ in 1 2 3; do
  r="$(probe taxfiller tax-engine.taxfiller.svc 8083 app=filing-service)"
  [ "$r" = OPEN ] && break
done
[ "$r" = OPEN ] && ok "filing -> tax-engine allowed" || bad "filing -> tax-engine got '$r'"
r="$(probe default submission-service.taxfiller.svc 8089)"
[ "$r" = CLOSED ] && ok "default -> submission:8089 blocked" || bad "default -> submission:8089 got '$r'"
r=CLOSED
for _ in 1 2 3; do
  r="$(probe taxfiller submission-service.taxfiller.svc 8089 app=bff)"
  [ "$r" = OPEN ] && break
done
[ "$r" = OPEN ] && ok "bff -> submission allowed" || bad "bff -> submission got '$r'"
r=CLOSED
for _ in 1 2 3; do
  r="$(probe taxfiller filing-service.taxfiller.svc 8084 app=submission-service)"
  [ "$r" = OPEN ] && break
done
[ "$r" = OPEN ] && ok "submission -> filing allowed" || bad "submission -> filing got '$r'"
r="$(probe taxfiller tax-engine.taxfiller.svc 8083 app=submission-service)"
[ "$r" = CLOSED ] && ok "submission -> tax-engine blocked" || bad "submission -> tax-engine got '$r'"
r="$(probe default document-service.taxfiller.svc 8085)"
[ "$r" = CLOSED ] && ok "default -> document-service:8085 blocked" || bad "default -> document-service got '$r'"
r=CLOSED
for _ in 1 2 3; do
  r="$(probe taxfiller document-service.taxfiller.svc 8085 app=bff)"
  [ "$r" = OPEN ] && break
done
[ "$r" = OPEN ] && ok "bff -> document-service allowed" || bad "bff -> document-service got '$r'"
r="$(probe taxfiller document-service.taxfiller.svc 8085 app=filing-service)"
[ "$r" = CLOSED ] && ok "filing -> document-service blocked" || bad "filing -> document-service got '$r'"
# the worker pod (its egress rule goes by the scan-country label): PostgreSQL, NATS, S3 and the flag snapshot are open to it; other pods cannot reach it (it listens on nothing)
r=CLOSED
for _ in 1 2 3; do
  r="$(probe taxfiller postgres.taxfiller-data.svc 5432 app=document-worker-bg,taxfiller.io/scan-country=BG)"
  [ "$r" = OPEN ] && break
done
[ "$r" = OPEN ] && ok "document-worker-bg -> postgres allowed" || bad "document-worker-bg -> postgres got '$r'"
r="$(probe taxfiller nats.taxfiller-data.svc 4222 app=document-worker-bg,taxfiller.io/scan-country=BG)"
[ "$r" = OPEN ] && ok "document-worker-bg -> nats allowed" || bad "document-worker-bg -> nats got '$r'"
r="$(probe taxfiller seaweedfs.taxfiller-data.svc 8333 app=document-worker-bg,taxfiller.io/scan-country=BG)"
[ "$r" = OPEN ] && ok "document-worker-bg -> s3 allowed" || bad "document-worker-bg -> s3 got '$r'"
r="$(probe taxfiller redis.taxfiller-data.svc 6379 app=document-worker-bg,taxfiller.io/scan-country=BG)"
[ "$r" = CLOSED ] && ok "document-worker-bg -> redis blocked" || bad "document-worker-bg -> redis got '$r'"
r="$(probe taxfiller identity-service.taxfiller.svc 8081 app=document-worker-bg,taxfiller.io/scan-country=BG)"
[ "$r" = OPEN ] && ok "document-worker-bg -> identity allowed (flag snapshot token)" || bad "document-worker-bg -> identity got '$r'"
r="$(probe taxfiller bff.taxfiller.svc 8080 app=document-worker-bg,taxfiller.io/scan-country=BG)"
[ "$r" = CLOSED ] && ok "document-worker-bg -> bff blocked" || bad "document-worker-bg -> bff got '$r'"

r=CLOSED
for _ in 1 2 3; do
  r="$(probe taxfiller postgres.taxfiller-data.svc 5432 app=notification-service)"
  [ "$r" = OPEN ] && break
done
[ "$r" = OPEN ] && ok "notification-service -> postgres allowed" || bad "notification-service -> postgres got '$r'"
r="$(probe taxfiller nats.taxfiller-data.svc 4222 app=notification-service)"
[ "$r" = OPEN ] && ok "notification-service -> nats allowed" || bad "notification-service -> nats got '$r'"
r="$(probe taxfiller mailpit.taxfiller-data.svc 1025 app=notification-service)"
[ "$r" = OPEN ] && ok "notification-service -> smtp allowed" || bad "notification-service -> smtp got '$r'"
# a fresh pod can reach anything for an instant until the policy is programmed: a block counts once it shows
r=OPEN
for _ in 1 2 3; do
  r="$(probe taxfiller redis.taxfiller-data.svc 6379 app=notification-service)"
  [ "$r" = CLOSED ] && break
done
[ "$r" = CLOSED ] && ok "notification-service -> redis blocked" || bad "notification-service -> redis got '$r'"
r="$(probe taxfiller notification-service.taxfiller.svc 8086 app=bff)"
[ "$r" = OPEN ] && ok "bff -> notification-service allowed" || bad "bff -> notification-service got '$r'"
r="$(probe taxfiller notification-service.taxfiller.svc 8086 app=tax-engine)"
[ "$r" = CLOSED ] && ok "tax-engine -> notification-service blocked" || bad "tax-engine -> notification-service got '$r'"
r="$(probe default seaweedfs.taxfiller-data.svc 8333)"
[ "$r" = CLOSED ] && ok "default -> seaweedfs:8333 blocked" || bad "default -> seaweedfs:8333 got '$r'"

echo "== browser uploads (S3 host)"
S3=https://s3.taxfiller.localhost
c3() { curl -sS -m 15 --cacert "$CA" --resolve s3.taxfiller.localhost:443:127.0.0.1 "$@"; }
OUT="$(c3 -o /dev/null -w '%{http_code}' -X PUT --data-binary x $S3/documents/check/unsigned)"
[ "$OUT" = 403 ] && ok "unsigned PUT to the documents bucket is refused ($OUT)" || bad "unsigned PUT -> $OUT"
OUT="$(c3 -o /dev/null -w '%{http_code}' $S3/returns/x)"
[ "$OUT" = 404 ] && ok "other buckets are not routed ($OUT)" || bad "/returns/x -> $OUT"
H="$(c3 -D - -o /dev/null -X OPTIONS -H 'Origin: https://taxfiller.localhost' -H 'Access-Control-Request-Method: PUT' $S3/documents/x | tr -d '\r' | grep -i '^access-control-allow-origin')"
echo "$H" | grep -q 'https://taxfiller.localhost' && ok "CORS preflight allows the web origin" || bad "CORS preflight: '$H'"

echo "== rate limit on /login (5 per minute per IP)"
CODES=""
for _ in 1 2 3 4 5 6 7 8; do CODES="$CODES $(c -o /dev/null -w '%{http_code}' $BASE/login)"; done
echo "status codes:$CODES"
echo "$CODES" | grep -q 429 && ok "/login answers 429 after the limit" || bad "no 429 on /login"
c -D - -o /dev/null $BASE/login | tr -d '\r' | grep -iE '^(ratelimit|x-ratelimit-limit-minute)' | head -2

[ "$FAIL" = 0 ] && echo "ALL APP CHECKS PASSED" || echo "SOME APP CHECKS FAILED"
exit $FAIL
