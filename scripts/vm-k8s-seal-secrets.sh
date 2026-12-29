#!/usr/bin/env bash
# Seals the git-ignored env files of one environment into SealedSecret manifests (S13) that can be committed: one
# SealedSecret per Secret that scripts/vm-k8s-env-secrets.sh (dev, staging, prod) or the local-vm secretGenerator creates
# today, same names, namespaces and keys (map: scripts/lib/sealed-secrets-map.sh). Nothing is applied to the cluster.
#   pnpm vm vm-k8s-seal-secrets.sh <dev|staging|prod|local-vm> [--cert FILE] [--out DIR]
#     --cert FILE  seal offline against this public certificate (kubeseal --cert), e.g. the committed
#                  deploy/platform/sealed-secrets/pub-cert.pem; without it kubeseal fetches the certificate from the
#                  controller (namespace sealed-secrets, name sealed-secrets-controller) and needs the cluster
#     --out DIR    write below DIR instead of deploy/k8s/overlays/<env> (same relative paths); used by the tests
# Environment: REPO (the checkout), SEALED_SECRETS_SRC (folder of the env files, default the overlay; tests point it at
# made-up files), KUBESEAL (the kubeseal binary).
# Output: overlays/<env>/data/sealed-secrets.yaml and apps/sealed-secrets.yaml (local-vm: overlays/local-vm/sealed-secrets.yaml).
# The plain Secret exists only in a pipe into kubeseal; no value is printed, and a file is written only after every
# document in it is a SealedSecret and no value of the env files appears in it. Runbook section 5.6.
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
KUBESEAL="${KUBESEAL:-kubeseal}"
CONTROLLER_NS="${SEALED_SECRETS_NAMESPACE:-sealed-secrets}"
CONTROLLER_NAME="${SEALED_SECRETS_CONTROLLER:-sealed-secrets-controller}"
# values shorter than this are not searched for in the output (key ids like k1, the user name postgres)
MIN_LEAK_LEN=12
ENV_NAME="" CERT="" OUT=""

usage() {
  echo "usage: vm-k8s-seal-secrets.sh <dev|staging|prod|local-vm> [--cert FILE] [--out DIR]" >&2
  exit 2
}

parse_args() {
  [ "$#" -ge 1 ] || usage
  ENV_NAME="$1"
  shift
  while [ "$#" -gt 0 ]; do
    [ "$#" -ge 2 ] && [ -n "$2" ] || usage
    case "$1" in
    --cert) CERT="$2" ;;
    --out) OUT="$2" ;;
    *) usage ;;
    esac
    shift 2
  done
  case " $SEALED_ENVS " in *" $ENV_NAME "*) ;; *) usage ;; esac
  # a relative --cert that is not found here is taken from the repository root (pnpm vm may start in another folder)
  if [ -n "$CERT" ] && [ ! -e "$CERT" ] && [ -e "$REPO/$CERT" ]; then CERT="$REPO/$CERT"; fi
  if [ -n "$CERT" ] && ! grep -q -- '-----BEGIN CERTIFICATE-----' "$CERT" 2>/dev/null; then
    echo "--cert $CERT: not a readable PEM certificate" >&2
    exit 2
  fi
  OUT="${OUT:-$REPO/deploy/k8s/overlays/$ENV_NAME}"
}

