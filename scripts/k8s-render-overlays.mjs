// Renders every Kustomize target (`kubectl kustomize`), scans the result for values that should have
// been rewritten per environment, and validates it with kubeconform (used from this machine when installed,
// else from the Linux host, where scripts/vm-k8s-tools.sh installs it; skipped with a notice when missing).
//   pnpm k8s:render            all targets
//   pnpm k8s:render -- prod    targets whose path contains "prod"
//   pnpm k8s:render -- --error-tracking
//     generates dev, staging and prod with errorTracking forced on into a temporary folder (the committed overlays and
//     the generator's defaults stay as they are), builds and validates them like above and asserts on the BUILT objects
//     (scripts/lib/k8s-error-tracking.mjs). Run it before switching errorTracking on for an environment (ADR 0005).
//   pnpm k8s:render -- --analytics
//     the same with analytics on (OP03): the BFF gets UMAMI_URL and the optional website id; admin-service gets its part only
//     where the overlays deploy it. Run it before switching analytics on for an environment (deploy/platform/umami/README.md).
// CRDs (cert-manager, Argo CD) have no schema here and are skipped by kubeconform.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import {
  DOCUMENT_ERROR_TRACKING_KEY,
  ENVS,
  ERROR_TRACKING_KEY,
  KOTLIN_ERROR_SERVICES,
  KOTLIN_ERROR_TRACKING_KEY,
  SCAN_WORKERS,
  UMAMI_SECRET_KEYS,
  UMAMI_URL,
  baseFlags,
} from './k8s-gen-overlays.mjs';
import { checkBuilt, checkPatchTargets, parseObjects } from './lib/k8s-error-tracking.mjs';
import { linuxSync } from './lib/linux-host.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARGETS = [
  'deploy/k8s/overlays/dev',
  'deploy/k8s/overlays/staging',
  'deploy/k8s/overlays/prod',
  'deploy/platform/gitea',
  'deploy/platform/headlamp',
  'deploy/platform/priorityclasses',
  'deploy/platform/kyverno',
  'deploy/platform/monitoring/rendered',
  'deploy/platform/cnpg/monitoring',
  'deploy/argocd/install',
  'deploy/argocd/apps',
];
// Values of the single-environment base that an environment overlay must have rewritten.
const LEFTOVERS = [
  /(?<![.\w-])taxfiller\.localhost/,
  /\.taxfiller\.svc/,
  /\.taxfiller-data\.svc/,
  /admin\.taxfiller\.localhost/, // the admin host must be rewritten too
  /namespace: taxfiller(-data)?$/m,
];
const filter = process.argv.slice(2).find((a) => !a.startsWith('-'));

