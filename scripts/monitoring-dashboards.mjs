// Y12 (logs: Y13): Grafana dashboards of the monitoring stack, generated from one template so every service has the same
// shape: RED (rate, errors, duration), JVM and the container (memory, CPU, restarts).
//   node scripts/monitoring-dashboards.mjs            write deploy/platform/monitoring/dashboards/*.json and its kustomization
//   node scripts/monitoring-dashboards.mjs --check    exit 1 when a file differs from the generator or a dashboard is malformed
// The Grafana sidecar loads every ConfigMap labelled grafana_dashboard (values: grafana.sidecar.dashboards).
// Kinds of service: spring (Kotlin, Micrometer http_server_requests_seconds and jvm_*), node (the BFF), static
// (nginx and Kong: container panels only), python (document-service API: container panels), worker (scan workers:
// container panels and the queue depth). Panels on metrics that a service does not export yet stay empty ("No data").
// Every service dashboard ends with a log row (Loki data source, installed by scripts/vm-k8s-logging.sh): the panels show
// "No data" until the log stack is installed. Logs are masked by the Alloy pipeline before they reach Loki.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '..');
export const OUT = path.join(root, 'deploy/platform/monitoring/dashboards');
const APPS = path.join(root, 'deploy/k8s/base/apps');

const KINDS = {
  bff: 'node',
  client: 'static',
  'admin-web': 'static',
  kong: 'static',
  'document-service': 'python',
};
const EXTRA = [{ name: 'document-worker-bg', kind: 'worker' }];

/** Every folder of base/apps that holds a Deployment: one dashboard each. */
export function services(appsDir = APPS) {
  const found = readdirSync(appsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(appsDir, d.name, 'deployment.yaml')))
    .map((d) => ({ name: d.name, kind: KINDS[d.name] ?? 'spring' }));
  return [...found, ...EXTRA].sort((a, b) => a.name.localeCompare(b.name));
}

const DS = { type: 'prometheus', uid: '${ds}' };
const LOKI = { type: 'loki', uid: '${loki}' };

let nextId = 1;
const target = (expr, legend, ds = DS) => ({
  datasource: ds,
  expr,
  legendFormat: legend ?? '',
  refId: 'A',
});

function panel(
  title,
  exprs,
  { unit = 'short', x, y, w = 12, h = 7, type = 'timeseries', desc, ds = DS, options } = {},
) {
  const targets = exprs.map(([expr, legend], i) => ({
    ...target(expr, legend, ds),
    refId: String.fromCharCode(65 + i),
  }));
  return {
    id: nextId++,
    type,
    title,
    ...(desc ? { description: desc } : {}),
    datasource: ds,
    gridPos: { x, y, w, h },
    fieldConfig: { defaults: { unit }, overrides: [] },
    ...(options ? { options } : {}),
    targets,
  };
}

const row = (title, y) => ({
  id: nextId++,
  type: 'row',
  title,
  collapsed: false,
  gridPos: { x: 0, y, w: 24, h: 1 },
  panels: [],
});

function note(text, y) {
  return {
    id: nextId++,
    type: 'text',
    title: 'Metrics',
    gridPos: { x: 0, y, w: 24, h: 3 },
    options: { mode: 'markdown', content: text },
  };
}

/** Selectors: application metrics carry `service` and `environment` (ServiceMonitor relabelings), cAdvisor and
 * kube-state-metrics carry namespace and pod. */
const appSel = (s) => `service="${s}", environment=~"$namespace"`;
const podSel = (s) =>
  `namespace=~"$namespace", pod=~"${s}-[a-z0-9]+-[a-z0-9]+", container!="", container!="POD"`;

