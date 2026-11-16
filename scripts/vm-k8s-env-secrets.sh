#!/usr/bin/env bash
# Creates the namespaces and the credential Secrets of one environment (dev, staging or prod).
# Idempotent: existing Secrets are left alone. Values are random and kept in the git-ignored files
# deploy/k8s/overlays/<env>/secrets.env and app-secrets.env (made from the .example files, every
# CHANGE_ME replaced). The Secrets are not in git and Argo CD does not manage them.
#   wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/.../scripts/vm-k8s-env-secrets.sh | REPO=/mnt/c/... bash -s -- prod"
# REPO is the checkout that holds deploy/k8s/overlays (default: the main checkout).
set -euo pipefail
export KUBECONFIG="$HOME/.kube/config"
ENV="${1:?usage: vm-k8s-env-secrets.sh dev|staging|prod}"
REPO="${REPO:-/mnt/c/Users/fiher/coding/tax-filler}"
DIR="$REPO/deploy/k8s/overlays/$ENV"
APP="taxfiller-$ENV"
DATA="taxfiller-$ENV-data"
[ -d "$DIR" ] || { echo "no overlay $DIR" >&2; exit 1; }

for f in secrets.env app-secrets.env; do
  if [ ! -f "$DIR/$f" ]; then
    while IFS= read -r line; do
      if [[ "$line" == *CHANGE_ME* ]]; then line="${line//CHANGE_ME/$(openssl rand -hex 16)}"; fi
      printf '%s\n' "$line"
    done < "$DIR/$f.example" > "$DIR/$f"
    echo "created $f with random values"
  fi
done

for ns in "$APP" "$DATA"; do
  kubectl create namespace "$ns" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
done

make_secret() { # namespace name env-file
  if kubectl -n "$1" get secret "$2" >/dev/null 2>&1; then echo "secret $1/$2 exists"; return; fi
  kubectl -n "$1" create secret generic "$2" --from-env-file="$3"
}
make_secret "$DATA" data-credentials "$DIR/secrets.env"
make_secret "$APP" data-credentials "$DIR/secrets.env"
make_secret "$APP" app-credentials "$DIR/app-secrets.env"
