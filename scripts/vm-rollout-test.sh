#!/usr/bin/env bash
# Y15: restarts every application Deployment of one namespace, one by one, and waits for each rollout. Meant to run while
# the Playwright walk (packages/e2e/tests/rollout) answers questions against the same environment: `pnpm rollout:test`
# starts both. Alone it just restarts and reports. Run (any OS; see scripts/lib/linux-host.mjs):
#   pnpm vm vm-rollout-test.sh [namespace]           default taxfiller (local-vm); taxfiller-prod, taxfiller-dev, taxfiller-staging
#   ROLLOUT_ONLY="bff client" pnpm vm vm-rollout-test.sh taxfiller      only these Deployments
#   ROLLOUT_ROUNDS=2                                  restart everything twice
# The restart is `kubectl rollout restart` (pod-template annotation kubectl.kubernetes.io/restartedAt). Nothing is deleted or
# scaled. A Deployment at 0 replicas (parked) is skipped. Edge Deployments (bff, client, kong) go last, like a real release
# (services first). For an Argo-managed namespace the Application is checked after every restart: it must stay Synced.
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
NS="${1:-taxfiller}"
TIMEOUT="${ROLLOUT_TIMEOUT:-420s}"
ROUNDS="${ROLLOUT_ROUNDS:-1}"
OUTDIR="$REPO/packages/e2e/rollout-results"
mkdir -p "$OUTDIR"
LOG="$OUTDIR/driver.log"
: >"$LOG"
say() {
  local line
  line="$(date -u +%FT%TZ) $*"
  echo "$line"
  echo "$line" >>"$LOG"
}

# taxfiller-prod -> Application taxfiller-prod-apps (Argo CD); the local-vm namespace has none
APP=""
case "$NS" in
taxfiller-prod) APP=taxfiller-prod-apps ;;
taxfiller-staging) APP=taxfiller-staging-apps ;;
taxfiller-dev) APP=taxfiller-dev-apps ;;
esac

all="$(kubectl -n "$NS" get deploy -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.spec.replicas}{" "}{.status.readyReplicas}{"\n"}{end}')"
[ -n "$all" ] || {
  echo "no Deployments in $NS"
  exit 2
}
inner=""
edge=""
while read -r name replicas ready; do
  [ -n "$name" ] || continue
  if [ -n "${ROLLOUT_ONLY:-}" ] && ! echo " $ROLLOUT_ONLY " | grep -q " $name "; then continue; fi
  if [ "${replicas:-0}" = "0" ]; then
    say "skip $name (0 replicas, parked)"
    continue
  fi
  # a Deployment that is not serving before the test (image never built, crash loop) would only be reported as a failure
  if [ "${ready:-0}" = "0" ]; then
    say "skip $name (no ready replica before the test)"
    continue
  fi
  case "$name" in bff | client | kong | admin-web) edge="$edge $name" ;; *) inner="$inner $name" ;; esac
done <<<"$all"
ORDER="$inner $edge"

argo_state() { [ -n "$APP" ] && kubectl -n argocd get application "$APP" -o jsonpath='{.status.sync.status}/{.status.health.status}' 2>/dev/null; }

say "namespace $NS, order:$ORDER"
[ -n "$APP" ] && say "argo $APP before: $(argo_state)"
FAIL=0
DRIFT=0
N=0
printf '%-24s %-10s %-8s %s\n' deployment result seconds argo >"$OUTDIR/driver-table.txt"
for round in $(seq 1 "$ROUNDS"); do
  for d in $ORDER; do
    t0=$(date +%s)
    say "restart $d (round $round)"
    kubectl -n "$NS" rollout restart "deployment/$d" >/dev/null || {
      say "FAILED to restart $d"
      FAIL=1
      continue
    }
    if kubectl -n "$NS" rollout status "deployment/$d" --timeout="$TIMEOUT" >/dev/null; then res=ok; else
      res=TIMEOUT
      FAIL=1
    fi
    secs=$(($(date +%s) - t0))
    st="$(argo_state)"
    case "$st" in "" | Synced/*) ;; *) DRIFT=1 ;; esac
    say "ready $d: $res in ${secs}s ${st:+(argo $st)}"
    printf '%-24s %-10s %-8s %s\n' "$d" "$res" "$secs" "$st" >>"$OUTDIR/driver-table.txt"
    N=$((N + 1))
  done
done
say "done: $N rollouts, failures=$FAIL"
if [ -n "$APP" ]; then
  sleep 20
  say "argo $APP after (20 s later): $(argo_state)"
  [ "$DRIFT" = 1 ] && say "NOTE: Argo CD showed drift during or after a restart; see docs/testing/zero-downtime.md"
fi
echo
cat "$OUTDIR/driver-table.txt"
echo "--- pods"
kubectl -n "$NS" get pods --no-headers | awk '{print $1, $2, $3, $4}'
exit "$FAIL"