function redPanels(s, y) {
  const a = appSel(s);
  const ex = 'uri!~"/actuator.*"';
  const bucket = `http_server_requests_seconds_bucket{${a}, ${ex}}`;
  return [
    row('Rate, errors, duration (RED)', y),
    panel(
      'Requests per second by status class',
      [
        [
          `sum by (status) (label_replace(rate(http_server_requests_seconds_count{${a}, ${ex}}[5m]), "status", "$1xx", "status", "(.).."))`,
          '{{status}}',
        ],
      ],
      { unit: 'reqps', x: 0, y: y + 1 },
    ),
    panel(
      'Error ratio (5xx)',
      [
        [
          `sum(rate(http_server_requests_seconds_count{${a}, ${ex}, status=~"5.."}[5m])) / sum(rate(http_server_requests_seconds_count{${a}, ${ex}}[5m]))`,
          '5xx',
        ],
      ],
      { unit: 'percentunit', x: 12, y: y + 1 },
    ),
    panel(
      'Latency p50 / p95 / p99',
      [0.5, 0.95, 0.99].map((q) => [
        `histogram_quantile(${q}, sum by (le) (rate(${bucket}[5m])))`,
        `p${q * 100}`,
      ]),
      { unit: 's', x: 0, y: y + 8 },
    ),
    panel(
      'Slowest endpoints (p95 by uri)',
      [[`topk(5, histogram_quantile(0.95, sum by (le, uri) (rate(${bucket}[5m]))))`, '{{uri}}']],
      { unit: 's', x: 12, y: y + 8 },
    ),
  ];
}

function jvmPanels(s, y) {
  const a = appSel(s);
  return [
    row('JVM', y),
    panel(
      'Heap used and committed',
      [
        [`sum(jvm_memory_used_bytes{${a}, area="heap"})`, 'used'],
        [`sum(jvm_memory_committed_bytes{${a}, area="heap"})`, 'committed'],
        [`sum(jvm_memory_max_bytes{${a}, area="heap"})`, 'max'],
      ],
      { unit: 'bytes', x: 0, y: y + 1 },
    ),
    panel(
      'Non-heap, threads and GC pause',
      [
        [`sum(jvm_memory_used_bytes{${a}, area="nonheap"})`, 'non-heap bytes'],
        [`sum(jvm_threads_live_threads{${a}})`, 'threads'],
        [`sum(rate(jvm_gc_pause_seconds_sum{${a}}[5m]))`, 'GC pause s/s'],
      ],
      { x: 12, y: y + 1 },
    ),
    panel('Process CPU', [[`avg(process_cpu_usage{${a}})`, 'cpu']], {
      unit: 'percentunit',
      x: 0,
      y: y + 8,
    }),
  ];
}

function containerPanels(s, y) {
  const p = podSel(s);
  const dep = `namespace=~"$namespace", deployment="${s}"`;
  return [
    row('Container (cAdvisor, kube-state-metrics: available now)', y),
    panel(
      'Memory working set vs limit',
      [
        [`sum by (pod) (container_memory_working_set_bytes{${p}})`, '{{pod}}'],
        [
          `max(kube_pod_container_resource_limits{namespace=~"$namespace", pod=~"${s}-[a-z0-9]+-[a-z0-9]+", resource="memory"})`,
          'limit',
        ],
      ],
      { unit: 'bytes', x: 0, y: y + 1 },
    ),
    panel(
      'CPU (cores)',
      [[`sum by (pod) (rate(container_cpu_usage_seconds_total{${p}}[5m]))`, '{{pod}}']],
      { x: 12, y: y + 1 },
    ),
    panel(
      'Available replicas',
      [
        [`sum(kube_deployment_status_replicas_available{${dep}})`, 'available'],
        [`sum(kube_deployment_spec_replicas{${dep}})`, 'wanted'],
      ],
      { x: 0, y: y + 8, w: 8, h: 6 },
    ),
    panel(
      'Container restarts (1 h)',
      [
        [
          `sum by (pod) (increase(kube_pod_container_status_restarts_total{namespace=~"$namespace", pod=~"${s}-[a-z0-9]+-[a-z0-9]+"}[1h]))`,
          '{{pod}}',
        ],
      ],
      { x: 8, y: y + 8, w: 8, h: 6 },
    ),
    panel(
      'Network in / out',
      [
        [
          `sum(rate(container_network_receive_bytes_total{namespace=~"$namespace", pod=~"${s}-[a-z0-9]+-[a-z0-9]+"}[5m]))`,
          'in',
        ],
        [
          `sum(rate(container_network_transmit_bytes_total{namespace=~"$namespace", pod=~"${s}-[a-z0-9]+-[a-z0-9]+"}[5m]))`,
          'out',
        ],
      ],
      { unit: 'Bps', x: 16, y: y + 8, w: 8, h: 6 },
    ),
  ];
}

