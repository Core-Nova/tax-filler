// `pnpm lint`: the one entry point (CE10). Runs every linter and repository check of scripts/lib/lint-checks.mjs,
// one after the other, does not stop at the first failure and prints a summary at the end.
//   pnpm lint                      every check; a check whose tool is not installed is SKIPPED with one line naming
//                                  the tool and how to install it (never a failure, never a silent pass)
//   pnpm lint --strict             CI mode (env LINT_STRICT=1): a skip is a failure for tools CI is expected to have
//   pnpm lint --reports            also write SARIF 2.1.0 to build/reports/sarif/<check>.sarif (env LINT_REPORTS=1)
//   pnpm lint --only a,b | --skip a,b | --list
// Exit code: 0 all checks passed or were skipped, 1 a check failed (or a strict skip), 2 bad arguments.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHECKS,
  missingToolLine,
  parseArgs,
  selectChecks,
  skipOutcome,
} from './lib/lint-checks.mjs';
import {
  mergeSarif,
  relativizeSarif,
  resultsFromEslintJson,
  resultsFromLines,
  sarifLog,
  writeSarif,
} from './lib/sarif.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPORT_DIR = join('build', 'reports', 'sarif');
const MODULE_DIRS = ['services', 'libs', 'jurisdictions', 'tools', 'apps', 'packages'];
const SKIP_DIRS = new Set(['node_modules', '.venv', '.git', '.gradle', 'src']);

/** True when the tool of a check is available. Tools that only the Linux host has are probed there. */
export function defaultProbe(tool) {
  if (tool === 'uv')
    return spawnSync('uv', ['--version'], { shell: true, stdio: 'ignore' }).status === 0;
  if (tool === 'shellcheck+shfmt')
    return probeLinuxHost('command -v shellcheck >/dev/null && command -v shfmt >/dev/null');
  return true; // tools probed by their own wrapper (exit code 2)
}

function probeLinuxHost(command) {
  const code = `import('./scripts/lib/linux-host.mjs').then((m)=>process.exit(m.linuxBash(${JSON.stringify(command)},{stdio:'ignore'}).status===0?0:1)).catch(()=>process.exit(1))`;
  return spawnSync(process.execPath, ['-e', code], { cwd: ROOT, stdio: 'ignore' }).status === 0;
}

/** Runs a shell command line, copies its output to the console and returns what it printed. */
export function defaultRunner(command, cwd, { quiet = false } = {}) {
  return new Promise((done) => {
    const child = spawn(command, { cwd, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d;
      if (!quiet) process.stdout.write(d);
    });
    child.stderr.on('data', (d) => {
      stderr += d;
      if (!quiet) process.stderr.write(d);
    });
    child.on('error', (e) => done({ code: 1, stdout, stderr: `${stderr}${e.message}` }));
    child.on('close', (code) => done({ code: code ?? 1, stdout, stderr }));
  });
}

const lastLineWith = (text, re) =>
  text
    .split(/\r?\n/)
    .reverse()
    .find((l) => re.test(l))
    ?.trim();

/** A check result with its defaults and the time it took. */
function timed(id, started, r) {
  return { id, code: 0, stdout: '', stderr: '', ...r, ms: Date.now() - started };
}

/** Runs one check and returns {id, status: pass|fail|skip, code, reason, stdout, stderr, ms}. */
export async function runCheck(check, args, deps) {
  const started = Date.now();
  if (check.disabled)
    return timed(check.id, started, { ...skipOutcome(check, '', args.strict), code: null });
  if (check.tool && !deps.probe(check.tool)) {
    return timed(check.id, started, {
      ...skipOutcome(check, missingToolLine(check), args.strict),
      code: null,
    });
  }
  const res = await deps.runner(check.run, join(deps.root, check.cwd ?? '.'));
  if (check.skipExit !== undefined && res.code === check.skipExit) {
    const reason =
      lastLineWith(`${res.stderr}\n${res.stdout}`, /not installed/i) ?? missingToolLine(check);
    return timed(check.id, started, {
      ...skipOutcome(check, reason, args.strict),
      code: res.code,
      ...res,
    });
  }
  return timed(check.id, started, { status: res.code === 0 ? 'pass' : 'fail', ...res });
}

function* walkDetekt(dir, root) {
  const full = join(root, dir);
  if (!existsSync(full)) return;
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const rel = join(dir, entry.name);
    if (entry.isFile() && rel.replaceAll('\\', '/').endsWith('build/reports/detekt/detekt.sarif'))
      yield rel;
    else if (entry.isDirectory() && !SKIP_DIRS.has(entry.name)) yield* walkDetekt(rel, root);
  }
}

