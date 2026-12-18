#!/usr/bin/env bash
# Y09: offline checks of the CloudNativePG setup (nothing is installed or applied): renders the two pinned charts
# (operator, Barman Cloud plugin) with deploy/platform/cnpg/*-values.yaml, adds our manifests (the prod data overlay,
# which holds the Cluster, Databases, ObjectStore, ScheduledBackup, and deploy/platform/cnpg/monitoring), then
#   1. kubeconform on everything (CRD schemas from the datree catalog; a kind without a schema is an error, not skipped,
#      so the check cannot pass by skipping the CloudNativePG kinds),
#   2. promtool check rules on our PrometheusRule,
#   3. the Kyverno CLI (pod security, resources, image policies) on the workloads the charts render.
#   pnpm vm vm-cnpg-check.sh
# Needs Docker Engine, the internet (charts, helm, images) and kubectl in the VM. helm is used from PATH or downloaded into
# a temporary folder (pinned, SHA-256). The versions below are the ones scripts/vm-k8s-cnpg.sh installs.
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
P="$REPO/deploy/platform/cnpg"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
HELM_SHA256="${HELM_SHA256:-6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656}"
OPERATOR_CHART_VERSION=0.29.2
OPERATOR_CHART_SHA256=9df3f074ecaa8af10277ad155899470618ea9a565d7c7c48187bdc7887655960
PLUGIN_CHART_VERSION=0.9.0
PLUGIN_CHART_SHA256=7fb78e89f25c18737e5649ae3c5e840065052f89757d541eaf310a1706ebd7dd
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
REL="https://github.com/cloudnative-pg/charts/releases/download"
curl -fsSL "$REL/cloudnative-pg-v${OPERATOR_CHART_VERSION}/cloudnative-pg-${OPERATOR_CHART_VERSION}.tgz" -o "$TMP/operator.tgz"
echo "$OPERATOR_CHART_SHA256  $TMP/operator.tgz" | sha256sum -c -
curl -fsSL "$REL/plugin-barman-cloud-v${PLUGIN_CHART_VERSION}/plugin-barman-cloud-${PLUGIN_CHART_VERSION}.tgz" -o "$TMP/plugin.tgz"
echo "$PLUGIN_CHART_SHA256  $TMP/plugin.tgz" | sha256sum -c -

echo "== helm template"
helm template cnpg "$TMP/operator.tgz" -n cnpg-system -f "$P/operator-values.yaml" >"$TMP/operator.yaml"
helm template plugin-barman-cloud "$TMP/plugin.tgz" -n cnpg-system -f "$P/plugin-values.yaml" >"$TMP/plugin.yaml"
kubectl kustomize "$REPO/deploy/k8s/overlays/prod/data" >"$TMP/prod-data.yaml"
kubectl kustomize "$P/monitoring" >"$TMP/monitoring.yaml"
{ for f in operator plugin prod-data monitoring; do
  cat "$TMP/$f.yaml"
  printf '\n---\n'
done; } >"$TMP/all.yaml"
echo "operator: $(grep -c '^kind:' "$TMP/operator.yaml") objects, plugin: $(grep -c '^kind:' "$TMP/plugin.yaml"), prod data: $(grep -c '^kind:' "$TMP/prod-data.yaml"), monitoring: $(grep -c '^kind:' "$TMP/monitoring.yaml")"

echo "== kubeconform"
# the chart CRDs are in the rendered operator and plugin output, the datree catalog covers Cluster, Database, Backup,
# ScheduledBackup, ObjectStore, PodMonitor and PrometheusRule
kubeconform -strict -summary \
  -schema-location default \
  -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json' \
  "$TMP/all.yaml"

echo "== promtool check rules"
mkdir -p "$TMP/rules"
python3 - "$TMP/monitoring.yaml" "$TMP/rules" <<'PY'
import sys, yaml
n = 0
for d in yaml.safe_load_all(open(sys.argv[1])):
    if d and d.get("kind") == "PrometheusRule":
        yaml.safe_dump({"groups": d["spec"]["groups"]}, open(f"{sys.argv[2]}/{d['metadata']['name']}.yaml", "w"))
        n += 1
print(f"{n} PrometheusRule(s) extracted")
PY
chmod -R a+rX "$TMP/rules"
for r in "$TMP"/rules/taxfiller-*.yaml; do
  docker run --rm --entrypoint promtool -v "$TMP/rules:/rules:ro" "$PROMTOOL_IMAGE" check rules "/rules/$(basename "$r")"
done

echo "== kyverno policies on the workloads the charts render"
awk -v RS='\n---\n' -v ORS='\n---\n' '/(^|\n)kind: (Deployment|StatefulSet|DaemonSet|Job|CronJob|Pod)\n/' "$TMP/operator.yaml" "$TMP/plugin.yaml" "$TMP/prod-data.yaml" >"$TMP/workloads.yaml"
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
echo "ok"
