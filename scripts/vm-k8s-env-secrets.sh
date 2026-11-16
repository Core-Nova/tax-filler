#!/usr/bin/env bash
# Creates the namespaces and the credential Secrets of one environment (dev, staging or prod).
# Idempotent: the Secrets are re-applied from the env files. Values are random and kept in the git-ignored files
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
  [ -f "$DIR/$f" ] || { : > "$DIR/$f"; echo "created $f"; }
  # add the keys the example has and the file lacks (a release that needs new secrets), random values
  [ -s "$DIR/$f" ] && [ -n "$(tail -c1 "$DIR/$f")" ] && echo >> "$DIR/$f"
  while IFS= read -r line; do
    key="${line%%=*}"
    case "$line" in ''|'#'*) continue;; esac
    grep -q "^$key=" "$DIR/$f" && continue
    # a 32-byte AES key in base64 (filing field encryption); must be replaced before the plain CHANGE_ME
    if [[ "$line" == *CHANGE_ME_B64_32* ]]; then line="${line//CHANGE_ME_B64_32/$(openssl rand -base64 32)}"; fi
    if [[ "$line" == *CHANGE_ME* ]]; then line="${line//CHANGE_ME/$(openssl rand -hex 16)}"; fi
    printf '%s\n' "$line" >> "$DIR/$f"
    echo "added $key to $f"
  done < "$DIR/$f.example"
done

for ns in "$APP" "$DATA"; do
  kubectl create namespace "$ns" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
done

# create or update: the env file is the source of truth, so a key added to it reaches the Secret
make_secret() { # namespace name env-file
  kubectl -n "$1" create secret generic "$2" --from-env-file="$3" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
  echo "secret $1/$2 applied"
}
# database passwords are set inside PostgreSQL when it first starts: an existing data-credentials
# Secret is never replaced, so a lost secrets.env cannot lock the services out of their databases
keep_secret() { # namespace name env-file
  if kubectl -n "$1" get secret "$2" >/dev/null 2>&1; then echo "secret $1/$2 exists, kept"; return; fi
  make_secret "$@"
}
keep_secret "$DATA" data-credentials "$DIR/secrets.env"
keep_secret "$APP" data-credentials "$DIR/secrets.env"
make_secret "$APP" app-credentials "$DIR/app-secrets.env"
