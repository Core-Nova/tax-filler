// M05: the round-trip test of the printed form 2001. Renders the selected golden cases to PDF through the product's own code
// path (tax-engine test RoundTripRenderTest: engine -> FormPrinter -> libs/pdf), then reads them back with document-service
// (tests/roundtrip, run in document-service's environment) and compares with the golden values.
// Usage: pnpm test:roundtrip [--skip-render] [pytest args...]
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const out = resolve(root, 'build', 'roundtrip');

function run(cmd, args, cwd, env) {
  const r = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: isWindows,
    env: { ...process.env, ...env },
  });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

const [flag, ...rest] = process.argv.slice(2);
const skipRender = flag === '--skip-render';
const pytestArgs = skipRender ? rest : process.argv.slice(2);

if (!skipRender) {
  rmSync(out, { recursive: true, force: true }); // never read a PDF of an earlier run
  mkdirSync(out, { recursive: true });
  const gradle = run(
    isWindows ? '.\\gradlew.bat' : './gradlew',
    [
      '--console=plain',
      ':services:tax-engine:cleanTest',
      ':services:tax-engine:test',
      '--tests',
      '*RoundTripRenderTest*',
    ],
    root,
    { ROUNDTRIP_OUT: out },
  );
  if (gradle !== 0) process.exit(gradle);
}
process.exit(
  run(
    'uv',
    [
      'run',
      'pytest',
      '-c',
      'pyproject.toml',
      '../../tests/roundtrip',
      '-q',
      '-p',
      'no:cacheprovider',
      ...pytestArgs,
    ],
    resolve(root, 'services/document-service'),
    { ROUNDTRIP_DIR: out, ROUNDTRIP_REQUIRED: '1' },
  ),
);
