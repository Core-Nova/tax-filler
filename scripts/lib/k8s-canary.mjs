// Canary releases with Argo Rollouts (OP05): the per-service manifests the overlay generator
// (scripts/k8s-gen-overlays.mjs) emits when an environment lists a service in its `canary` set. Opt-in and empty by
// default: without it nothing here is called and no overlay file changes. Design and operation: runbook section 11,
// deploy/platform/argo-rollouts/README.md.
//
// What is emitted for a listed service (file apps/canary.yaml of the overlay):
//   - a Rollout that points at the existing Deployment with `workloadRef` (the Deployment stays the one source of the pod
//     template; `scaleDown: onsuccess` scales it to 0 once the Rollout is healthy, so leaving the canary is removing the
//     service from the set, see the runbook for the order),
//   - Services <svc>-stable and <svc>-canary (selectors are set and moved by the controller, so none is written here),
//   - an AnalysisTemplate that probes the canary Service (health and one smoke path) and needs no Prometheus,
//   - with `canaryPrometheus`: an AnalysisTemplate with a success-rate and a latency query (target once Y12 is installed),
//   - a NetworkPolicy that lets the controller (which runs the probes) reach the pods.
// The HPA of that service then scales the Rollout instead of the Deployment (`hpaTarget`). The PodDisruptionBudget is
// unchanged: it selects the pods by label, and the Rollout creates pods with the labels of the Deployment template.
//
// Traffic routing: none by an Ingress. The BFF is not behind an Ingress of its own: Kong calls the ClusterIP Service `bff`,
// and that Service selects both stable and canary pods, so the share of requests that reach the canary follows the pod
// counts (replica-based weighting). A traffic router (ingress-nginx canary annotations) would only see traffic that enters
// through an Ingress that names the Service.

/** What a service needs to be canaried: its container port and the two unauthenticated paths the probe calls. */
export const CANARY_PROFILES = {
  bff: {
    port: 8080,
    healthPath: '/api/v1/health', // {"status":"UP"}
    healthJsonPath: '{$.status}',
    healthExpected: 'UP',
    smokePath: '/api/v1/version', // the build info, no session needed (client-version check exempt)
  },
};

export const ROLLOUTS_NAMESPACE = 'argo-rollouts';
// the labels of the controller pod in the Helm chart (checked against the rendered chart by scripts/vm-rollouts-check.sh)
const CONTROLLER_LABEL = 'app.kubernetes.io/name: argo-rollouts';

// Steps of the canary: 25 percent, wait, analyse, 50 percent, wait, analyse, 100 percent.
const PAUSE = '2m';
const PROBE_INTERVAL = '15s';
const PROBE_COUNT = 8; // 8 probes 15 s apart: about 2 minutes per analysis step
const PROMETHEUS_ADDRESS = 'http://monitoring-prometheus.monitoring.svc:9090';
const MIN_SUCCESS_RATE = 0.99;
const MAX_P95_SECONDS = 0.5;

/**
 * The validated canary service names of an environment: `env.canary` (default none).
 * Refuses a name that is not a service, a service that must not be canaried, a duplicate, and an environment without
 * the high-availability pieces (two replicas, HPA and PodDisruptionBudget) the weights and the abort need.
 */
export function canaryServices(env, knownServices) {
  const list = env.canary ?? [];
  if (!Array.isArray(list)) throw new Error('canary must be a list of service names');
  if (list.length === 0) return [];
  if (!env.ha || env.replicas < 2) {
    throw new Error(
      'canary needs an environment with ha and at least 2 replicas (PDB and HPA exist)',
    );
  }
  const seen = new Set();
  for (const name of list) {
    if (seen.has(name)) throw new Error(`canary: "${name}" is listed twice`);
    seen.add(name);
    if (!knownServices.includes(name)) throw new Error(`canary: "${name}" is not a service`);
    if (!CANARY_PROFILES[name]) {
      throw new Error(
        `canary: "${name}" cannot be canaried (stateful, or database migrations: runbook section 11); allowed: ${Object.keys(CANARY_PROFILES).join(', ')}`,
      );
    }
  }
  return [...list];
}

/** The scaleTargetRef of the HPA of `name`: the Rollout when the service is canaried, else the Deployment. */
export function hpaTarget(env, name) {
  const canary = (env.canary ?? []).includes(name);
  return canary
    ? { apiVersion: 'argoproj.io/v1alpha1', kind: 'Rollout', name }
    : { apiVersion: 'apps/v1', kind: 'Deployment', name };
}

const servicesYaml = (name, port) =>
  ['stable', 'canary']
    .map(
      (kind) => `apiVersion: v1
kind: Service
metadata:
  name: ${name}-${kind}
  labels: { app: ${name} }
  annotations: { argocd.argoproj.io/sync-wave: '2' }
spec:
  # no selector on purpose: Argo Rollouts adds app=${name} plus the pod-template-hash of the ${kind} ReplicaSet and moves it
  # at every step. A field Argo CD does not manage is not drift for it.
  ports:
    - { name: http, port: ${port}, targetPort: http }
`,
    )
    .join('---\n');

const networkPolicyYaml = (name, port) => `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-rollouts-analysis-to-${name}
  annotations: { argocd.argoproj.io/sync-wave: '1' }
spec:
  # the web probes of the AnalysisTemplate are made by the Argo Rollouts controller, from its own namespace
  podSelector:
    matchLabels: { app: ${name} }
  policyTypes: [Ingress]
  ingress:
    - from:
        - namespaceSelector:
            matchLabels: { kubernetes.io/metadata.name: ${ROLLOUTS_NAMESPACE} }
          podSelector:
            matchLabels: { ${CONTROLLER_LABEL} }
      ports:
        - { protocol: TCP, port: ${port} }
`;

