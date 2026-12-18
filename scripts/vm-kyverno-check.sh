#!/usr/bin/env bash
# Y11: runs the Kyverno CLI (container, pinned version) with the cluster policies of deploy/platform/kyverno/policies
# and the exceptions of deploy/platform/kyverno/exceptions against the rendered manifests of every environment
# (overlays dev, staging, prod, local-vm and the platform folders gitea and headlamp). Nothing is applied to a cluster.
# Exit 1 when a resource violates a policy that is not excepted, whatever the mode of its environment: in dev and
# local-vm the policies only report in the cluster, but the manifests are meant to pass everywhere, so a violation is
# a defect (or needs an exception with a reason).
#   pnpm vm vm-kyverno-check.sh [env ...]     default: all targets
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
KYVERNO_CLI="${KYVERNO_CLI:-reg.kyverno.io/kyverno/kyverno-cli:v1.20.0}"
POL="$REPO/deploy/platform/kyverno"
TMP="$(mktemp -d)"
chmod 755 "$TMP" # the CLI container runs as a non-root user
trap 'rm -rf "$TMP"' EXIT

declare -A TARGETS=(
  [dev]=deploy/k8s/overlays/dev
  [staging]=deploy/k8s/overlays/staging
  [prod]=deploy/k8s/overlays/prod
  [local - vm]=deploy/k8s/overlays/local-vm
  [gitea]=deploy/platform/gitea
  [headlamp]=deploy/platform/headlamp
)
wanted=("$@")
[ ${#wanted[@]} -gt 0 ] || wanted=(dev staging prod local-vm gitea headlamp)

# the signature policy needs the registry (it resolves tags to digests): the CLI cannot check it offline, so it is left out
policies=()
for f in "$POL"/policies/*.yaml; do
  case "$(basename "$f")" in verify-images.yaml | kustomization.yaml) ;; *) policies+=("/kyverno/policies/$(basename "$f")") ;; esac
done

fail=0
for name in "${wanted[@]}"; do
  # only the kinds that carry a pod template: the CLI cannot map CRD kinds (Certificate, Application) without a cluster
  kubectl kustomize "$REPO/${TARGETS[$name]}" | awk -v RS='\n---\n' -v ORS='\n---\n' \
    '/(^|\n)kind: (Deployment|StatefulSet|DaemonSet|Job|CronJob|Pod)\n/' >"$TMP/$name.yaml"
  echo "== $name (${TARGETS[$name]})"
  set +e
  # the exceptions are an optional argument: skipped while the folder holds none
  exc=()
  [ -f "$POL/exceptions/exceptions.yaml" ] && exc=(--exceptions /kyverno/exceptions/exceptions.yaml)
  docker run --rm -v "$POL:/kyverno:ro" -v "$TMP:/render:ro" "$KYVERNO_CLI" apply "${policies[@]}" \
    --resource "/render/$name.yaml" "${exc[@]}" >"$TMP/$name.out" 2>&1
  set -e
  grep -vE '^\s*$' "$TMP/$name.out" | head -"${MAX_LINES:-80}"
  if grep -qE "fail: [1-9]|error: [1-9]" "$TMP/$name.out"; then fail=1; fi
done
exit $fail
