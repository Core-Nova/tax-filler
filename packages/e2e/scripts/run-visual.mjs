// Q05: the visual regression baselines (tests/visual, tag @visual) against the local stack.
//   pnpm --filter @taxfiller/e2e visual                 compare with the baselines
//   pnpm --filter @taxfiller/e2e visual:update          write new baselines (after a change made on purpose)
// Extra arguments go to Playwright (`pnpm --filter @taxfiller/e2e visual -- --project=mobile`). The default run
// (`pnpm e2e`) leaves these tests out; playwright.config.ts reads E2E_VISUAL for that.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const child = spawn('pnpm', ['exec', 'playwright', 'test', ...process.argv.slice(2)], {
  cwd: pkg,
  shell: true,
  stdio: 'inherit',
  env: { ...process.env, E2E_VISUAL: '1' },
});
child.on('exit', (code) => process.exit(code ?? 1));
