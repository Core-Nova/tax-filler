// Lints every OpenAPI contract with Redocly (`pnpm contracts:lint`). Redocly 2 takes no glob patterns: a quoted
// `*.yaml` is dropped, and Windows shells do not expand it, so the files are listed here.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverContracts } from './api-docs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'package.json'));
const cli = path.join(path.dirname(require.resolve('@redocly/cli/package.json')), 'bin', 'cli.js');
const files = discoverContracts(path.join(ROOT, 'contracts', 'openapi')).map(
  (name) => `contracts/openapi/${name}.yaml`,
);
if (files.length === 0) {
  console.error('contracts:lint: no contract found in contracts/openapi');
  process.exit(1);
}
const result = spawnSync(
  process.execPath,
  [cli, 'lint', '--config', 'contracts/redocly.yaml', ...files],
  { cwd: ROOT, stdio: 'inherit' },
);
process.exit(result.status ?? 1);
