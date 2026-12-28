// Static memory budget of the cluster: pure calculation on parsed Kubernetes objects, no cluster and no
// file access (scripts/lib/k8s-budget-render.mjs renders the manifests, scripts/k8s-budget.mjs prints).
// A workload costs (memory of its containers) x (replicas); an HPA with minReplicas replaces the replica
// count, because that is what the cluster runs when idle. Jobs and CronJobs are transient and not counted.
// Memory is in MiB throughout.

const UNITS = {
  '': 1 / 1048576,
  k: 1000 / 1048576,
  M: 1e6 / 1048576,
  G: 1e9 / 1048576,
  T: 1e12 / 1048576,
  Ki: 1 / 1024,
  Mi: 1,
  Gi: 1024,
  Ti: 1024 * 1024,
};
const WORKLOADS = new Set(['Deployment', 'StatefulSet', 'Rollout']);

/** Kubernetes quantity ("256Mi", "1Gi", "128M", "1.5Gi", 536870912) to MiB; undefined when absent or invalid. */
export function parseMemory(quantity) {
  if (quantity === undefined || quantity === null) return undefined;
  const m = /^(\d+(?:\.\d+)?)(Ki|Mi|Gi|Ti|k|M|G|T)?$/.exec(String(quantity).trim());
  return m ? Number(m[1]) * UNITS[m[2] ?? ''] : undefined;
}

const nsOf = (o) => o.metadata?.namespace ?? '';

/** Per-namespace LimitRange container defaults: {defaultRequest, default} in MiB. */
function limitRangeDefaults(objects) {
  const out = new Map();
  for (const o of objects.filter((x) => x?.kind === 'LimitRange')) {
    const item = (o.spec?.limits ?? []).find((l) => l.type === 'Container') ?? {};
    out.set(nsOf(o), {
      request: parseMemory(item.defaultRequest?.memory),
      limit: parseMemory(item.default?.memory),
    });
  }
  return out;
}

/** HPA minReplicas by "Kind/name@namespace" of its target. */
function hpaMinimums(objects) {
  const out = new Map();
  for (const o of objects.filter((x) => x?.kind === 'HorizontalPodAutoscaler')) {
    const t = o.spec?.scaleTargetRef ?? {};
    out.set(`${t.kind}/${t.name}@${nsOf(o)}`, o.spec?.minReplicas ?? 1);
  }
  return out;
}

/** Memory of one container: request, else the LimitRange default request, else its limit (as Kubernetes admission does). */
function containerMemory(c, defaults) {
  const limit = parseMemory(c.resources?.limits?.memory) ?? defaults?.limit;
  const request = parseMemory(c.resources?.requests?.memory) ?? defaults?.request ?? limit;
  return { request, limit: limit ?? request };
}

const sumMemory = (mem, key) => mem.reduce((s, m) => s + (m[key] ?? 0), 0);

function replicasOf(o, hpa) {
  const hpaMin = hpa.get(`${o.kind}/${o.metadata?.name}@${nsOf(o)}`);
  // Rollouts are scaled through their HPA target the same way; a missing replica count means 1.
  return hpaMin ?? o.spec?.replicas ?? 1;
}

/** Workloads of a list of parsed objects: [{kind, name, namespace, replicas, requestMib, limitMib, unsized}]. */
export function workloadsOf(objects) {
  const defaults = limitRangeDefaults(objects);
  const hpa = hpaMinimums(objects);
  return objects
    .filter((o) => o && WORKLOADS.has(o.kind))
    .map((o) => {
      const containers = o.spec?.template?.spec?.containers ?? [];
      const mem = containers.map((c) => containerMemory(c, defaults.get(nsOf(o))));
      const replicas = replicasOf(o, hpa);
      return {
        kind: o.kind,
        name: o.metadata?.name,
        namespace: nsOf(o),
        replicas,
        requestMib: sumMemory(mem, 'request') * replicas,
        limitMib: sumMemory(mem, 'limit') * replicas,
        unsized: mem.filter((m) => m.request === undefined).length * replicas,
      };
    });
}

/** Sum of a list of workloads: {pods, requestMib, limitMib, unsized}. */
export function totalOf(workloads) {
  return workloads.reduce(
    (t, w) => ({
      pods: t.pods + w.replicas,
      requestMib: t.requestMib + w.requestMib,
      limitMib: t.limitMib + w.limitMib,
      unsized: t.unsized + w.unsized,
    }),
    { pods: 0, requestMib: 0, limitMib: 0, unsized: 0 },
  );
}

/** A fixed item (something with no manifest here, such as Argo CD): the same shape as totalOf. */
export const fixedItem = (mib) => ({ pods: 0, requestMib: mib, limitMib: mib, unsized: 0 });

/** Sum of items {requestMib, limitMib, pods, unsized}. */
export function sumItems(items) {
  return totalOf(items.map((i) => ({ replicas: i.pods, unsized: i.unsized, ...i })));
}

/** Every non-empty subset of the names, smallest first, in the order of `names`. */
export function subsets(names) {
  const out = [];
  for (let mask = 1; mask < 1 << names.length; mask++) {
    out.push(names.filter((_, i) => mask & (1 << i)));
  }
  return out.sort((a, b) => a.length - b.length);
}

/**
 * Which combinations of environments fit. `envs` maps name to a total, `base` is what always runs
 * (platform plus the system reserve). Fits on requests (what the scheduler promises); `worstOk` says the
 * limits fit as well.
 */
export function fitTable({ envs, base, vmMib }) {
  return subsets(Object.keys(envs)).map((names) => {
    const t = sumItems([base, ...names.map((n) => envs[n])]);
    return {
      names,
      requestMib: t.requestMib,
      limitMib: t.limitMib,
      fits: t.requestMib <= vmMib,
      worstOk: t.limitMib <= vmMib,
    };
  });
}

