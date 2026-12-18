#!/usr/bin/env bash
# Y12: offline checks of the monitoring stack (nothing is installed): renders the pinned kube-prometheus-stack chart with
# deploy/platform/monitoring/kube-prometheus-stack-values.yaml, adds our own manifests (kustomize), then
#   1. kubeconform on everything rendered (CRDs of the operator from the datree catalog, missing schemas ignored),
#   2. promtool check rules on every PrometheusRule of ours (container, pinned),
#   3. dashboard JSON syntax (content lint: node scripts/monitoring-dashboards.mjs --check),
#   4. Kyverno CLI (the pod security, resources, image policies) on the rendered workloads.
#   pnpm vm vm-monitoring-check.sh
# Needs Docker Engine, the internet (chart, helm, images) and kubectl in the VM. helm is used from PATH or downloaded
# into a temporary folder (pinned, SHA-256).
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
M="$REPO/deploy/platform/monitoring"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
HELM_SHA256="${HELM_SHA256:-6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656}"
CHART_VERSION=96.6.0
CHART_SHA256=126cc78bfd5fc34bd54e1d4532338cc0d17109b0ac279511d77153233c50e8ba
PROMTOOL_IMAGE="${PROMTOOL_IMAGE:-quay.io/prometheus/prometheus:v3.17.0}"
KYVERNO_CLI="${KYVERNO_CLI:-reg.kyverno.io/kyverno/kyverno-cli:v1.20.0}"
TMP="$(mktemp -d)"
chmod 755 "$TMP"
trap 'rm -rf "$TMP"' EXIT

if ! command -v helm >/dev/null 2>&1; then
  curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-amd64.tar.gz" -o "$TMP/helm.tgz"
  echo "$HELM_SHA256  $TMP/helm.tgz" | sha256sum -c -
  tar -xzf "$TMP/helm.tgz" -C "$TMP" linux-amd64/helm
  export PATH="$TMP/linux-amd64:$PATH"
fi
curl -fsSL "https://github.com/prometheus-community/helm-charts/releases/download/kube-prometheus-stack-${CHART_VERSION}/kube-prometheus-stack-${CHART_VERSION}.tgz" -o "$TMP/chart.tgz"
echo "$CHART_SHA256  $TMP/chart.tgz" | sha256sum -c -

echo "== helm template"
helm template monitoring "$TMP/chart.tgz" -n monitoring -f "$M/kube-prometheus-stack-values.yaml" \
  --set grafana.admin.existingSecret=grafana-admin >"$TMP/chart.yaml"
kubectl kustomize "$M" >"$TMP/own.yaml"
{
  cat "$TMP/chart.yaml"
  printf "\n---\n"
  cat "$TMP/own.yaml"
} >"$TMP/all.yaml"
echo "chart: $(grep -c '^kind:' "$TMP/chart.yaml") objects, ours: $(grep -c '^kind:' "$TMP/own.yaml")"

echo "== kubeconform"
kubeconform -strict -ignore-missing-schemas -summary \
  -schema-location default \
  -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json' \
  "$TMP/all.yaml"

echo "== promtool check rules"
node_out="$TMP/rules"
mkdir -p "$node_out"
python3 - "$TMP/own.yaml" "$node_out" <<'PY'
import sys, yaml
n = 0
for d in yaml.safe_load_all(open(sys.argv[1])):
    if d and d.get("kind") == "PrometheusRule":
        yaml.safe_dump({"groups": d["spec"]["groups"]}, open(f"{sys.argv[2]}/{d['metadata']['name']}.yaml", "w"))
        n += 1
print(f"{n} PrometheusRule(s) extracted")
PY
chmod -R a+rX "$node_out"
for r in "$node_out"/taxfiller-*.yaml; do
  docker run --rm --entrypoint promtool -v "$node_out:/rules:ro" "$PROMTOOL_IMAGE" check rules "/rules/$(basename "$r")"
done
if [ -d "$M/tests" ]; then
  cp "$M"/tests/*.yaml "$node_out/" 2>/dev/null || true
  chmod -R a+rX "$node_out"
  echo "== promtool test rules"
  for t in "$M"/tests/*.test.yaml; do
    [ -f "$t" ] || continue
    docker run --rm --entrypoint promtool -v "$node_out:/rules:ro" "$PROMTOOL_IMAGE" test rules "/rules/$(basename "$t")"
  done
fi

echo "== dashboards"
# the VM has no Node: JSON syntax here; the content rules (uid, queries, drift from the generator) are
# `node scripts/monitoring-dashboards.mjs --check` on the host (`pnpm monitoring:check` runs both)
for f in "$M"/dashboards/*.json; do python3 -c 'import json,sys; json.load(open(sys.argv[1]))' "$f"; done
echo "$(ls "$M"/dashboards/*.json | wc -l) dashboard files are valid JSON"

echo "== kyverno policies on our rendered workloads and the chart's"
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
