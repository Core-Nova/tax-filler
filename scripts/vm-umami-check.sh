#!/usr/bin/env bash
# OP03: offline checks of deploy/platform/umami (nothing is installed):
#   1. kubectl kustomize of the folder and of ingress/, kubeconform -strict,
#   2. the Kyverno CLI with the policies of Y11 (images, resources, pod security) on the rendered workloads,
#   3. no secret value in the folder: the env template has empty values and no manifest holds a literal password,
#   4. the privacy settings stay: telemetry and update check off, no client IP header, egress closed.
#   pnpm vm vm-umami-check.sh
# Needs Docker Engine, the internet (images, schemas) and kubectl, kubeconform in the VM.
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
U="$REPO/deploy/platform/umami"
KYVERNO_CLI="${KYVERNO_CLI:-reg.kyverno.io/kyverno/kyverno-cli:v1.20.0}"
TMP="$(mktemp -d)"
chmod 755 "$TMP"
trap 'rm -rf "$TMP"' EXIT

echo "== kustomize"
kubectl kustomize "$U" >"$TMP/umami.yaml"
kubectl kustomize "$U/ingress" >"$TMP/umami-ingress.yaml"
for f in umami umami-ingress; do echo "$f: $(grep -c '^kind:' "$TMP/$f.yaml") objects"; done

echo "== kubeconform"
kubeconform -strict -ignore-missing-schemas -summary \
  -schema-location default \
  -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json' \
  "$TMP/umami.yaml" "$TMP/umami-ingress.yaml"

echo "== secrets stay out of git"
if grep -nE '^[A-Z_]+=.+' "$U/umami.env.example"; then
  echo "umami.env.example must keep its values empty" >&2
  exit 1
fi
if grep -nE 'postgres(ql)?://[^:]+:[^@$]+@|(PASSWORD|APP_SECRET)[^:]*:[[:space:]]*[^{[:space:]]' "$TMP/umami.yaml"; then
  echo "a manifest holds a literal secret (use the Secret umami-secrets)" >&2
  exit 1
fi

echo "== privacy settings"
for setting in "DISABLE_TELEMETRY, value: '1'" "DISABLE_UPDATES, value: '1'"; do
  grep -qF "$setting" "$U/umami.yaml" || {
    echo "umami.yaml must keep $setting" >&2
    exit 1
  }
done
if grep -n 'name: CLIENT_IP_HEADER' "$U/umami.yaml"; then
  echo "CLIENT_IP_HEADER is an open owner decision (README.md); do not set it without the notice texts" >&2
  exit 1
fi
grep -q 'policyTypes: \[Ingress, Egress\]' "$U/networkpolicy.yaml" || {
  echo "the namespace must deny egress by default" >&2
  exit 1
}

echo "== kyverno policies on the rendered workloads"
awk -v RS='\n---\n' -v ORS='\n---\n' '/(^|\n)kind: (Deployment|StatefulSet|DaemonSet|Job|CronJob|Pod)\n/' "$TMP/umami.yaml" >"$TMP/workloads.yaml"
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
echo "umami checks passed"
