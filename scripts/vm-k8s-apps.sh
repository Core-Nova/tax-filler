#!/usr/bin/env bash
# Applies the local-vm overlay (data + applications) and waits for the app rollouts. Idempotent.
#   vm-k8s-apps.sh [--restart]     --restart re-pulls the :dev images (rollout restart) after a rebuild
# Build and push the images first: scripts/docker-build-all.sh --push
# Run (any OS; see scripts/lib/linux-host.mjs):
#   pnpm vm vm-k8s-apps.sh
set -euo pipefail
export KUBECONFIG="$HOME/.kube/config"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
OVERLAY="$REPO/deploy/k8s/overlays/local-vm"
APPS="identity-service tax-engine filing-service submission-service document-service document-worker-bg notification-service practice-service work-service conversation-service compliance-service accounting-service insights-service billing-service admin-service audit-service bff client admin-web kong"

for f in secrets.env app-secrets.env nats-secrets.env; do
  if [ ! -f "$OVERLAY/$f" ]; then
    : >"$OVERLAY/$f"
    echo "created $f from the example"
  fi
  # add keys the example has and the file lacks (new releases); CHANGE_ME becomes a random value
  [ -s "$OVERLAY/$f" ] && [ -n "$(tail -c1 "$OVERLAY/$f")" ] && echo >>"$OVERLAY/$f"
  while IFS= read -r line; do
    key="${line%%=*}"
    case "$line" in '' | '#'*) continue ;; esac
    grep -q "^$key=" "$OVERLAY/$f" && continue
    # a 32-byte AES key in base64 (filing field encryption); replaced before the plain CHANGE_ME, as in
    # vm-k8s-env-secrets.sh (else the key would be hex plus "_B64_32" and filing-service would not start)
    if [[ "$line" == *CHANGE_ME_B64_32* ]]; then line="${line//CHANGE_ME_B64_32/$(openssl rand -base64 32)}"; fi
    # a NATS password (P06a): NATS parses it from the environment, so it must start with a letter
    if [[ "$line" == *CHANGE_ME_NATS* ]]; then line="${line//CHANGE_ME_NATS/nats-$(openssl rand -hex 16)}"; fi
    if [[ "$line" == *CHANGE_ME* ]]; then line="${line//CHANGE_ME/$(openssl rand -hex 16)}"; fi
    printf '%s\n' "$line" >>"$OVERLAY/$f"
    echo "added $key to $f"
  done <"$OVERLAY/$f.example"
done

# a Job cannot be changed in place, so an apply after its manifest changed fails: the finished one is removed and
# made again by the apply (it creates the buckets that are missing and leaves the others)
kubectl -n taxfiller-data delete job seaweedfs-buckets --ignore-not-found
kubectl apply -k "$OVERLAY"

# the init script of postgres runs only on an empty volume: run it again (it is idempotent) so a service
# added later gets its role and database. Read from the ConfigMap just applied, not the mounted copy, which
# the kubelet refreshes only after a while.
kubectl -n taxfiller-data rollout status statefulset/postgres --timeout=300s
kubectl -n taxfiller-data get configmap postgres-init -o jsonpath='{.data.01-service-databases\.sh}' |
  kubectl -n taxfiller-data exec -i postgres-0 -- sh

if [ "${1:-}" = "--restart" ]; then
  for a in $APPS; do kubectl -n taxfiller rollout restart deploy/$a; done
fi

# identity first: the others fetch its signing keys, but they retry, so order is only for tidy output
for a in $APPS; do
  kubectl -n taxfiller rollout status deploy/$a --timeout=400s
done
kubectl -n taxfiller get pods,svc,ingress,networkpolicy
kubectl top nodes 2>&1 || true
