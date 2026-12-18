#!/usr/bin/env bash
# OP05: offline checks of the canary releases with Argo Rollouts (nothing is installed or applied):
#   1. helm template of the pinned chart with deploy/platform/argo-rollouts/values.yaml, kubectl kustomize of that folder,
#   2. the prod overlay as committed (must hold no Rollout) and the prod overlay GENERATED WITH canary for bff, with and
#      without the Prometheus analysis, into a temporary folder outside the repository (never committed),
#   3. kubeconform -strict on all of it (CRD schemas from the datree catalog; a kind without a schema is an error, not skipped),
#   4. consistency of the canary render: the Rollout points at an existing Deployment, the HPA scales the Rollout, a
#      PodDisruptionBudget selects its pods and leaves room for one, the Services and templates the steps name exist,
#   5. the Kyverno CLI (images, resources, pod security) on the workloads the chart renders.
#   pnpm vm vm-rollouts-check.sh
# Needs Docker Engine, the internet (chart, helm, images, schemas), kubectl, kubeconform and python3 with PyYAML in the VM.
# The repository's node_modules must be installed (the generator reads YAML with the `yaml` package); node itself runs in a
# container. The versions below are the ones scripts/vm-k8s-rollouts.sh installs.
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
R="$REPO/deploy/platform/argo-rollouts"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
HELM_SHA256="${HELM_SHA256:-6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656}"
CHART_VERSION=2.44.1
CHART_SHA256=2bb1ec95c88266adf1ca9b532fcfbd5eddacf029cdf78c5c504f38a6741920ae
KYVERNO_CLI="${KYVERNO_CLI:-reg.kyverno.io/kyverno/kyverno-cli:v1.20.0}"
NODE_IMAGE="${NODE_IMAGE:-docker.io/library/node:22.12.0-alpine}"
TMP="$(mktemp -d)"
chmod 755 "$TMP"
trap 'rm -rf "$TMP"' EXIT

if ! command -v helm >/dev/null 2>&1; then
  curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-amd64.tar.gz" -o "$TMP/helm.tgz"
  echo "$HELM_SHA256  $TMP/helm.tgz" | sha256sum -c -
  tar -xzf "$TMP/helm.tgz" -C "$TMP" linux-amd64/helm
  export PATH="$TMP/linux-amd64:$PATH"
fi
curl -fsSL "https://github.com/argoproj/argo-helm/releases/download/argo-rollouts-${CHART_VERSION}/argo-rollouts-${CHART_VERSION}.tgz" -o "$TMP/chart.tgz"
echo "$CHART_SHA256  $TMP/chart.tgz" | sha256sum -c -

# Generates the prod overlay with the canary switched on into $TMP/<name> and renders its apps folder.
render_canary() { # name [generator flags...]
  local name="$1"
  shift
  mkdir -p "$TMP/$name/deploy/k8s"
  cp -r "$REPO/deploy/k8s/base" "$TMP/$name/deploy/k8s/base"
  docker run --rm --user "$(id -u):$(id -g)" -v "$REPO:/repo:ro" -v "$TMP/$name:/out" -w /repo "$NODE_IMAGE" \
    node scripts/k8s-gen-overlays.mjs --canary-preview /out "$@"
  kubectl kustomize "$TMP/$name/deploy/k8s/overlays/prod/apps" >"$TMP/$name.yaml"
}

echo "== helm template and kustomize"
helm template argo-rollouts "$TMP/chart.tgz" -n argo-rollouts -f "$R/values.yaml" >"$TMP/chart.yaml"
kubectl kustomize "$R" >"$TMP/ours.yaml"
kubectl kustomize "$REPO/deploy/k8s/overlays/prod/apps" >"$TMP/prod-committed.yaml"
if grep -qE '^kind: (Rollout|AnalysisTemplate)$' "$TMP/prod-committed.yaml"; then
  echo "the committed prod overlay holds a Rollout: canary must stay off in git (OP05)" >&2
  exit 1
