// Shell script lint (CE07, docs/engineering/coding-excellence.md, section Bash). Every tracked *.sh file must
//   1. use LF line endings,
//   2. have `set -euo pipefail` among its first lines,
//   3. pass shellcheck and shfmt (both run on the Linux host: the VM on Windows, OrbStack/Lima on macOS, this machine on Linux).
// Files listed in scripts/shell-baseline.json are known offenders; the list only shrinks.
// Usage: node scripts/lint-shell.mjs [--rules]   (pnpm lint:shell; --rules skips shellcheck and shfmt, no VM needed)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { linuxBash, repoPath, target } from './lib/linux-host.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const HEAD_LINES = 25;
const INSTALL_HINT =
  'install them on the Linux host: sudo apt-get install -y shellcheck shfmt (macOS: brew install shellcheck shfmt)';

/** Problems of one script's text: CR characters, a missing `set -euo pipefail` in the first lines. */
export function ruleProblems(name, text) {
  const problems = [];
  if (text.includes('\r')) problems.push(`${name}: CRLF line endings (use LF)`);
  if (/(^|\/)lib\//.test(name)) return problems; // sourced helpers inherit the caller's options
  const lines = text.replaceAll('\r', '').split('\n');
  const posix = /^#!\s*\/bin\/sh\b/.test(lines[0]);
  const wanted = posix
    ? /^\s*set\s+-eu\b/
    : /^\s*set\s+-euo\s+pipefail\b|^\s*set\s+-e\s+-u\s+-o\s+pipefail\b/;
  if (!lines.slice(0, HEAD_LINES).some((line) => wanted.test(line))) {
    problems.push(
      `${name}: no "${posix ? 'set -eu' : 'set -euo pipefail'}" in the first ${HEAD_LINES} lines`,
    );
  }
  return problems;
}

/** Tracked *.sh files (repository-relative, `/` separators). */
export function shellFiles(cwd = root) {
  const out = execFileSync('git', ['ls-files', '*.sh'], { cwd, encoding: 'utf8' });
  return out.split('\n').filter(Boolean);
}

export function readBaseline(cwd = root) {
  return JSON.parse(readFileSync(join(cwd, 'scripts/shell-baseline.json'), 'utf8'));
}

/** Splits findings into new ones (fail) and baselined ones; baseline entries without a finding are stale (fail). */
export function applyBaseline(files, problemsByFile, baseline) {
  const failures = [];
  for (const file of files) {
    const found = problemsByFile.get(file) ?? [];
    if (found.length > 0 && !baseline.includes(file)) failures.push(...found);
  }
  for (const file of baseline) {
    if (!files.includes(file))
      failures.push(`${file}: in shell-baseline.json but not tracked; remove it`);
    else if ((problemsByFile.get(file) ?? []).length === 0)
      failures.push(`${file}: in shell-baseline.json but clean now; remove it`);
  }
  return failures;
}

function toolsOnHost() {
  const probe = linuxBash('command -v shellcheck >/dev/null && command -v shfmt >/dev/null', {
    stdio: 'ignore',
  });
  return probe.status === 0;
}

/** Runs shellcheck and shfmt on the host over the files; returns problem lines per file ("" key for general ones). */
function runTools(files) {
  if (!toolsOnHost()) {
    return new Map([
      ['', [`shellcheck or shfmt not found on the Linux host (${target().kind}); ${INSTALL_HINT}`]],
    ]);
  }
  const list = files.map((f) => `'${f}'`).join(' ');
  const cmd = `cd '${repoPath()}' && { shellcheck -x -S warning -f gcc ${list}; shfmt -d ${list} | grep '^+++ ' | sed 's/^+++ \\([^[:space:]]*\\).*/\\1: not formatted (run shfmt -w)/'; true; }`;
  const res = linuxBash(cmd, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const byFile = new Map();
  for (const line of (res.stdout ?? '').split('\n').filter(Boolean)) {
    const file = line.split(':')[0].replace(/^\.\//, '');
    byFile.set(file, [...(byFile.get(file) ?? []), line]);
  }
  return byFile;
}

function main(argv) {
  const files = shellFiles();
  const problems = new Map();
  for (const file of files) {
    const found = ruleProblems(file, readFileSync(join(root, file), 'utf8'));
    if (found.length > 0) problems.set(file, found);
  }
  if (!argv.includes('--rules')) {
    for (const [file, found] of runTools(files))
      problems.set(file, [...(problems.get(file) ?? []), ...found]);
  }
  const general = problems.get('') ?? [];
  const failures = [...general, ...applyBaseline(files, problems, readBaseline())];
  for (const line of failures) console.error(line);
  if (failures.length > 0) {
    console.error(`lint:shell: ${failures.length} problem(s)`);
    return 1;
  }
  console.log(`lint:shell: ${files.length} scripts ok`);
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('lint-shell.mjs'))
  process.exit(main(process.argv.slice(2)));
