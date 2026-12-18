// Renders every Kustomize target (`kubectl kustomize`), scans the result for values that should have
// been rewritten per environment, and validates it with kubeconform (used from this machine when installed,
// else from the Linux host, where scripts/vm-k8s-tools.sh installs it; skipped with a notice when missing).
//   pnpm k8s:render            all targets
//   pnpm k8s:render -- prod    targets whose path contains "prod"
// CRDs (cert-manager, Argo CD) have no schema here and are skipped by kubeconform.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
