#!/usr/bin/env bash
# Y15 probe: does Argo CD (selfHeal) revert a `kubectl rollout restart`? Restarts one Deployment of an Argo-managed
# namespace, forces Argo to compare, and prints the Application's state over time and the rollout history.
#   pnpm vm vm-argo-restart-probe.sh [namespace] [deployment]      default taxfiller-staging admin-web
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
NS="${1:-taxfiller-staging}"; D="${2:-admin-web}"; APP="${NS}-apps"
st() { kubectl -n argocd get application "$APP" -o jsonpath='{.status.sync.status}/{.status.health.status} rev={.status.sync.revision}' ; echo; }
echo "before: $(st)"; kubectl -n "$NS" get rs -l app="$D" --no-headers | awk '{print "  rs", $1, $2}'
kubectl -n "$NS" rollout restart "deployment/$D"; kubectl -n "$NS" rollout status "deployment/$D" --timeout=300s
kubectl -n argocd annotate application "$APP" argocd.argoproj.io/refresh=hard --overwrite > /dev/null
for i in 1 2 3 4 5 6; do sleep 15; echo "t+$((i*15))s: $(st)"; done
echo "annotation: $(kubectl -n "$NS" get deploy "$D" -o jsonpath='{.spec.template.metadata.annotations}')"
kubectl -n "$NS" get rs -l app="$D" --no-headers | awk '{print "  rs", $1, $2, $3}'
kubectl -n "$NS" get deploy "$D" -o jsonpath='{.metadata.managedFields[*].manager}'; echo
