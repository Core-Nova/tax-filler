#!/usr/bin/env bash
# Y13: offline checks of the log stack (nothing is installed): renders the pinned Loki and Alloy charts with
# deploy/platform/monitoring/{loki,alloy,tempo}-values.yaml, adds our own manifests (kustomize of logging/), then
#   1. kubeconform on everything rendered (operator CRDs from the datree catalog, missing schemas ignored),
#   2. promtool check rules and test rules for taxfiller-log-alerts (container, pinned),
#   3. `alloy validate` of the generated pipeline (container, image of the chart's appVersion),
#   4. the Kyverno CLI with the policies of Y11 on the rendered workloads (images, resources, pod security).
# The pattern tests and the generated-file check run on the host: `pnpm logging:check` (node), then this script.
#   pnpm vm vm-logging-check.sh
# Needs Docker Engine, the internet (charts, helm, images) and kubectl in the VM. helm is used from PATH or downloaded
# into a temporary folder (pinned, SHA-256).
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
M="$REPO/deploy/platform/monitoring"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
HELM_SHA256="${HELM_SHA256:-6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656}"
LOKI_CHART_VERSION=7.7.0
LOKI_CHART_SHA256=174c803546f65879a5b4dac60d2780621fd69bc790c1e66de936046e43ccbc43 # loki-7.7.0.tgz
ALLOY_CHART_VERSION=1.17.0
ALLOY_CHART_SHA256=e2af4b49a3daac2ef6710c3ee77ea05bee785aa994964b808648a16a90c0147b # alloy-1.17.0.tgz
TEMPO_CHART_VERSION=1.24.4
TEMPO_CHART_SHA256=f1f6e318d5bca3b5097cb676077796cdf8135beb2c1f71c4d14614ccf9b0081b # tempo-1.24.4.tgz
PROMTOOL_IMAGE="${PROMTOOL_IMAGE:-quay.io/prometheus/prometheus:v3.17.0}"
ALLOY_IMAGE="${ALLOY_IMAGE:-docker.io/grafana/alloy:v1.23.0}"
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
curl -fsSL "https://github.com/grafana/helm-charts/releases/download/helm-loki-${LOKI_CHART_VERSION}/loki-${LOKI_CHART_VERSION}.tgz" -o "$TMP/loki.tgz"
echo "$LOKI_CHART_SHA256  $TMP/loki.tgz" | sha256sum -c -
curl -fsSL "https://github.com/grafana/helm-charts/releases/download/alloy-${ALLOY_CHART_VERSION}/alloy-${ALLOY_CHART_VERSION}.tgz" -o "$TMP/alloy.tgz"
echo "$ALLOY_CHART_SHA256  $TMP/alloy.tgz" | sha256sum -c -
curl -fsSL "https://github.com/grafana/helm-charts/releases/download/tempo-${TEMPO_CHART_VERSION}/tempo-${TEMPO_CHART_VERSION}.tgz" -o "$TMP/tempo.tgz"
echo "$TEMPO_CHART_SHA256  $TMP/tempo.tgz" | sha256sum -c -

echo "== helm template"
helm template loki "$TMP/loki.tgz" -n monitoring -f "$M/loki-values.yaml" >"$TMP/loki.yaml"
helm template alloy "$TMP/alloy.tgz" -n monitoring -f "$M/alloy-values.yaml" >"$TMP/alloy.yaml"
helm template tempo "$TMP/tempo.tgz" -n monitoring -f "$M/tempo-values.yaml" >"$TMP/tempo.yaml"
kubectl kustomize "$M/logging" >"$TMP/own.yaml"
{
  cat "$TMP/loki.yaml"
  printf "\n---\n"
  cat "$TMP/alloy.yaml"
  printf "\n---\n"
  cat "$TMP/tempo.yaml"
  printf "\n---\n"
  cat "$TMP/own.yaml"
} >"$TMP/all.yaml"
echo "loki: $(grep -c '^kind:' "$TMP/loki.yaml") objects, alloy: $(grep -c '^kind:' "$TMP/alloy.yaml"), tempo: $(grep -c '^kind:' "$TMP/tempo.yaml"), ours: $(grep -c '^kind:' "$TMP/own.yaml")"

echo "== kubeconform"
kubeconform -strict -ignore-missing-schemas -summary \
  -schema-location default \
  -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json' \
  "$TMP/all.yaml"

echo "== promtool check rules and test rules"
rules="$TMP/rules"
mkdir -p "$rules"
python3 - "$TMP/own.yaml" "$rules" <<'PY'
import sys, yaml
n = 0
for d in yaml.safe_load_all(open(sys.argv[1])):
    if d and d.get("kind") == "PrometheusRule":
        yaml.safe_dump({"groups": d["spec"]["groups"]}, open(f"{sys.argv[2]}/{d['metadata']['name']}.yaml", "w"))
        n += 1
print(f"{n} PrometheusRule(s) extracted")
PY
cp "$M"/logging/tests/logging.test.yaml "$rules/"
chmod -R a+rX "$rules"
docker run --rm --entrypoint promtool -v "$rules:/rules:ro" "$PROMTOOL_IMAGE" check rules /rules/taxfiller-log-alerts.yaml
docker run --rm --entrypoint promtool -v "$rules:/rules:ro" "$PROMTOOL_IMAGE" test rules /rules/logging.test.yaml

echo "== alloy validate (the generated pipeline, with the chart's Alloy image)"
mkdir -p "$TMP/alloycfg"
cp "$M/logging/alloy/config.alloy" "$TMP/alloycfg/config.alloy"
chmod -R a+rX "$TMP/alloycfg"
docker run --rm -e NODE_NAME=check -v "$TMP/alloycfg:/cfg:ro" "$ALLOY_IMAGE" validate /cfg/config.alloy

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
echo "log stack checks passed"
