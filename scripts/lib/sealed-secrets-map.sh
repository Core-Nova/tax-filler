#!/usr/bin/env bash
# Sourced by scripts/vm-k8s-seal-secrets.sh and scripts/vm-k8s-secrets-compare.sh (S13): which Secret of an environment is
# made from which git-ignored env file, and which sealed file holds its SealedSecret. It mirrors what
# scripts/vm-k8s-env-secrets.sh (dev, staging, prod) and the secretGenerator of overlays/local-vm create today: same names,
# namespaces and keys. A Secret added there must be added here too (deploy/platform/sealed-secrets/README.md).

# The environments the map knows (read by the scripts that source this file).
# shellcheck disable=SC2034
SEALED_ENVS="dev staging prod local-vm"

# Prints one line per Secret of environment $1: "<namespace> <name> <env file> <sealed file>", the two files relative to
# deploy/k8s/overlays/<env>. Returns 2 for an unknown environment.
sealed_secret_map() {
  local env="$1" app data out_app out_data
  case "$env" in
  local-vm)
    app=taxfiller data=taxfiller-data out_app=sealed-secrets.yaml out_data=sealed-secrets.yaml
    ;;
  dev | staging | prod)
    app="taxfiller-$env" data="taxfiller-$env-data"
    out_app=apps/sealed-secrets.yaml out_data=data/sealed-secrets.yaml
    ;;
  *) return 2 ;;
  esac
  printf '%s\n' \
    "$data data-credentials secrets.env $out_data" \
    "$data nats-credentials nats-secrets.env $out_data" \
    "$app data-credentials secrets.env $out_app" \
    "$app app-credentials app-secrets.env $out_app" \
    "$app nats-credentials nats-secrets.env $out_app"
}

# Prints "<key>" then a tab then "<value>" for each entry of env file $1, as kubectl --from-env-file reads it: leading white
# space dropped, blank lines and lines starting with # skipped, a trailing CR dropped, the value is everything after the
# first "=". Refuses (return 1, message on stderr with the line number only) a line without "=", a key that is not a valid
# Secret key and a key given twice, which kubectl refuses too. Callers must never print the value.
env_entries() {
  local file="$1" line key n=0 seen=" "
  while IFS= read -r line || [ -n "$line" ]; do
    n=$((n + 1))
    line="${line%$'\r'}"
    line="${line#"${line%%[![:space:]]*}"}"
    case "$line" in '' | '#'*) continue ;; esac
    if [[ "$line" != *=* ]]; then
      echo "$file:$n: no '=' (kubectl would read the value from its own environment): refused" >&2
      return 1
    fi
    key="${line%%=*}"
    if [[ ! "$key" =~ ^[-._a-zA-Z0-9]+$ ]] || [[ "$seen" == *" $key "* ]]; then
      echo "$file:$n: key '$key' is not a valid Secret key or is given twice: refused" >&2
      return 1
    fi
    seen="$seen$key "
    printf '%s\t%s\n' "$key" "${line#*=}"
  done <"$file"
}