/** Log row of a service: lines per minute and the lines themselves (Loki, label namespace and pod of the Alloy pipeline). */
function logPanels(s, y) {
  const sel = `namespace=~"$namespace", pod=~"${s}-[a-z0-9]+-[a-z0-9]+"`;
  return [
    row('Logs (Loki: after scripts/vm-k8s-logging.sh; personal data is masked before storing)', y),
    panel(
      'Log lines per minute by pod',
      [[`sum by (pod) (count_over_time({${sel}}[1m]))`, '{{pod}}']],
      {
        ds: LOKI,
        x: 0,
        y: y + 1,
        w: 8,
        h: 10,
      },
    ),
    panel(
      'Warnings and errors (lines per minute)',
      [
        [
          `sum by (pod) (count_over_time({${sel}} |~ \`(?i)\\b(warn|warning|error|fatal|exception)\\b\` [1m]))`,
          '{{pod}}',
        ],
      ],
      { ds: LOKI, x: 8, y: y + 1, w: 16, h: 10 },
    ),
    panel('Recent log lines', [[`{${sel}}`, '']], {
      ds: LOKI,
      type: 'logs',
      x: 0,
      y: y + 11,
      w: 24,
      h: 12,
      options: {
        showTime: true,
        wrapLogMessage: true,
        sortOrder: 'Descending',
        enableLogDetails: true,
      },
    }),
  ];
}

const NO_METRICS = {
  node: 'The BFF has no Prometheus endpoint yet: only the container panels show data (README, "Services without metrics").',
  python:
    'The document-service API has no Prometheus endpoint yet; the scan workers export the queue depth (dashboard document-worker-bg).',
  static: 'A static or proxy workload: container panels only.',
};

function workerPanels(y) {
  return [
    row('Scan queue (docscan_scan_pending)', y),
    panel(
      'Scans waiting or running',
      [['sum by (environment, country) (docscan_scan_pending)', '{{environment}} {{country}}']],
      { x: 0, y: y + 1, w: 24 },
    ),
  ];
}

const dsVariables = () => [
  {
    name: 'ds',
    label: 'Data source',
    type: 'datasource',
    query: 'prometheus',
    current: {},
    hide: 0,
  },
  { name: 'loki', label: 'Logs', type: 'datasource', query: 'loki', current: {}, hide: 0 },
];

function templating(name) {
  return {
    list: [
      ...dsVariables(),
      {
        name: 'namespace',
        label: 'Environment (namespace)',
        type: 'query',
        datasource: DS,
        query: {
          query: `label_values(kube_deployment_spec_replicas{deployment="${name}"}, namespace)`,
          refId: 'ns',
        },
        refresh: 2,
        includeAll: true,
        multi: true,
        allValue: 'taxfiller.*',
        current: { text: 'All', value: '$__all' },
      },
    ],
  };
}

/** Builds panels top to bottom from [build(y), height] pairs. */
function stackPanels(parts) {
  let panels = [];
  let y = 0;
  for (const [build, height] of parts) {
    panels = panels.concat(build(y));
    y += height;
  }
  return panels;
}

/** One dashboard as a plain object. */
export function dashboard({ name, kind }) {
  nextId = 1;
  const parts = [];
  if (kind === 'spring') {
    parts.push([(y) => redPanels(name, y), 16], [(y) => jvmPanels(name, y), 15]);
  } else {
    if (NO_METRICS[kind]) parts.push([(y) => [note(NO_METRICS[kind], y)], 3]);
    if (kind === 'worker') parts.push([workerPanels, 9]);
  }
  parts.push([(y) => containerPanels(name, y), 15], [(y) => logPanels(name, y), 24]);
  const panels = stackPanels(parts);
  return {
    uid: `tf-${name}`.slice(0, 40),
    title: `Service · ${name}`,
    tags: ['taxfiller', 'service', kind],
    timezone: 'Europe/Sofia',
    schemaVersion: 39,
    version: 1,
    editable: false,
    refresh: '30s',
    time: { from: 'now-3h', to: 'now' },
    templating: templating(name),
    panels,
  };
}