/** The native SARIF of one `reports` entry, or null when it cannot be produced. */
export async function nativeReport(entry, deps) {
  const root = deps.root;
  if (entry.kind === 'detekt-merge') {
    const logs = MODULE_DIRS.flatMap((d) => [...walkDetekt(d, root)]).map((f) =>
      JSON.parse(readFileSync(join(root, f), 'utf8')),
    );
    if (logs.length === 0) return null;
    return relativizeSarif(mergeSarif(logs, 'detekt'), root);
  }
  const res = await deps.runner(entry.run, join(root, entry.cwd ?? '.'), { quiet: true });
  const json = JSON.parse(res.stdout);
  if (entry.kind === 'eslint-json') {
    return sarifLog({ tool: 'eslint', results: resultsFromEslintJson(json, root) });
  }
  return relativizeSarif(json, root);
}

/** The SARIF written for a check that has no native one: one result per output line of a failed run. */
export function derivedReport(check, result, root) {
  const failed = result.status === 'fail';
  const lines = failed ? errorLines(result) : [];
  const results = resultsFromLines(check.id, lines, (p) => existsSync(join(root, p)));
  return sarifLog({ tool: check.id, results });
}

function errorLines(result) {
  const err = result.stderr.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (err.length > 0) return err;
  return result.stdout
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .slice(-40);
}

/** Writes build/reports/sarif/<file> for a check (native when it has one and it works, else derived). */
export async function writeReports(check, result, deps) {
  const dir = join(deps.root, REPORT_DIR);
  const entries = check.reports ?? [{ file: `${check.id}.sarif`, kind: 'derived' }];
  const written = [];
  for (const entry of entries) {
    const target = join(dir, entry.file);
    if (result.status === 'skip') {
      rmSync(target, { force: true }); // a stale report of an earlier run would look like a pass
      continue;
    }
    let log = null;
    try {
      log =
        entry.kind === 'derived'
          ? derivedReport(check, result, deps.root)
          : await nativeReport(entry, deps);
    } catch (error) {
      deps.io.error(
        `lint: ${check.id}: no native SARIF (${error.message}); writing it from the output`,
      );
    }
    log ??= derivedReport(check, result, deps.root);
    writeSarif(target, log);
    written.push(entry.file);
  }
  return written;
}

function summaryLine(r) {
  const secs = `${(r.ms / 1000).toFixed(1)}s`;
  const detail = r.status === 'skip' ? `  ${r.reason}` : '';
  return `  ${r.status.toUpperCase().padEnd(5)} ${r.id.padEnd(16)} ${secs.padStart(8)}${detail}`;
}

/** Runs the selected checks; returns the exit code. `deps` = {root, io, runner, probe}. */
export async function runLint(args, deps, checks = CHECKS) {
  const selected = selectChecks(args, checks);
  const results = [];
  for (const check of selected) {
    deps.io.log(`\n== lint: ${check.id} ==`);
    const result = await runCheck(check, args, deps);
    if (result.status === 'skip') deps.io.log(`lint: SKIPPED ${check.id}: ${result.reason}`);
    if (result.status === 'fail' && result.reason)
      deps.io.error(`lint: ${check.id}: ${result.reason} (--strict)`);
    if (args.reports) result.reports = await writeReports(check, result, deps);
    results.push(result);
  }
  return finish(results, args, deps);
}

function finish(results, args, deps) {
  deps.io.log('\n== lint summary ==');
  for (const r of results) deps.io.log(summaryLine(r));
  const failed = results.filter((r) => r.status === 'fail');
  const skipped = results.filter((r) => r.status === 'skip');
  deps.io.log(
    `lint: ${results.length - failed.length - skipped.length} passed, ${failed.length} failed, ${skipped.length} skipped${args.strict ? ' (strict)' : ''}`,
  );
  if (args.reports) writeSummary(results, deps);
  return failed.length > 0 ? 1 : 0;
}

function writeSummary(results, deps) {
  const file = join(deps.root, 'build', 'reports', 'lint-summary.json');
  mkdirSync(dirname(file), { recursive: true });
  const rows = results.map(({ id, status, code, reason, ms, reports }) => ({
    id,
    status,
    code,
    reason,
    ms,
    reports,
  }));
  writeFileSync(file, `${JSON.stringify({ checks: rows }, null, 2)}\n`);
  deps.io.log(
    `lint: SARIF reports in ${REPORT_DIR.replaceAll('\\', '/')}/ and build/reports/lint-summary.json`,
  );
}

async function main(argv) {
  let args;
  try {
    args = parseArgs(argv, process.env);
    selectChecks(args);
  } catch (error) {
    console.error(`lint: ${error.message}`);
    return 2;
  }
  if (args.list) {
    for (const c of CHECKS) console.log(`${c.id.padEnd(16)} ${c.run}`);
    return 0;
  }
  return runLint(args, { root: ROOT, io: console, runner: defaultRunner, probe: defaultProbe });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
