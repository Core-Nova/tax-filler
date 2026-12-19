// TP03: runs a package's Vitest suite with v8 coverage (thresholds from docs/engineering/service-types.yaml through the
// package's vitest config). Run from the package folder: `node ../../scripts/run-coverage.mjs [vitest args]`.
// When @vitest/coverage-v8 is not installed for the package (it is a devDependency only where the lockfile has it)
// the run is skipped with a message and exit 0, so a missing provider never turns a test run red.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const cwd = process.cwd();
const require = createRequire(join(cwd, 'package.json'));
try {
  require.resolve('@vitest/coverage-v8/package.json');
} catch {
  console.log(
    `coverage skipped in ${cwd}: @vitest/coverage-v8 is not installed for this package (see skills/design/testing/SKILL.md, TP03)`,
  );
  process.exit(0);
}
const vitest = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
const result = spawnSync(
  process.execPath,
  [vitest, 'run', '--coverage', ...process.argv.slice(2)],
  {
    cwd,
    stdio: 'inherit',
  },
);
process.exit(result.status ?? 1);
