#!/usr/bin/env bash
# Checks the k3s cluster inside the VM. Exit code 0 = all checks passed.
# Run from Windows:
#   wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-check.sh | bash"
export KUBECONFIG="$HOME/.kube/config"
REPO=/mnt/c/Users/fiher/coding/tax-filler
CA="$REPO/deploy/k8s/local-ca.crt"
FAIL=0
ok() { echo "PASS  $*"; }
bad() { echo "FAIL  $*"; FAIL=1; }

echo "== node"; kubectl get nodes -o wide
echo "== pods"; kubectl get pods -A
echo "== top"; kubectl top nodes 2>&1 || true

NOT_READY="$(kubectl get pods -A --no-headers | grep -vE 'Completed' | awk '{split($3,a,"/"); if (a[1]!=a[2] || $4!="Running") print $1"/"$2}')"
[ -z "$NOT_READY" ] && ok "all pods Running/Ready" || bad "pods not ready: $NOT_READY"

echo "== postgres databases"
DBS="$(kubectl -n taxfiller-data exec postgres-0 -- sh -c 'psql -U "$POSTGRES_USER" -tAc "select datname from pg_database order by 1"' 2>&1)"
MISSING=""
for d in identity filing document submission audit notification admin; do echo "$DBS" | grep -qx "$d" || MISSING="$MISSING $d"; done
[ -z "$MISSING" ] && ok "six service databases present" || bad "missing databases:$MISSING"

echo "== network policy"
probe() { # namespace, host, port
  kubectl -n "$1" run "probe-$RANDOM" --rm -i --restart=Never --quiet --image=redis:7-alpine --command -- \
    sh -c "nc -z -w 4 $2 $3 && echo OPEN || echo CLOSED" </dev/null 2>/dev/null | grep -Eo 'OPEN|CLOSED' | tail -1
}
for target in "postgres.taxfiller-data 5432" "redis.taxfiller-data 6379"; do
  set -- $target
  r=CLOSED; for try in 1 2 3; do r="$(probe taxfiller "$1" "$2")"; [ "$r" = OPEN ] && break; done; [ "$r" = OPEN ] && ok "taxfiller -> $1:$2 reachable" || bad "taxfiller -> $1:$2 got '$r'"
  r="$(probe default "$1" "$2")"; [ "$r" = CLOSED ] && ok "default -> $1:$2 blocked" || bad "default -> $1:$2 got '$r'"
done

echo "== https taxfiller.localhost (inside the VM)"
OUT="$(curl -sS -m 15 --cacert "$CA" --resolve taxfiller.localhost:443:127.0.0.1 -o /dev/null -w 'http=%{http_code} verify=%{ssl_verify_result}' https://taxfiller.localhost/ 2>&1)"
echo "$OUT"
echo "$OUT" | grep -q 'verify=0' && ok "TLS handshake verified against the local CA (HTTP status shown above; 404 is expected before the apps exist)" || bad "TLS check"

echo "== registry"
CAT="$(curl -sS -m 10 http://localhost:5000/v2/_catalog 2>&1)"; echo "$CAT"
echo "$CAT" | grep -q repositories && ok "registry answers" || bad "registry"

[ "$FAIL" = 0 ] && echo "ALL CHECKS PASSED" || echo "SOME CHECKS FAILED"
exit $FAIL
