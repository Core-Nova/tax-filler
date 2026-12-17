// Small cross-platform launcher for the non-Node toolchains.
//   node scripts/run.mjs gradle <args...>
//   node scripts/run.mjs python-test | python-lint | python-shape
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const docService = resolve(root, 'services/document-service');

function run(cmd, args, cwd = root) {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: isWindows });
  if (r.error) {
    console.error(r.error.message);
    process.exit(1);
  }
  process.exit(r.status ?? 1);
}

const [what, ...rest] = process.argv.slice(2);
switch (what) {
  case 'gradle':
    run(isWindows ? '.\\gradlew.bat' : './gradlew', ['--console=plain', ...rest]);
    break;
  case 'python-test':
    run('uv', ['run', 'pytest', '-q', ...rest], docService);
    break;
  case 'python-shape':
    run('uv', ['run', 'python', '../../scripts/check-code-shape.py', ...rest], docService);
    break;
  case 'python-lint':
    run('uv', ['run', 'ruff', 'check', '.', '../../tests/roundtrip', ...rest], docService);
    break;
  default:
    console.error(
      'usage: node scripts/run.mjs gradle <args> | python-test | python-lint | python-shape',
    );
    process.exit(2);
}