fi
render_canary canary-basic --canary-services bff
render_canary canary-prom --canary-services bff --canary-prometheus
for f in chart ours prod-committed canary-basic canary-prom; do echo "$f: $(grep -c '^kind:' "$TMP/$f.yaml") objects"; done

echo "== kubeconform"
# The Rollout, AnalysisTemplate and NetworkPolicy of our render are validated against the datree catalog schemas (a missing
# schema is an error). The five CustomResourceDefinition objects of the chart are skipped: no offline schema exists for that
# kind, and the API server validates them at install time.
kubeconform -strict -summary -skip CustomResourceDefinition \
  -schema-location default \
  -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json' \
  "$TMP/chart.yaml" "$TMP/ours.yaml" "$TMP/canary-basic.yaml" "$TMP/canary-prom.yaml"

echo "== canary render is consistent"
for f in canary-basic canary-prom; do
  python3 - "$TMP/$f.yaml" <<'PY'
import sys, yaml

docs = [d for d in yaml.safe_load_all(open(sys.argv[1])) if d]
by = lambda kind: {d["metadata"]["name"]: d for d in docs if d["kind"] == kind}
deployments, rollouts, hpas = by("Deployment"), by("Rollout"), by("HorizontalPodAutoscaler")
pdbs, services, templates = by("PodDisruptionBudget"), by("Service"), by("AnalysisTemplate")
assert set(rollouts) == {"bff"}, f"expected one Rollout bff, got {sorted(rollouts)}"
r = rollouts["bff"]
ref = r["spec"]["workloadRef"]
assert ref["kind"] == "Deployment" and ref["name"] in deployments, "workloadRef names no Deployment of the render"
assert "template" not in r["spec"], "the Rollout must not carry its own pod template"
labels = deployments[ref["name"]]["spec"]["template"]["metadata"]["labels"]
assert all(labels.get(k) == v for k, v in r["spec"]["selector"]["matchLabels"].items()), "selector does not match the template"
target = hpas["bff"]["spec"]["scaleTargetRef"]
assert (target["kind"], target["name"]) == ("Rollout", "bff"), f"HPA targets {target}"
pdb = pdbs["bff"]["spec"]
assert all(labels.get(k) == v for k, v in pdb["selector"]["matchLabels"].items()), "PDB does not select the pods"
assert pdb["minAvailable"] < r["spec"]["replicas"], "PDB leaves no pod to remove"
canary = r["spec"]["strategy"]["canary"]
for svc in (canary["stableService"], canary["canaryService"]):
    assert svc in services, f"Service {svc} missing"
    assert "selector" not in services[svc]["spec"], f"{svc} must not carry a selector (the controller owns it)"
used = {t["templateName"] for s in canary["steps"] if "analysis" in s for t in s["analysis"]["templates"]}
assert used and used <= set(templates), f"steps use {sorted(used)}, templates {sorted(templates)}"
for other in docs:
    if other["kind"] == "HorizontalPodAutoscaler" and other["metadata"]["name"] != "bff":
        assert other["spec"]["scaleTargetRef"]["kind"] == "Deployment"
print(f"ok: Rollout bff, steps {[list(s)[0] for s in canary['steps']]}, templates {sorted(used)}")
PY
done

echo "== kyverno policies on the controller"
awk -v RS='\n---\n' -v ORS='\n---\n' '/(^|\n)kind: (Deployment|StatefulSet|DaemonSet|Job|CronJob|Pod)\n/' "$TMP/chart.yaml" >"$TMP/workloads.yaml"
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
grep -q 'app.kubernetes.io/name: argo-rollouts' "$TMP/chart.yaml" || {
  echo "the controller pod label changed: update CONTROLLER_LABEL in scripts/lib/k8s-canary.mjs" >&2
  exit 1
}
echo "argo-rollouts checks passed"
