// Runs the suite against the k3s cluster; a tiny launcher so it works in any Windows shell.
//   pnpm --filter @taxfiller/e2e test:cluster [playwright args]
import { spawnSync } from 'node:child_process';

const res = spawnSync('pnpm', ['exec', 'playwright', 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, E2E_TARGET: 'cluster' },
});
process.exit(res.status ?? 1);
