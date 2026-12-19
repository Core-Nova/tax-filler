// Y15: zero-downtime deploy test. Starts the Playwright walk (tests/rollout/zero-downtime.spec.ts) against the cluster,
// waits until it is answering questions, then runs the restart driver (scripts/vm-rollout-test.sh, on the Linux host),
// tells the walk to finish and prints both reports side by side.
//   pnpm rollout:test [namespace] [--anonymous] [--probes-only] [--only a,b] [--rounds n] [--minutes n] [--url origin]
//   default namespace taxfiller (the local-vm environment); taxfiller-prod sets the prod URL and Mailpit namespace itself
// Environment: E2E_ROLLOUT_URL (default https://taxfiller.localhost), E2E_MAILPIT_NS (data namespace of the target,
// default taxfiller-data), E2E_ROLLOUT_MINUTES (minimum walk time), ROLLOUT_ONLY (space separated Deployments).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRolloutArgs } from './rollout-args.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '..');
const root = path.resolve(pkg, '../..');
let parsed;
try {
  parsed = parseRolloutArgs(process.argv.slice(2), process.env);
} catch (e) {
  console.error(`rollout: ${e.message}`);
  process.exit(2);
}
const ns = parsed.namespace;
const out = path.join(pkg, 'rollout-results');
mkdirSync(out, { recursive: true });
const stop = path.join(out, 'stop');
const ready = path.join(out, 'ready');
const report = path.join(out, 'report.json');
for (const f of [stop, ready, report]) rmSync(f, { force: true });

const env = {
  ...process.env,
  ...parsed.env,
  E2E_TARGET: 'cluster',
  E2E_ROLLOUT_STOP_FILE: stop,
  E2E_ROLLOUT_READY_FILE: ready,
  E2E_ROLLOUT_REPORT: report,
};
const walk = spawn('pnpm', ['exec', 'playwright', 'test', '-c', 'playwright.rollout.config.ts'], {
  cwd: pkg,
  env,
  shell: true,
  stdio: 'inherit',
});
let walkExit;
walk.on('exit', (code) => {
  walkExit = code ?? 1;
});

// test-quality: allow-sleep polling helper for the rollout driver (a separate process)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// test-quality: allow-sleep polls for the ready file or the walk exit, written by another process
for (let i = 0; i < 600 && !existsSync(ready) && walkExit === undefined; i += 1) await sleep(1000);
if (!existsSync(ready)) {
  console.error('the walk did not start answering questions; not restarting anything');
  process.exit(1);
}

process.stdout.write(`walk is answering; restarting the Deployments of ${ns}\n`);
// WSLENV hands the options to the script inside WSL (OrbStack, Lima and a Linux host pass the environment on their own)
const driverEnv = { ...process.env, ...parsed.env };
const WSLENV = ['ROLLOUT_ONLY', 'ROLLOUT_ROUNDS', 'ROLLOUT_TIMEOUT', process.env.WSLENV]
  .filter(Boolean)
  .join(':');
const driver = spawnSync('node', ['scripts/lib/linux-host.mjs', 'vm-rollout-test.sh', ns], {
  cwd: root,
  stdio: 'inherit',
  env: { ...driverEnv, WSLENV },
});
// test-quality: allow-clock timestamp written to the stop file for the rollout walk to read
writeFileSync(stop, new Date().toISOString());
// test-quality: allow-sleep polls for the ready file or the walk exit, written by another process
for (let i = 0; i < 180 && walkExit === undefined; i += 1) await sleep(1000);
if (walkExit === undefined) walk.kill();
process.stdout.write(`driver exit ${driver.status}, walk exit ${walkExit}\n`);
if (existsSync(report)) {
  const r = JSON.parse(readFileSync(report, 'utf8'));
  process.stdout.write(
    `${r.seconds}s, ${r.requests} app requests, ${r.probes} probes (${r.throttled} throttled), ${r.answers} answers, ${r.incidents.length} incidents\n`,
  );
}
process.exit(driver.status === 0 && walkExit === 0 ? 0 : 1);
