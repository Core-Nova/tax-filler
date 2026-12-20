// OP12: chaos drills on one environment from any OS.
//   node scripts/chaos-drill.mjs --env dev --drill pod|db|nats|all [--deployment bff] [--dry-run] [--timeout 300]
//   pnpm chaos:drill --env dev --drill all
// Records a baseline first (every Deployment and StatefulSet of the environment ready, the BFF health endpoint through the
// ingress), then runs scripts/vm-chaos-drill.sh on the Linux host (it kills one pod, polls until recovery, times it and
// reports the alert that exists), then repeats the health checks and prints what is still unhealthy. Nothing is deleted
// except the one pod; volumes and data are never touched. A drill that fails its baseline is not started.
// prod and staging are refused with no override (owner decision 2026-12-20); scripts/chaos-drill.sh is the Linux-host
// wrapper with the ingress probe, restart counts, database and outbox checks.
// Evidence: each live drill gets a time stamp (passed to the runner with --stamp); the baseline and the after check are
// appended to packages/e2e/chaos-results/drills/<stamp>-<drill>-<namespace>.evidence.log, beside the runner's result
// file (workload counts, not-ready names, the BFF health status; nothing personal). A dry run writes nothing.
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { trustLocalCa } from './cluster-access.mjs';
import { linuxBash, linuxScript, runRepoScript } from './lib/linux-host.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Folder of the runner's result files and the evidence files (git-ignored). */
export const RESULTS_DIR = join(root, 'packages/e2e/chaos-results/drills');

/** Environment name to application namespace and ingress host (scripts/k8s-gen-overlays.mjs has the same hosts). */
export const ENVS = {
  dev: { namespace: 'taxfiller-dev', host: 'dev.taxfiller.localhost' },
  'local-vm': { namespace: 'taxfiller', host: 'taxfiller.localhost' },
};
/** Environments a drill never runs in, whatever the flags (owner decision 2026-12-20). */
export const REFUSED = ['prod', 'staging'];
export const DRILLS = ['pod', 'db', 'nats'];
const USAGE =
  'usage: chaos-drill.mjs --env dev|local-vm --drill pod|db|nats|all [--deployment NAME] [--timeout S] [--dry-run]';

/** Parsed command line, or {error} with the reason; prod and staging are refused, there is no default environment. */
export function parseArgs(argv) {
  const out = { drills: [], deployment: 'bff', timeout: 300, dryRun: false };
  const takes = new Set(['--env', '--drill', '--deployment', '--timeout']);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') out.dryRun = true;
    else if (arg === '--yes-prod')
      return { error: 'refused: --yes-prod was removed; chaos drills never run in prod' };
    else if (takes.has(arg)) {
      const value = argv[(i += 1)];
      if (value === undefined || value.startsWith('--')) return { error: `${arg} needs a value` };
      if (arg === '--env') out.env = value;
      if (arg === '--drill') out.drill = value;
      if (arg === '--deployment') out.deployment = value;
      if (arg === '--timeout') out.timeout = Number(value);
    } else return { error: `unknown argument ${arg}` };
  }
  if (REFUSED.includes(out.env))
    return {
      error: `refused: chaos drills never run in ${out.env} (owner decision 2026-12-20); use dev`,
    };
  if (!ENVS[out.env]) return { error: `--env must be one of ${Object.keys(ENVS).join(', ')}` };
  if (out.drill !== 'all' && !DRILLS.includes(out.drill))
    return { error: '--drill must be pod, db, nats or all' };
  if (!Number.isInteger(out.timeout) || out.timeout < 10 || out.timeout > 99999)
    return { error: '--timeout must be a whole number of seconds from 10' };
  if (!/^[a-z0-9-]{1,63}$/.test(out.deployment)) return { error: '--deployment is not a name' };
  out.drills = out.drill === 'all' ? DRILLS : [out.drill];
  out.namespace = ENVS[out.env].namespace;
  out.host = ENVS[out.env].host;
  return out;
}

/** Workloads of "name want ready" lines (kubectl custom columns) that are not fully ready: ["name 1/2", ...]. */
export function notReady(text) {
  return text
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p.length === 3 && p[1] !== '<none>' && Number(p[1]) > 0 && p[2] !== p[1])
    .map(([name, want, ready]) => `${name} ${ready === '<none>' ? 0 : ready}/${want}`);
}

const LIST =
  'for ns in "$NS" "$NS-data"; do for k in deploy sts; do kubectl -n "$ns" get $k --no-headers -o custom-columns=N:.metadata.name,W:.spec.replicas,R:.status.readyReplicas 2>/dev/null; done; done';

