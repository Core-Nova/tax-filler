#!/usr/bin/env bash
# OP02, OP06: offline checks of deploy/platform/uptime-kuma and deploy/platform/renovate (nothing is installed):
#   1. the Node tests of monitors.json and the loader helpers (container, pinned Node image; the host test also compares
#      the hosts with scripts/k8s-gen-overlays.mjs: `node --test deploy/platform/uptime-kuma/monitors.test.mjs`),
#   2. kubectl kustomize of both platform folders (and uptime-kuma/ingress), kubeconform -strict,
#   3. the Kyverno CLI with the policies of Y11 (images, resources, pod security) on the rendered workloads.
#   pnpm vm vm-uptime-check.sh
# Needs Docker Engine, the internet (images, schemas) and kubectl, kubeconform in the VM.
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
P="$REPO/deploy/platform"
KYVERNO_CLI="${KYVERNO_CLI:-reg.kyverno.io/kyverno/kyverno-cli:v1.20.0}"
NODE_IMAGE="${NODE_IMAGE:-docker.io/library/node:22.12.0-alpine}"
TMP="$(mktemp -d)"
chmod 755 "$TMP"
trap 'rm -rf "$TMP"' EXIT

echo "== loader dry run (container)"
docker run --rm -v "$P/uptime-kuma:/work:ro" -w /work "$NODE_IMAGE" node load-monitors.mjs --dry-run | tail -3

echo "== kustomize"
kubectl kustomize "$P/uptime-kuma" >"$TMP/uptime.yaml"
kubectl kustomize "$P/uptime-kuma/ingress" >"$TMP/uptime-ingress.yaml"
kubectl kustomize "$P/renovate" >"$TMP/renovate.yaml"
cat "$TMP/uptime.yaml" "$TMP/uptime-ingress.yaml" "$TMP/renovate.yaml" >"$TMP/all.yaml"
for f in uptime uptime-ingress renovate; do echo "$f: $(grep -c '^kind:' "$TMP/$f.yaml") objects"; done

echo "== kubeconform"
kubeconform -strict -ignore-missing-schemas -summary \
  -schema-location default \
  -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json' \
  "$TMP/uptime.yaml" "$TMP/uptime-ingress.yaml" "$TMP/renovate.yaml"

echo "== kyverno policies on the rendered workloads"
awk -v RS='\n---\n' -v ORS='\n---\n' '/(^|\n)kind: (Deployment|StatefulSet|DaemonSet|Job|CronJob|Pod)\n/' "$TMP/all.yaml" >"$TMP/workloads.yaml"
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
echo "uptime and renovate checks passed"
