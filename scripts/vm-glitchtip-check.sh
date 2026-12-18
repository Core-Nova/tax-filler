#!/usr/bin/env bash
# OP01: offline checks of deploy/platform/glitchtip (nothing is installed):
#   1. kubectl kustomize of the folder and of ingress/, kubeconform -strict,
#   2. the Kyverno CLI with the policies of Y11 (images, resources, pod security) on the rendered workloads,
#   3. no secret value in the folder: the env template has empty values and no manifest holds a literal password.
#   pnpm vm vm-glitchtip-check.sh
# Needs Docker Engine, the internet (images, schemas) and kubectl, kubeconform in the VM.
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
G="$REPO/deploy/platform/glitchtip"
KYVERNO_CLI="${KYVERNO_CLI:-reg.kyverno.io/kyverno/kyverno-cli:v1.20.0}"
TMP="$(mktemp -d)"
chmod 755 "$TMP"
trap 'rm -rf "$TMP"' EXIT

echo "== kustomize"
kubectl kustomize "$G" >"$TMP/glitchtip.yaml"
kubectl kustomize "$G/ingress" >"$TMP/glitchtip-ingress.yaml"
for f in glitchtip glitchtip-ingress; do echo "$f: $(grep -c '^kind:' "$TMP/$f.yaml") objects"; done

echo "== kubeconform"
kubeconform -strict -ignore-missing-schemas -summary \
  -schema-location default \
  -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json' \
  "$TMP/glitchtip.yaml" "$TMP/glitchtip-ingress.yaml"

echo "== secrets stay out of git"
if grep -nE '^[A-Z_]+=.+' "$G/glitchtip.env.example"; then
  echo "glitchtip.env.example must keep its values empty" >&2
  exit 1
fi
if grep -nE 'postgres://[^:]+:[^@$]+@|(PASSWORD|SECRET_KEY)[^:]*:[[:space:]]*[^{[:space:]]' "$TMP/glitchtip.yaml"; then
  echo "a manifest holds a literal secret (use the Secret glitchtip-secrets)" >&2
  exit 1
fi
grep -q 'ENABLE_USER_REGISTRATION, value: .False.' "$G/glitchtip.yaml" || {
  echo "registration must stay closed (ENABLE_USER_REGISTRATION False)" >&2
  exit 1
}

echo "== kyverno policies on the rendered workloads"
awk -v RS='\n---\n' -v ORS='\n---\n' '/(^|\n)kind: (Deployment|StatefulSet|DaemonSet|Job|CronJob|Pod)\n/' "$TMP/glitchtip.yaml" >"$TMP/workloads.yaml"
mkdir -p "$TMP/pol"
policies=()
for f in "$REPO"/deploy/platform/kyverno/policies/*.yaml; do
  case "$(basename "$f")" in verify-images.yaml | kustomization.yaml) ;; *)
    cp "$f" "$TMP/pol/"
    policies+=("/pol/$(basename "$f")")
    ;;
  esac
done
chmod -R a+rX "$TMP/pol"
docker run --rm -v "$TMP/pol:/pol:ro" -v "$TMP:/render:ro" "$KYVERNO_CLI" apply "${policies[@]}" --resource /render/workloads.yaml |
  tee "$TMP/kyverno.out" | grep -vE '^\s*$' | head -"${MAX_LINES:-60}"
if grep -qE "fail: [1-9]|error: [1-9]" "$TMP/kyverno.out"; then
  echo "Kyverno: violations (see above)" >&2
  exit 1
fi
echo "glitchtip checks passed"
