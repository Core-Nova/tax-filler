#!/usr/bin/env bash
# Smoke-runs the five images inside the VM on alternate ports; removes every container it starts.
set -u
cleanup() { docker rm -f sm-identity sm-engine sm-filing sm-bff sm-client >/dev/null 2>&1; }
trap cleanup EXIT
cleanup
run() {
  n=$1
  shift
  docker run -d --name "$n" "$@" >/dev/null
}
run sm-engine --network host -e SERVER_PORT=18083 -e IDENTITY_JWKS_URI=http://127.0.0.1:1/jwks taxfiller/tax-engine:dev
run sm-identity --network host -e SERVER_PORT=18081 taxfiller/identity-service:dev
run sm-filing --network host -e SERVER_PORT=18084 -e IDENTITY_JWKS_URI=http://127.0.0.1:1/jwks taxfiller/filing-service:dev
run sm-bff --network host -e PORT=18080 taxfiller/bff:dev
run sm-client --network host taxfiller/client:dev sh -c "sed 's/listen 8080/listen 18090/' /etc/nginx/conf.d/default.conf > /tmp/d.conf && exec nginx -c /dev/stdin <<< ''" 2>/dev/null || true
docker rm -f sm-client >/dev/null 2>&1
docker run -d --name sm-client -p 18090:8080 taxfiller/client:dev >/dev/null
sleep 45
chk() {
  printf '%s %s -> ' "$1" "$2"
  curl -s -o /dev/null -w '%{http_code}\n' -m 5 "$2"
}
chk tax-engine http://localhost:18083/actuator/health
chk identity http://localhost:18081/actuator/health
chk filing http://localhost:18084/actuator/health
chk bff http://localhost:18080/api/v1/health
chk client-root http://localhost:18090/
chk client-signup http://localhost:18090/sign-up
chk client-deep http://localhost:18090/nope/deep
for c in sm-engine sm-identity sm-filing sm-bff; do
  echo "--- $c"
  docker logs --tail 4 $c 2>&1
done
echo "user: $(docker exec sm-engine id -u)"
docker exec sm-client sh -c 'grep -o "localhost:8080" -r /usr/share/nginx/html/_expo | head -2; ls /usr/share/nginx/html'