/** One web metric: N probes of the canary Service; any non-2xx answer or timeout is an error, a failed condition a failure. */
const webMetric = (metric, url, extra) => `    - name: ${metric}
      interval: ${PROBE_INTERVAL}
      count: ${PROBE_COUNT}
      failureLimit: 1
      consecutiveErrorLimit: 2
${extra.condition ?? ''}      provider:
        web:
          url: ${url}
          timeoutSeconds: 5
${extra.jsonPath ?? ''}`;

/** AnalysisTemplate <svc>-canary-probe: needs only the cluster network, no Prometheus. */
export function probeTemplateYaml(name, app) {
  const p = CANARY_PROFILES[name];
  const base = `http://${name}-canary.${app}.svc:${p.port}`;
  const health = webMetric('health', `${base}${p.healthPath}`, {
    condition: `      successCondition: result == '${p.healthExpected}'\n`,
    jsonPath: `          jsonPath: '${p.healthJsonPath}'\n`,
  });
  const smoke = webMetric('smoke', `${base}${p.smokePath}`, {});
  return `apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: ${name}-canary-probe
  annotations: { argocd.argoproj.io/sync-wave: '1' }
spec:
  metrics:
${health}${smoke}`;
}

// no traffic gives NaN or an empty result: that is not a failure, the probe template covers an idle canary
const okWhen = (cond) => `len(result) == 0 || isNaN(result[0]) || ${cond}`;

/** AnalysisTemplate <svc>-canary-prometheus: success rate and p95 latency of the canary pods (needs Y12 and a /metrics). */
export function prometheusTemplateYaml(name, app) {
  const pods = `namespace="${app}", pod=~"${name}-{{args.canary-hash}}-.*"`;
  const count = 'http_server_requests_seconds_count';
  const rate = `sum(rate(${count}{${pods}, status!~"5.."}[2m])) / sum(rate(${count}{${pods}}[2m]))`;
  const p95 = `histogram_quantile(0.95, sum by (le) (rate(http_server_requests_seconds_bucket{${pods}}[2m])))`;
  return `apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: ${name}-canary-prometheus
  annotations: { argocd.argoproj.io/sync-wave: '1' }
spec:
  # Target once the monitoring stack (Y12) is installed AND ${name} exposes /metrics with these Micrometer-style names and a
  # status label. Until then keep canaryPrometheus off: with no series the queries return nothing and would pass.
  args:
    - name: canary-hash
  metrics:
    - name: success-rate
      interval: 30s
      count: 4
      failureLimit: 1
      successCondition: ${okWhen(`result[0] >= ${MIN_SUCCESS_RATE}`)}
      provider:
        prometheus:
          address: ${PROMETHEUS_ADDRESS}
          query: >-
            ${rate}
    - name: latency-p95
      interval: 30s
      count: 4
      failureLimit: 1
      successCondition: ${okWhen(`result[0] <= ${MAX_P95_SECONDS}`)}
      provider:
        prometheus:
          address: ${PROMETHEUS_ADDRESS}
          query: >-
            ${p95}
`;
}

/** The analysis step: the probe template, plus the Prometheus one when the environment asks for it. */
function analysisStep(name, prometheus) {
  const templates = [`              - templateName: ${name}-canary-probe`];
  let args = '';
  if (prometheus) {
    templates.push(`              - templateName: ${name}-canary-prometheus`);
    args = `            args:
              - name: canary-hash
                valueFrom: { podTemplateHashValue: Latest }
`;
  }
  return `        - analysis:
            templates:
${templates.join('\n')}
${args}`;
}

/** Rollout <svc>: the Deployment's pod template, the canary steps, abort on a failed analysis. */
export function rolloutYaml(name, env) {
  const analysis = analysisStep(name, Boolean(env.canaryPrometheus));
  return `apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: ${name}
  labels: { app: ${name} }
  annotations: { argocd.argoproj.io/sync-wave: '2' }
spec:
  replicas: ${env.replicas} # the HPA changes it; Argo CD ignores it (deploy/argocd/apps/applicationset.yaml)
  revisionHistoryLimit: 2
  progressDeadlineSeconds: 600
  selector:
    matchLabels: { app: ${name} }
  workloadRef:
    apiVersion: apps/v1
    kind: Deployment
    name: ${name}
    scaleDown: onsuccess # the Deployment goes to 0 replicas once the Rollout is healthy
  strategy:
    canary:
      stableService: ${name}-stable
      canaryService: ${name}-canary
      maxSurge: 1
      maxUnavailable: 0 # as the Deployment: never fewer ready pods than replicas
      steps:
        - setWeight: 25
        - pause: { duration: ${PAUSE} }
${analysis}        - setWeight: 50
        - pause: { duration: ${PAUSE} }
${analysis}        - setWeight: 100
`;
}

/** apps/canary.yaml of an environment: every manifest of every canaried service, or '' when there is none. */
export function canaryYaml(env, app, knownServices) {
  const services = canaryServices(env, knownServices);
  const docs = [];
  for (const name of services) {
    docs.push(servicesYaml(name, CANARY_PROFILES[name].port));
    docs.push(networkPolicyYaml(name, CANARY_PROFILES[name].port));
    docs.push(probeTemplateYaml(name, app));
    if (env.canaryPrometheus) docs.push(prometheusTemplateYaml(name, app));
    docs.push(rolloutYaml(name, env));
  }
  return docs.join('---\n');
}