# The plain Secret $2 in namespace $1 from env file $3, as YAML on stdout (into the kubeseal pipe only). The template
# annotations are copied to the Secret. The managed annotation lets later SealedSecret updates replace it, and
# skip-set-owner-references keeps the Secret when its SealedSecret is deleted, so a roll-back never deletes a Secret.
secret_yaml() {
  local entry
  printf 'apiVersion: v1\nkind: Secret\ntype: Opaque\nmetadata:\n  name: %s\n  namespace: %s\n' "$2" "$1"
  printf '  annotations:\n    sealedsecrets.bitnami.com/managed: "true"\n'
  printf '    sealedsecrets.bitnami.com/skip-set-owner-references: "true"\ndata:\n'
  while IFS= read -r entry; do
    printf '  %s: %s\n' "${entry%%$'\t'*}" "$(printf '%s' "${entry#*$'\t'}" | base64 | tr -d '\n')"
  done < <(env_entries "$3")
}

seal_one() { # namespace name env-file
  local args=(--format yaml --scope strict)
  if [ -n "$CERT" ]; then
    args+=(--cert "$CERT")
  else
    args+=(--controller-namespace "$CONTROLLER_NS" --controller-name "$CONTROLLER_NAME")
  fi
  env_entries "$3" >/dev/null || exit 1
  secret_yaml "$@" | "$KUBESEAL" "${args[@]}"
}

# The values of the env files given (at least MIN_LEAK_LEN long) and their base64, one per line, for grep -F -f.
leak_patterns() {
  local f entry value
  for f in "$@"; do
    while IFS= read -r entry; do
      value="${entry#*$'\t'}"
      [ "${#value}" -ge "$MIN_LEAK_LEN" ] || continue
      printf '%s\n' "$value"
      printf '%s' "$value" | base64 | tr -d '\n'
      printf '\n'
    done < <(env_entries "$f")
  done
}

# Refuses (exit 1) unless file $1 holds exactly $2 documents, all of kind SealedSecret, and none of the values of the env
# files $3... in plain or base64 form.
check_sealed() {
  local file="$1" want="$2"
  shift 2
  local kinds sealed
  kinds="$(grep -c '^kind:' "$file" || true)"
  sealed="$(grep -c '^kind: SealedSecret$' "$file" || true)"
  if [ "$kinds" != "$want" ] || [ "$sealed" != "$want" ]; then
    echo "refused: kubeseal output is not $want SealedSecret document(s) (kinds: $kinds, sealed: $sealed); nothing written" >&2
    exit 1
  fi
  if grep -q -F -f <(leak_patterns "$@") "$file"; then
    echo "refused: a value of the env files appears in the kubeseal output; nothing written" >&2
    exit 1
  fi
}

# Seals every Secret of the map whose sealed file is $1 into that file (written through a temporary file).
write_sealed_file() {
  local rel="$1" target="$OUT/$1" ns name envf out count=0 sources=()
  mkdir -p "$(dirname "$target")"
  tmp="$(mktemp "$target.XXXXXX")"
  trap 'rm -f "$tmp"' EXIT # tmp is not local: the trap runs after the function's variables are gone
  printf '# SealedSecrets of environment "%s", made by scripts/vm-k8s-seal-secrets.sh (S13). Safe to commit; re-run\n' "$ENV_NAME" >"$tmp"
  printf '# the script after changing an env file. Only the controller of the cluster can decrypt them.\n' >>"$tmp"
  while read -r ns name envf out; do
    [ "$out" = "$rel" ] || continue
    printf -- '---\n' >>"$tmp"
    seal_one "$ns" "$name" "$SRC/$envf" >>"$tmp"
    count=$((count + 1))
    sources+=("$SRC/$envf")
    echo "sealed $ns/$name from $envf ($(env_entries "$SRC/$envf" | wc -l | tr -d ' ') keys)"
  done < <(sealed_secret_map "$ENV_NAME")
  check_sealed "$tmp" "$count" "${sources[@]}"
  mv "$tmp" "$target"
  trap - EXIT
  echo "wrote ${target#"$REPO"/}"
}

# Fails before any sealing when an env file is missing; names (only) the keys the .example has and the file lacks.
check_sources() {
  local envf key keys
  for envf in $(sealed_secret_map "$ENV_NAME" | awk '{print $3}' | sort -u); do
    if [ ! -f "$SRC/$envf" ]; then
      echo "missing $SRC/$envf: create it first (scripts/vm-k8s-env-secrets.sh, or vm-k8s-apps.sh for local-vm)" >&2
      exit 1
    fi
    keys=" $(env_entries "$SRC/$envf" | cut -f1 | tr '\n' ' ')" || exit 1
    [ -f "$SRC/$envf.example" ] || continue
    for key in $(env_entries "$SRC/$envf.example" | cut -f1); do
      [[ "$keys" == *" $key "* ]] || echo "warning: $envf has no key $key (the .example has it)" >&2
    done
  done
}

# shellcheck source=lib/sealed-secrets-map.sh
source <(tr -d '\r' <"$REPO/scripts/lib/sealed-secrets-map.sh")
parse_args "$@"
SRC="$REPO/deploy/k8s/overlays/$ENV_NAME"
SRC="${SEALED_SECRETS_SRC:-$SRC}"
command -v "$KUBESEAL" >/dev/null 2>&1 || {
  echo "kubeseal not found (pinned install: scripts/vm-k8s-sealed-secrets.sh --kubeseal)" >&2
  exit 1
}
check_sources
for rel in $(sealed_secret_map "$ENV_NAME" | awk '{print $4}' | sort -u); do
  write_sealed_file "$rel"
done