function workloadsNotReady(namespace) {
  const r = linuxScript(
    `NS='${namespace}'
${LIST}`,
    { encoding: 'utf8' },
  );
  const total = (r.stdout ?? '').split('\n').filter((l) => l.trim()).length;
  return { total, bad: notReady(r.stdout ?? '') };
}

async function bffHealth(host) {
  try {
    const res = await fetch(`https://${host}/api/v1/health`, { signal: AbortSignal.timeout(5000) });
    return res.ok ? 'ok' : `HTTP ${res.status}`;
  } catch (e) {
    return `unreachable (${e.cause?.code ?? e.message})`;
  }
}

/** UTC time stamp that names a drill's result and evidence files (the runner's --stamp format). */
export function stampOf(date) {
  return date
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replaceAll(/[-:]/g, '');
}

/** Evidence file of one drill, beside the runner's <stamp>-<drill>-<namespace>.txt result file. */
export function evidencePath(dir, stamp, drill, namespace) {
  return join(dir, `${stamp}-${drill}-${namespace}.evidence.log`);
}

/** Evidence section of one health check: workload count, BFF status and what failed (names and codes only). */
export function healthEvidence(label, check, host) {
  return [
    `## ${label} health (chaos-drill.mjs)`,
    `workloads: ${check.total}`,
    `BFF health through the ingress (https://${host}/api/v1/health): ${check.bff}`,
    `failed: ${check.failed.join('; ') || 'none'}`,
    '',
    '',
  ].join('\n');
}

/** Health lines of the environment: failed ones are returned in `failed`. */
export async function healthCheck(opts, label) {
  const { total, bad } = workloadsNotReady(opts.namespace);
  const bff = await bffHealth(opts.host);
  const failed = [
    ...bad.map((b) => `not ready: ${b}`),
    ...(bff === 'ok' ? [] : [`BFF health ${bff}`]),
  ];
  console.log(
    `${label}: ${total} workloads, BFF health through ingress ${bff}, failed: ${failed.join('; ') || 'none'}`,
  );
  return { total, failed, bff };
}

/** Appends the baseline and the after check to the evidence file of every drill that ran. */
export function writeHealthEvidence(files, sections) {
  for (const file of files) {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, sections.join(''));
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.error && existsSync(join(root, 'deploy/k8s/local-ca.crt')))
    trustLocalCa(import.meta.url);
  if (opts.error) {
    console.error(`${opts.error}\n${USAGE}`);
    return 2;
  }
  if (!existsSync(join(root, 'deploy/k8s/local-ca.crt')))
    console.error(
      'note: deploy/k8s/local-ca.crt missing; set NODE_EXTRA_CA_CERTS for the ingress check',
    );
  const exists = linuxBash(`kubectl get ns '${opts.namespace}' >/dev/null 2>&1`).status === 0;
  if (!exists) {
    console.error(
      `environment ${opts.env}: namespace ${opts.namespace} does not exist (not deployed or parked away); nothing to drill`,
    );
    return 4;
  }
  const before = await healthCheck(opts, 'baseline');
  if (before.total === 0 || (before.failed.length > 0 && !opts.dryRun)) {
    console.error(
      'baseline is not healthy: not starting a drill (a drill needs a healthy environment to measure)',
    );
    return 4;
  }
  let worst = 0;
  const files = [];
  for (const drill of opts.drills) {
    const args = [drill, opts.namespace, '--timeout', String(opts.timeout)];
    if (drill === 'pod') args.push('--deployment', opts.deployment);
    if (opts.dryRun) args.push('--dry-run');
    else {
      const stamp = stampOf(new Date());
      args.push('--stamp', stamp);
      files.push(evidencePath(RESULTS_DIR, stamp, drill, opts.namespace));
    }
    console.log(`\n=== drill ${drill} on ${opts.env} (${opts.namespace}) ===`);
    worst = Math.max(worst, runRepoScript('vm-chaos-drill.sh', args));
  }
  if (!opts.dryRun) {
    const after = await healthCheck(opts, 'after');
    if (after.failed.length > 0) worst = Math.max(worst, 1);
    writeHealthEvidence(files, [
      healthEvidence('baseline', before, opts.host),
      healthEvidence('after', after, opts.host),
    ]);
    console.log(`evidence: ${files.join(', ')}`);
  }
  return worst;
}

if (process.argv[1] && join(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(await main());
}
