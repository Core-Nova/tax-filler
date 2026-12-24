#!/usr/bin/env bash
# Read-only check before the switch to Sealed Secrets (S13, runbook 5.6): does each Secret of an environment in the cluster
# hold exactly what its git-ignored env file says? scripts/vm-k8s-env-secrets.sh never replaces an existing
# data-credentials Secret, so the file and the cluster may differ, and sealing the file would then change a database
# password. Prints key NAMES only (same, differs, only in the cluster, only in the file); never a value. Changes nothing.
#   pnpm vm vm-k8s-secrets-compare.sh <dev|staging|prod|local-vm>
# Exit 0 when everything matches, 1 when something differs or a Secret is missing, 2 on a usage error.
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
# shellcheck source=lib/sealed-secrets-map.sh
source <(tr -d '\r' <"$REPO/scripts/lib/sealed-secrets-map.sh")
ENV_NAME="${1:-}"
case " $SEALED_ENVS " in *" $ENV_NAME "*) [ -n "$ENV_NAME" ] ;; *) false ;; esac || {
  echo "usage: vm-k8s-secrets-compare.sh <dev|staging|prod|local-vm>" >&2
  exit 2
}
SRC="${SEALED_SECRETS_SRC:-$REPO/deploy/k8s/overlays/$ENV_NAME}"
TEMPLATE='{{range $k, $v := .data}}{{$k}}{{"\t"}}{{$v}}{{"\n"}}{{end}}'

# Compares Secret $2 in namespace $1 with env file $3; prints one summary line; returns 1 on any difference.
compare_one() {
  local ns="$1" name="$2" file="$3" live entry key same=0 differs="" only_file="" only_live=""
  declare -A want=()
  if ! live="$(kubectl -n "$ns" get secret "$name" -o go-template="$TEMPLATE" 2>/dev/null)"; then
    echo "$ns/$name: not in the cluster"
    return 1
  fi
  while IFS= read -r entry; do
    want["${entry%%$'\t'*}"]="$(printf '%s' "${entry#*$'\t'}" | base64 | tr -d '\n')"
  done < <(env_entries "$file")
  while IFS= read -r entry; do
    [ -n "$entry" ] || continue
    key="${entry%%$'\t'*}"
    if [ -z "${want[$key]+set}" ]; then
      only_live="$only_live $key"
    elif [ "${want[$key]}" = "${entry#*$'\t'}" ]; then
      same=$((same + 1))
    else
      differs="$differs $key"
    fi
    unset 'want[$key]'
  done <<<"$live"
  only_file="${!want[*]}"
  echo "$ns/$name: $same same${differs:+; differs:$differs}${only_live:+; only in the cluster:$only_live}${only_file:+; only in the file: $only_file}"
  [ -z "$differs$only_live$only_file" ]
}

status=0
while read -r ns name envf _; do
  if [ ! -f "$SRC/$envf" ]; then
    echo "$ns/$name: missing $envf"
    status=1
    continue
  fi
  env_entries "$SRC/$envf" >/dev/null || exit 1
  compare_one "$ns" "$name" "$SRC/$envf" || status=1
done < <(sealed_secret_map "$ENV_NAME")
if [ "$status" -eq 0 ]; then
  echo "every Secret matches its env file: sealing will not change a value"
else
  echo "differences found: fix the env file (from the cluster, without printing values) before sealing" >&2
fi
exit "$status"
