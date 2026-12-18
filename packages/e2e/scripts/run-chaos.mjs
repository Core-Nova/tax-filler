// Q09: chaos checks against the local-vm cluster. Puts everything back first (a cut-short earlier run), keeps the VM
// awake, runs the Playwright suite (tests/chaos) and puts everything back again however it ended, also on Ctrl+C.
//   pnpm --filter @taxfiller/e2e chaos            (or `pnpm chaos:test`)
//   pnpm --filter @taxfiller/e2e chaos -- -g "slow database"          one check
//   pnpm --filter @taxfiller/e2e chaos:restore                      only undo every fault
// Environment: see the header of tests/chaos/chaos.spec.ts (E2E_CHAOS_*). Only https://taxfiller.localhost is accepted.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keepAlive, runRepoScript } from '../../../scripts/lib/linux-host.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '..');
const restoreOnly = process.argv[2] === '--restore-only';

function restore(why) {
  process.stdout.write(`chaos: restoring everything (${why})\n`);
  return runRepoScript('vm-chaos-restore.sh');
}

function runSuite(args) {
  return new Promise((resolve) => {
    const child = spawn(
      'pnpm',
      ['exec', 'playwright', 'test', '-c', 'playwright.chaos.config.ts', ...args],
      {
        cwd: pkg,
        shell: true,
        stdio: 'inherit',
        env: { ...process.env, E2E_TARGET: 'cluster' },
      },
    );
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

const stopAwake = keepAlive();
let cleaned = false;
function cleanUp(why) {
  if (cleaned) return 0;
  cleaned = true;
  const status = restore(why);
  stopAwake();
  return status;
}
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => process.exit(cleanUp(sig) === 0 ? 130 : 1));
}

let suiteStatus = 0;
if (restoreOnly || restore('before the run') === 0) {
  suiteStatus = restoreOnly ? 0 : await runSuite(process.argv.slice(2));
} else {
  process.stderr.write(
    'chaos: could not restore before the run (is the cluster up? pnpm k8s:check); nothing was broken\n',
  );
  suiteStatus = 1;
}
const restoreStatus = cleanUp('after the run');
if (restoreStatus !== 0)
  process.stderr.write('chaos: SOME FAULT MAY REMAIN. Run: pnpm vm vm-chaos-restore.sh\n');
process.exit(suiteStatus === 0 && restoreStatus === 0 ? 0 : 1);
