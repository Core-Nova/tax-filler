// Brings the whole k3s stack up inside the WSL VM and checks it end to end.
//   pnpm k8s:up                   install, build and push images, data, apps, checks, smoke test
//   pnpm k8s:up -- --skip-build   same, without rebuilding the images
// Stops at the first failing step. A background `sleep` in the VM keeps it from stopping during the run.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const VM = 'Ubuntu-24.04';
const VM_SCRIPTS = '/mnt/c/Users/fiher/coding/tax-filler/scripts';
const skipBuild = process.argv.slice(2).includes('--skip-build');
let built = false;

/** Runs scripts/<script> inside the VM with optional arguments. Returns the exit status. */
function vm(script, args = []) {
  const cmd = `tr -d '\\r' < ${VM_SCRIPTS}/${script} | bash -s -- ${args.join(' ')}`;
  const r = spawnSync('wsl', ['-d', VM, '--', 'bash', '-c', cmd], { stdio: 'inherit' });
  return r.status ?? 1;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function startKeepAlive() {
  const p = spawn('wsl', ['-d', VM, '--', 'sleep', '86400'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  p.on('error', () => {});
  p.unref();
  return p;
}

function stopKeepAlive(p) {
  p.kill();
  spawnSync('wsl', ['-d', VM, '--', 'pkill', '-f', 'sleep 86400'], { stdio: 'ignore' });
}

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

const results = steps.map((s) => ({ name: s.name, status: 'SKIP', secs: '-' }));
const keepAlive = startKeepAlive();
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
  stopKeepAlive(keepAlive);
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
