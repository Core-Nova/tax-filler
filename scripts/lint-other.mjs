// All file linters of CE08 in one go: docker, k8s, workflows, md (each against its baseline).
// Usage: node scripts/lint-other.mjs [--strict]   (pnpm lint:other)
// A tool that is not installed exits 2 in its wrapper: that is reported as "skipped" and does not fail the run
// unless --strict is given (CI uses --strict once the tools are installed there).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const wrappers = ['lint-docker.mjs', 'lint-k8s.mjs', 'lint-workflows.mjs', 'lint-md.mjs'];

/** 0 when every wrapper passed; 1 when one found new findings; 2 when the only failures are missing tools. */
export function combine(codes, strict) {
  if (codes.some((c) => c !== 0 && c !== 2)) return 1;
  if (codes.some((c) => c === 2)) return strict ? 1 : 0;
  return 0;
}

export function runAll(strict, run = defaultRun) {
  const codes = wrappers.map((w) => run(w));
  const skipped = wrappers.filter((_, i) => codes[i] === 2);
  if (skipped.length)
    console.error(`lint:other skipped (tool not installed): ${skipped.join(', ')}`);
  return combine(codes, strict);
}

function defaultRun(wrapper) {
  const file = fileURLToPath(new URL(wrapper, import.meta.url));
  return spawnSync(process.execPath, [file], { stdio: 'inherit' }).status ?? 1;
}

if (process.argv[1]?.endsWith('lint-other.mjs'))
  process.exit(runAll(process.argv.includes('--strict')));
