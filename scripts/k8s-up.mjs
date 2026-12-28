// Brings the whole k3s stack up on the Linux host (WSL, OrbStack, Lima or this Linux machine; see
// scripts/lib/linux-host.mjs) and checks it end to end.
//   pnpm k8s:up                   install, build and push images, data, apps, checks, smoke test
//   pnpm k8s:up -- --skip-build   same, without rebuilding the images
// Before the steps it prints which environments run or are parked and whether local-vm fits next to them (static
// budget, pnpm k8s:budget; VM memory TAXFILLER_VM_GB, default 15, on macOS 20); a warning never stops the run.
// Stops at the first failing step. On WSL a background `sleep` keeps the VM from stopping during the run.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keepAlive, runRepoScript } from './lib/linux-host.mjs';
import { vmMibFrom } from './lib/k8s-budget.mjs';
import { describeCluster } from './lib/k8s-budget-render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skipBuild = process.argv.slice(2).includes('--skip-build');
let built = false;

/** Runs scripts/<script> on the Linux host with optional arguments. Returns the exit status. */
const vm = (script, args = []) => runRepoScript(script, args);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const steps = [
  { name: 'install (k3s, cert-manager, ingress)', run: () => vm('vm-k8s-install.sh') },
  ...(skipBuild
    ? []
    : [
        {
          name: 'build and push images',
          run: () => {
            built = true;
            return vm('docker-build-all.sh', ['--push']);
          },
        },
      ]),
  { name: 'data stores', run: () => vm('vm-k8s-data.sh') },
  { name: 'applications', run: () => vm('vm-k8s-apps.sh', built ? ['--restart'] : []) },
  { name: 'data check', run: () => vm('vm-k8s-check.sh') },
  { name: 'application check', run: () => vm('vm-k8s-apps-check.sh') },
  {
    name: 'wait for the login rate limit (65 s)',
    run: async () => {
      await sleep(65_000);
      return 0;
    },
  },
  {
    name: 'smoke test (sign-in over HTTPS)',
    run: () =>
      spawnSync(process.execPath, [path.join(here, 'smoke-cluster.mjs')], { stdio: 'inherit' })
        .status ?? 1,
  },
];

const state = describeCluster(vmMibFrom(undefined, process.env.TAXFILLER_VM_GB));
if (state?.states['local-vm'] === 'parked') {
  console.log(
    'note: local-vm is parked; the applications step applies the manifests and starts it at full size.',
  );
}
if (state && !state.decision.ok) {
  console.log(
    `WARNING: ${state.decision.message.replace(/^refusing to unpark local-vm/, 'starting local-vm')}`,
  );
  console.log(
    'Pods may restart and the Kubernetes API may drop out. Park an environment first (pnpm k8s:park <env>).',
  );
}

const results = steps.map((s) => ({ name: s.name, status: 'SKIP', secs: '-' }));
const stopKeepAlive = keepAlive();
const started = Date.now();
let failed = null;
try {
  for (const [i, s] of steps.entries()) {
    console.log(`\n### ${s.name}`);
    const t = Date.now();
    const status = await s.run();
    results[i] = {
      name: s.name,
      status: status === 0 ? 'PASS' : 'FAIL',
      secs: ((Date.now() - t) / 1000).toFixed(1),
    };
    if (status !== 0) {
      failed = s.name;
      break;
    }
  }
} finally {
  stopKeepAlive();
}

const width = Math.max(...results.map((r) => r.name.length));
console.log('\n== summary');
for (const r of results) {
  console.log(`${r.status.padEnd(4)}  ${r.name.padEnd(width)}  ${String(r.secs).padStart(7)} s`);
}
console.log(`total ${((Date.now() - started) / 1000).toFixed(1)} s`);
if (failed) {
  console.log(`\nFAILED at "${failed}"; see the output above. Remaining steps were not run.`);
  process.exit(1);
}
console.log('\nALL STEPS PASSED');