const anyIn = (set, list) => list.some((ns) => set.has(ns));

/**
 * State of every environment from lines "namespace name replicas parked" of read-only kubectl output (one line
 * per Deployment or StatefulSet; parked is the value of the annotation taxfiller.io/parked-replicas or empty).
 * running: a workload above 0 replicas; parked: none running and at least one carries the annotation;
 * stopped: workloads exist, none running, none annotated; absent: no workload at all.
 */
export function envStates(lines, namespaces) {
  const seen = new Set();
  const active = new Set();
  const marked = new Set();
  for (const line of lines) {
    const [ns, , replicas, parked] = line.trim().split(/\s+/);
    if (!ns) continue;
    seen.add(ns);
    if (Number(replicas) > 0) active.add(ns);
    if (parked) marked.add(ns);
  }
  return Object.fromEntries(
    Object.entries(namespaces).map(([env, list]) => {
      let state = 'absent';
      if (anyIn(active, list)) state = 'running';
      else if (anyIn(marked, list)) state = 'parked';
      else if (anyIn(seen, list)) state = 'stopped';
      return [env, state];
    }),
  );
}

/** Environments that run (see envStates). */
export function runningEnvs(lines, namespaces) {
  const states = envStates(lines, namespaces);
  return Object.keys(states).filter((env) => states[env] === 'running');
}

const gibText = (v) => `${(v / 1024).toFixed(1)} GiB`;

/** Decision for `unpark <env>`: {ok, needMib, availMib, message}. Running envs and the target use their static figures. */
export function unparkDecision({ env, running, envs, base, vmMib }) {
  const names = [...new Set([...running, env])].filter((n) => envs[n]);
  const t = sumItems([base, ...names.map((n) => envs[n])]);
  const ok = t.requestMib <= vmMib;
  const what = `${names.join(' + ')} + platform and system reserve`;
  const message = ok
    ? `budget ok: ${what} need ${gibText(t.requestMib)} of ${gibText(vmMib)} (requests; limits ${gibText(t.limitMib)}).`
    : `refusing to unpark ${env}: ${what} need ${gibText(t.requestMib)} but the VM has ${gibText(vmMib)}. ` +
      `Park something first (pnpm k8s:park <env>), or pass --force.`;
  return { ok, needMib: t.requestMib, availMib: vmMib, message };
}

/** Memory a park frees: the static figure of the environment. */
export function parkMessage(env, envs) {
  const e = envs[env];
  if (!e) return `no static budget for ${env}`;
  return `budget freed by parking ${env}: ${gibText(e.requestMib)} requests (${gibText(e.limitMib)} limits).`;
}

/** Memory of the VM when nothing says otherwise: the WSL machine has 15 GiB, `pnpm vm:create` gives a Mac's VM 20. */
export const DEFAULT_VM_GB = process.platform === 'darwin' ? 20 : 15;

/** VM memory in MiB from an argument (GiB, "15" or "22.5") or the TAXFILLER_VM_GB variable; else DEFAULT_VM_GB. */
export function vmMibFrom(arg, envValue, fallbackGb = DEFAULT_VM_GB) {
  const raw = arg ?? envValue;
  const gb = raw === undefined || raw === '' ? fallbackGb : Number(raw);
  if (!Number.isFinite(gb) || gb <= 0)
    throw new Error(`VM memory must be a positive number of GiB, got "${raw}"`);
  return gb * 1024;
}

const pad = (s, n) => String(s).padEnd(n);
const num = (v, n) => String(Math.round(v)).padStart(n);

/** Text table of items [{name, total}] (MiB). */
export function itemsTable(items) {
  const w = Math.max(8, ...items.map((i) => i.name.length));
  const rows = items.map(
    (i) =>
      `${pad(i.name, w)}  ${num(i.total.pods, 4)}  ${num(i.total.requestMib, 9)}  ${num(i.total.limitMib, 9)}` +
      (i.total.unsized ? `  (${i.total.unsized} containers without a memory request)` : ''),
  );
  return [`${pad('item', w)}  pods  req (MiB)  lim (MiB)`, ...rows].join('\n');
}

/** Text table of fitTable rows; only the first `max` rows that fit plus every row that does not are not mixed: all rows, fit first. */
export function fitText(rows, vmMib) {
  const w = Math.max(...rows.map((r) => r.names.join(' + ').length), 12);
  const head = `${pad('environments', w)}  req (GiB)  lim (GiB)  fits at ${(vmMib / 1024).toFixed(1)} GiB`;
  const lines = rows.map((r) => {
    const verdict = r.fits ? (r.worstOk ? 'yes' : 'yes (limits would not)') : 'NO';
    return `${pad(r.names.join(' + '), w)}  ${(r.requestMib / 1024).toFixed(1).padStart(9)}  ${(r.limitMib / 1024).toFixed(1).padStart(9)}  ${verdict}`;
  });
  return [head, ...lines].join('\n');
}

/** Arguments of k8s-park.mjs: ["unpark", "staging", "--force"] to {mode, env, force, check}. */
export function parseParkArgs(argv) {
  const force = argv.includes('--force');
  const check = argv.includes('--check');
  const [mode, env] = argv.filter((a) => !a.startsWith('--'));
  return { mode, env, force, check };
}

/** One line per environment: its state, its static request budget and, for a running one, the pods counted. */
export function stateText(states, envs) {
  return Object.entries(states)
    .map(([env, state]) => {
      const gib = envs[env] ? `${(envs[env].requestMib / 1024).toFixed(1)} GiB` : 'unknown';
      return `  ${env.padEnd(9)} ${state.padEnd(8)} ${gib} requests when running`;
    })
    .join('\n');
}