function render(dir) {
  const r = spawnSync('kubectl', ['kustomize', dir], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  if (r.status !== 0) throw new Error(`kustomize failed for ${dir}:\n${r.stderr}`);
  return r.stdout;
}

function conform(yaml) {
  const argv = ['kubeconform', '-strict', '-ignore-missing-schemas', '-summary'];
  const options = { input: yaml, encoding: 'utf8' };
  let r = spawnSync(argv[0], argv.slice(1), options);
  if (r.error) r = linuxSync(argv, options);
  if (r.error || /not found/i.test(r.stderr ?? '')) return 'kubeconform not available, skipped';
  return `${r.status === 0 ? 'ok' : 'FAIL'}: ${(r.stdout + r.stderr).trim().split('\n').pop()}\n${r.status === 0 ? '' : r.stdout}`;
}

/** Generates the three environments with error tracking on into `tmp` and returns the folder of each one's apps. */
function generatePreview(tmp, flag) {
  cpSync(path.join(root, 'deploy/k8s/base'), path.join(tmp, 'deploy/k8s/base'), {
    recursive: true,
  });
  const gen = spawnSync(process.execPath, ['scripts/k8s-gen-overlays.mjs', flag, tmp], {
    cwd: root,
    encoding: 'utf8',
  });
  if (gen.status !== 0) throw new Error(`generator failed:\n${gen.stderr}`);
  return Object.keys(ENVS).map((name) => [
    name,
    path.join(tmp, 'deploy/k8s/overlays', name, 'apps'),
  ]);
}

/** Builds, validates and inspects one environment generated with error tracking; returns true when it is fine. */
function checkErrorTrackingEnv(name, dir) {
  const yaml = render(dir);
  const objects = parseObjects(yaml);
  const verdict = conform(yaml);
  const problems = [
    ...(verdict.startsWith('ok') ? [] : [`kubeconform: ${verdict}`]),
    ...LEFTOVERS.filter((re) => re.test(yaml)).map((re) => `leftover not rewritten: ${re}`),
    ...checkPatchTargets(
      parse(readFileSync(path.join(dir, 'kustomization.yaml'), 'utf8')),
      objects,
    ),
    ...checkBuilt(objects, {
      envName: name,
      kotlin: KOTLIN_ERROR_SERVICES,
      workers: SCAN_WORKERS,
      bffKey: ERROR_TRACKING_KEY,
      documentKey: DOCUMENT_ERROR_TRACKING_KEY,
      kotlinKey: KOTLIN_ERROR_TRACKING_KEY,
      baseFlags: (service, flagsVar) => baseFlags(service, flagsVar),
    }),
  ];
  console.log(
    `errorTracking ${name}: ${objects.length} objects; kubeconform ${verdict.split('\n')[0]}`,
  );
  for (const p of problems) console.log(`  ${p}`);
  return problems.length === 0;
}

function runErrorTrackingCheck() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'taxfiller-errtrack-'));
  let ok = true;
  try {
    for (const [name, dir] of generatePreview(tmp, '--error-tracking-preview')) {
      try {
        ok = checkErrorTrackingEnv(name, dir) && ok;
      } catch (e) {
        console.log(
          `errorTracking ${name}\n  ${String(e.message).split('\n').slice(0, 6).join('\n  ')}`,
        );
        ok = false;
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return ok;
}

/** Problems of the built objects of one environment with analytics on (BFF always, admin-service where deployed). */
function builtObject(objects, kind, name) {
  return objects.find((o) => o.kind === kind && o.metadata?.name === name);
}

function checkAnalyticsBuilt(objects) {
  const problems = [];
  const wanted = { bff: ['UMAMI_WEBSITE_ID'] };
  if (builtObject(objects, 'Deployment', 'admin-service'))
    wanted['admin-service'] = Object.keys(UMAMI_SECRET_KEYS);
  for (const [app, keys] of Object.entries(wanted)) {
    if (builtObject(objects, 'ConfigMap', `${app}-config`)?.data?.UMAMI_URL !== UMAMI_URL)
      problems.push(`${app}-config: UMAMI_URL is not ${UMAMI_URL}`);
    const env =
      builtObject(objects, 'Deployment', app)?.spec?.template?.spec?.containers?.[0]?.env ?? [];
    for (const key of keys) {
      const hits = env.filter((e) => e.name === key);
      const ref = hits[0]?.valueFrom?.secretKeyRef;
      if (
        hits.length !== 1 ||
        hits[0].value !== undefined ||
        ref?.name !== 'app-credentials' ||
        ref?.key !== key ||
        ref?.optional !== true
      ) {
        problems.push(
          `${app}: ${key} must appear once, from the optional Secret key app-credentials/${key}`,
        );
      }
    }
  }
  return problems;
}

/** Builds, validates and inspects one environment generated with analytics on; returns true when it is fine. */
function checkAnalyticsEnv(dir) {
  const yaml = render(dir);
  const objects = parseObjects(yaml);
  const verdict = conform(yaml);
  const problems = [
    ...(verdict.startsWith('ok') ? [] : [`kubeconform: ${verdict}`]),
    ...LEFTOVERS.filter((re) => re.test(yaml)).map((re) => `leftover not rewritten: ${re}`),
    ...checkPatchTargets(
      parse(readFileSync(path.join(dir, 'kustomization.yaml'), 'utf8')),
      objects,
    ),
    ...checkAnalyticsBuilt(objects),
  ];
  const reader = objects.some(
    (o) => o.kind === 'Deployment' && o.metadata?.name === 'admin-service',
  );
  console.log(
    `analytics ${dir.split(path.sep).slice(-2)[0]}: ${objects.length} objects; admin-service reader ${reader ? 'patched' : 'not deployed, skipped'}; kubeconform ${verdict.split('\n')[0]}`,
  );
  for (const p of problems) console.log(`  ${p}`);
  return problems.length === 0;
}

function runAnalyticsCheck() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'taxfiller-analytics-'));
  let ok = true;
  try {
    for (const [, dir] of generatePreview(tmp, '--analytics-preview')) {
      try {
        ok = checkAnalyticsEnv(dir) && ok;
      } catch (e) {
        console.log(
          `analytics ${dir}\n  ${String(e.message).split('\n').slice(0, 6).join('\n  ')}`,
        );
        ok = false;
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return ok;
}

if (process.argv.includes('--error-tracking')) process.exit(runErrorTrackingCheck() ? 0 : 1);
if (process.argv.includes('--analytics')) process.exit(runAnalyticsCheck() ? 0 : 1);

let failed = false;
for (const dir of TARGETS.filter(
  (t) => existsSync(path.join(root, t)) && (!filter || t.includes(filter)),
)) {
  let yaml;
  try {
    yaml = render(dir);
  } catch (e) {
    console.log(`${dir}\n  ${String(e.message).split('\n').slice(0, 4).join('\n  ')}`);
    failed = true;
    continue;
  }
  const isOverlay = dir.includes('/overlays/');
  const bad = isOverlay ? LEFTOVERS.filter((re) => re.test(yaml)).map(String) : [];
  const verdict = conform(yaml);
  console.log(`${dir}: ${yaml.split('\n---\n').length} objects; kubeconform ${verdict}`);
  if (bad.length || verdict.startsWith('FAIL')) failed = true;
  for (const b of bad) console.log(`  leftover not rewritten: ${b}`);
}
process.exit(failed ? 1 : 0);