const gauge = (title, expr, x) =>
  panel(title, [[expr, '']], { x, y: 0, w: 8, h: 6, unit: 'short' });
const NS = 'namespace=~"taxfiller(-dev|-staging|-prod)?(-data)?"';

/** The platform overview: what is up, what fires, where memory and disk go. */
export function overview() {
  nextId = 1;
  const panels = [
    gauge(
      'Firing alerts',
      'count(ALERTS{alertstate="firing", alertname!="Watchdog"}) or vector(0)',
      0,
    ),
    gauge(
      'Deployments without an available pod',
      `count(kube_deployment_status_replicas_available{${NS}} == 0 and on (namespace, deployment) kube_deployment_spec_replicas{${NS}} > 0) or vector(0)`,
      8,
    ),
    gauge(
      'Restarts in the last hour',
      `sum(increase(kube_pod_container_status_restarts_total{${NS}}[1h])) or vector(0)`,
      16,
    ),
    panel(
      'Alerts by name',
      [
        [
          'sum by (alertname, severity) (ALERTS{alertstate="firing", alertname!="Watchdog"})',
          '{{alertname}} {{severity}}',
        ],
      ],
      { x: 0, y: 6, w: 24, h: 6 },
    ),
    panel(
      'Memory by namespace (working set)',
      [
        [
          `sum by (namespace) (container_memory_working_set_bytes{${NS}, container!=""})`,
          '{{namespace}}',
        ],
      ],
      { unit: 'bytes', x: 0, y: 12 },
    ),
    panel(
      'CPU by namespace (cores)',
      [
        [
          `sum by (namespace) (rate(container_cpu_usage_seconds_total{${NS}, container!=""}[5m]))`,
          '{{namespace}}',
        ],
      ],
      { x: 12, y: 12 },
    ),
    panel(
      'Pods not ready',
      [[`sum by (namespace) (kube_pod_status_ready{${NS}, condition="false"})`, '{{namespace}}']],
      { x: 0, y: 19 },
    ),
    panel(
      'Volume free space',
      [
        [
          'kubelet_volume_stats_available_bytes / kubelet_volume_stats_capacity_bytes',
          '{{namespace}}/{{persistentvolumeclaim}}',
        ],
      ],
      { unit: 'percentunit', x: 12, y: 19 },
    ),
    panel(
      'Certificate lifetime left (days)',
      [
        [
          '(certmanager_certificate_expiration_timestamp_seconds - time()) / 86400',
          '{{namespace}}/{{name}}',
        ],
      ],
      { x: 0, y: 26 },
    ),
    panel(
      'Scan queue (docscan_scan_pending)',
      [['sum by (environment, country) (docscan_scan_pending)', '{{environment}} {{country}}']],
      { x: 12, y: 26 },
    ),
    panel(
      'Scrape targets up / down',
      [
        ['count(up == 1)', 'up'],
        ['count(up == 0) or vector(0)', 'down'],
      ],
      { x: 0, y: 33 },
    ),
    panel(
      'Prometheus memory and series',
      [
        ['process_resident_memory_bytes{job=~".*prometheus"}', 'rss'],
        ['prometheus_tsdb_head_series', 'series'],
      ],
      { x: 12, y: 33 },
    ),
    ...logOverviewPanels(40),
  ];
  return overviewDashboard(panels);
}

