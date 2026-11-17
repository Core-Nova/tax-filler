#!/usr/bin/env bash
# Applies the local-vm overlay (data + applications) and waits for the app rollouts. Idempotent.
#   vm-k8s-apps.sh [--restart]     --restart re-pulls the :dev images (rollout restart) after a rebuild
# Build and push the images first: scripts/docker-build-all.sh --push
# Run from Windows:
#   wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-apps.sh | bash"
set -euo pipefail
export KUBECONFIG="$HOME/.kube/config"
REPO=/mnt/c/Users/fiher/coding/tax-filler
OVERLAY="$REPO/deploy/k8s/overlays/local-vm"
APPS="identity-service tax-engine filing-service submission-service bff client admin-web kong"

for f in secrets.env app-secrets.env; do
  if [ ! -f "$OVERLAY/$f" ]; then
    : > "$OVERLAY/$f"
    echo "created $f from the example"
  fi
  # add keys the example has and the file lacks (new releases); CHANGE_ME becomes a random value
  [ -s "$OVERLAY/$f" ] && [ -n "$(tail -c1 "$OVERLAY/$f")" ] && echo >> "$OVERLAY/$f"
  while IFS= read -r line; do
    key="${line%%=*}"
    case "$line" in ''|'#'*) continue;; esac
    grep -q "^$key=" "$OVERLAY/$f" && continue
    if [[ "$line" == *CHANGE_ME* ]]; then line="${line//CHANGE_ME/$(openssl rand -hex 16)}"; fi
    printf '%s\n' "$line" >> "$OVERLAY/$f"
    echo "added $key to $f"
  done < "$OVERLAY/$f.example"
done

kubectl apply -k "$OVERLAY"

if [ "${1:-}" = "--restart" ]; then
  for a in $APPS; do kubectl -n taxfiller rollout restart deploy/$a; done
fi

# identity first: the others fetch its signing keys, but they retry, so order is only for tidy output
for a in $APPS; do
  kubectl -n taxfiller rollout status deploy/$a --timeout=400s
done
kubectl -n taxfiller get pods,svc,ingress,networkpolicy
kubectl top nodes 2>&1 || true
