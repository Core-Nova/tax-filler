// Shared logic of the file linters of CE08 (lint-docker, lint-k8s, lint-workflows, lint-md): file selection,
// per-file finding counts from tool output, the baseline, and the "tool not installed" path.
// A baseline is scripts/lint-baselines/<name>.json: {"<file>": <count of known findings>}; it only shrinks.
// An absent baseline means "no known findings".
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { linuxBash, repoPath } from './linux-host.mjs';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const INSTALL_HINT = 'run pnpm vm vm-lint-tools-install.sh';
const HOST_PATH = 'export PATH="$HOME/.local/bin:$PATH";';

/** Files that never go to a linter: environment files hold secrets (and are git-ignored anyway). */
export function isExcluded(file) {
  const base = file.split('/').pop();
  return base === '.env' || base.startsWith('.env.') || base.endsWith('.env');
}

/** Tracked files (repository-relative, `/` separators) accepted by `match`, minus the excluded ones. */
export function trackedFiles(match, cwd = root) {
  const out = execFileSync('git', ['ls-files'], { cwd, encoding: 'utf8', maxBuffer: 1 << 26 });
  return out
    .split('\n')
    .filter(Boolean)
    .filter((f) => match(f) && !isExcluded(f));
}

/** Counts findings per file; `fileOf` maps one output line to its file or null for lines that are no finding. */
export function countFindings(output, fileOf) {
  const counts = {};
  for (const line of output.replaceAll('\r', '').split('\n')) {
    const file = line.trim() === '' ? null : fileOf(line);
    if (file) counts[file.replace(/^\.\//, '')] = (counts[file.replace(/^\.\//, '')] ?? 0) + 1;
  }
  return counts;
}

export function baselinePath(name, cwd = root) {
  return join(cwd, 'scripts', 'lint-baselines', `${name}.json`);
}

export function readBaseline(name, cwd = root) {
  const file = baselinePath(name, cwd);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

export function writeBaseline(name, counts, cwd = root) {
  const file = baselinePath(name, cwd);
  mkdirSync(dirname(file), { recursive: true });
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
}

/** Problems of the comparison: more findings than the baseline allows (fail), fewer (fail: shrink the baseline). */
export function compareBaseline(counts, baseline) {
  const problems = [];
  for (const [file, n] of Object.entries(counts)) {
    const allowed = baseline[file] ?? 0;
    if (n > allowed) problems.push(`${file}: ${n} finding(s), baseline allows ${allowed}`);
  }
  for (const [file, allowed] of Object.entries(baseline)) {
    const n = counts[file] ?? 0;
    if (n < allowed)
      problems.push(`${file}: ${n} finding(s), baseline has ${allowed}; run with --update`);
  }
  return problems;
}

/** The message of a missing tool. */
export function notInstalled(tool, hint = INSTALL_HINT) {
  return `tool not installed: ${tool} (${hint})`;
}

/** True when `tool` exists on the Linux host (~/.local/bin included). */
export function toolOnHost(tool) {
  return linuxBash(`${HOST_PATH} command -v ${tool} >/dev/null`, { stdio: 'ignore' }).status === 0;
}

/** Runs a shell command in the repository on the Linux host and returns stdout and stderr together. */
export function runOnHost(cmd) {
  const full = `${HOST_PATH} cd '${repoPath()}' && { ${cmd}; } 2>&1; true`;
  const res = linuxBash(full, { encoding: 'utf8', maxBuffer: 1 << 28 });
  return res.stdout ?? '';
}

/** Single-quotes file names for a bash command line. */
export function quoteAll(files) {
  return files.map((f) => `'${f.replaceAll("'", "'\\''")}'`).join(' ');
}

/**
 * Shared main of a wrapper: spec = {name, tool, hint?, files, command(files) -> shell, fileOf(line), runner?}.
 * `--update` rewrites the baseline from the current findings. Returns the exit code.
 */
export function runLint(spec, argv, io = console) {
  const present = spec.toolPresent ? spec.toolPresent() : toolOnHost(spec.tool);
  if (!present) {
    io.error(`lint:${spec.name}: ${notInstalled(spec.tool, spec.hint)}`);
    return 2;
  }
  const files = spec.files();
  const output = (spec.runner ?? runOnHost)(spec.command(files));
  if (spec.failOn?.test(output)) {
    io.error(output.trim().split('\n').slice(0, 20).join('\n'));
    io.error(`lint:${spec.name}: the tool reported an error, not findings`);
    return 1;
  }
  const counts = countFindings(output, spec.fileOf);
  if (argv.includes('--update')) {
    writeBaseline(spec.name, counts);
    io.log(
      `lint:${spec.name}: baseline written (${Object.values(counts).reduce((a, b) => a + b, 0)} finding(s) in ${Object.keys(counts).length} file(s))`,
    );
    return 0;
  }
  const problems = compareBaseline(counts, readBaseline(spec.name));
  for (const p of problems) io.error(p);
  if (problems.length > 0) {
    io.error(`lint:${spec.name}: ${problems.length} problem(s)`);
    return 1;
  }
  io.log(`lint:${spec.name}: ${files.length} files ok`);
  return 0;
}