/** Log stack on the overview: the PII counters of the Alloy pipeline (should be empty) and the log volume. */
function logOverviewPanels(y) {
  return [
    panel(
      'Log lines masked as personal data (24 h, should be empty)',
      [
        [
          'sum by (namespace, app) (increase({__name__=~"loki_process_custom_pii_masked_.+_total"}[24h])) > 0',
          '{{namespace}} {{app}}',
        ],
      ],
      { x: 0, y },
    ),
    panel(
      'Log lines per second by namespace',
      [['sum by (namespace) (rate({namespace=~"taxfiller.*"}[5m]))', '{{namespace}}']],
      { ds: LOKI, x: 12, y },
    ),
  ];
}

/** The overview dashboard around its panels. */
function overviewDashboard(panels) {
  return {
    uid: 'tf-platform-overview',
    title: 'Platform overview',
    tags: ['taxfiller', 'platform'],
    timezone: 'Europe/Sofia',
    schemaVersion: 39,
    version: 1,
    editable: false,
    refresh: '30s',
    time: { from: 'now-6h', to: 'now' },
    templating: { list: dsVariables() },
    panels,
  };
}

/** file name (relative to OUT) -> content. */
export function render(appsDir = APPS) {
  const dashboards = [
    { file: 'platform-overview.json', name: 'platform-overview', dash: overview() },
  ];
  for (const s of services(appsDir))
    dashboards.push({ file: `${s.name}.json`, name: s.name, dash: dashboard(s) });
  const out = {};
  for (const d of dashboards) out[d.file] = `${JSON.stringify(d.dash, null, 2)}\n`;
  const gens = dashboards
    .map(
      (d) =>
        `  - name: dashboard-${d.name}\n    files: [${d.file}]\n    options: { disableNameSuffixHash: true, labels: { grafana_dashboard: '1' }, annotations: { grafana_folder: Taxfiller } }`,
    )
    .join('\n');
  out['kustomization.yaml'] =
    '# Generated by scripts/monitoring-dashboards.mjs. Do not edit.\n' +
    'apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nnamespace: monitoring\nconfigMapGenerator:\n' +
    `${gens}\n`;
  return out;
}

/** Problems found in one dashboard (empty when it is fine). */
export function lint(file, dash) {
  const problems = [];
  if (!dash.uid || dash.uid.length > 40) problems.push(`${file}: uid missing or longer than 40`);
  if (!dash.title) problems.push(`${file}: title missing`);
  const ids = new Set();
  for (const p of dash.panels ?? []) {
    if (ids.has(p.id)) problems.push(`${file}: duplicate panel id ${p.id}`);
    ids.add(p.id);
    if (
      p.type !== 'row' &&
      p.type !== 'text' &&
      !(p.targets?.length && p.targets.every((t) => t.expr))
    ) {
      problems.push(`${file}: panel "${p.title}" has no query`);
    }
    if (
      JSON.stringify(p).includes('http://') ||
      /\b\d{10}\b/.test(JSON.stringify(p.targets ?? ''))
    ) {
      problems.push(`${file}: panel "${p.title}" holds a URL or an identifier-like number`);
    }
  }
  return problems;
}

function check() {
  const want = render();
  const problems = [];
  for (const [file, content] of Object.entries(want)) {
    const p = path.join(OUT, file);
    if (!existsSync(p) || readFileSync(p, 'utf8') !== content)
      problems.push(`${file}: differs from the generator (pnpm monitoring:dashboards)`);
    if (file.endsWith('.json')) problems.push(...lint(file, JSON.parse(content)));
  }
  if (existsSync(OUT)) {
    for (const f of readdirSync(OUT)) {
      if (!(f in want)) problems.push(`${f}: not generated (remove it)`);
    }
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const problems = check();
    for (const p of problems) console.error(p);
    console.log(
      problems.length
        ? `${problems.length} problem(s)`
        : `${Object.keys(render()).length} dashboard files in order`,
    );
    process.exit(problems.length ? 1 : 0);
  }
  mkdirSync(OUT, { recursive: true });
  const files = render();
  for (const [f, c] of Object.entries(files)) writeFileSync(path.join(OUT, f), c);
  for (const f of readdirSync(OUT)) if (!(f in files)) console.error(`stale file: ${f}`);
  console.log(`${Object.keys(files).length} files written to ${path.relative(root, OUT)}`);
}
