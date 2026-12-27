// One command from a clean checkout to a smoke result (Q10), on macOS, Linux or Windows.
//   pnpm stack:smoke                   check tools, install, start containers and the whole dev stack, run the
//                                      @smoke suite, audit the run's logs, stop what it started
//   pnpm stack:smoke -- --keep         leave the stack running afterwards (stop it yourself; the pid is printed)
//   pnpm stack:smoke -- --skip-install do not run `pnpm install --frozen-lockfile`
//   pnpm stack:smoke -- --no-build     pass --no-build to dev-stack (reuse the jars already built)
//   pnpm stack:smoke -- --timeout <s>  how long the stack may take to come up (default 900)
// Steps: 1 prerequisites, 2 install, 3 pnpm infra:up, 4 dev-stack --e2e --logs (a child it owns), 5 wait for every
// health endpoint, 6 pnpm --filter @taxfiller/e2e smoke, 7 log audit, 8 stop that child's process tree (and only it).
// Exit: the smoke result when it failed; else 4 when the log audit found something; else 0. 2 = missing tool,
// 3 = a port is already taken (a stack you did not start: it is never stopped), 5 = the stack did not come up.
import { spawn, spawnSync } from 'node:child_process';
import { createConnection } from 'node:net';
import { existsSync, openSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dockerArgv } from './lib/linux-host.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const OS = { darwin: 'mac', linux: 'linux', win32: 'win' }[process.platform] ?? 'linux';
const LOG_DIR = '.dev-logs';

/** What the stack must answer, from scripts/dev-stack.mjs: [name, port, path]. */
export const HEALTH = [
  ['bff', 8080, '/api/v1/health'],
  ['identity', 8081, '/actuator/health'],
  ['web', 8082, '/'],
  ['tax-engine', 8083, '/actuator/health'],
  ['filing', 8084, '/actuator/health'],
  ['document-api', 8085, '/health/ready'],
  ['notification', 8086, '/actuator/health'],
  ['admin', 8087, '/actuator/health'],
  ['submission', 8089, '/actuator/health'],
  ['audit', 8090, '/actuator/health'],
  ['practice', 8091, '/actuator/health'],
  ['work', 8092, '/actuator/health'],
  ['conversation', 8093, '/actuator/health'],
  ['compliance', 8094, '/actuator/health'],
  ['accounting', 8097, '/actuator/health'],
  ['insights', 8095, '/actuator/health'],
  ['billing', 8096, '/actuator/health'],
].map(([name, port, urlPath]) => ({ name, port, url: `http://localhost:${port}${urlPath}` }));

const USAGE =
  'usage: pnpm stack:smoke [-- --keep] [--skip-install] [--no-build] [--timeout <seconds>]';

/** Parses the command line; returns {options} or {error}. */
export function parseArgs(argv) {
  const options = { keep: false, skipInstall: false, noBuild: false, timeoutSec: 900 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--') continue; // pnpm 12 passes the separator of `pnpm stack:smoke -- --keep` through
    if (a === '--keep') options.keep = true;
    else if (a === '--skip-install') options.skipInstall = true;
    else if (a === '--no-build') options.noBuild = true;
    else if (a === '--timeout') {
      const n = Number(argv[(i += 1)]);
      if (!Number.isFinite(n) || n <= 0)
        return { error: `--timeout needs a number of seconds. ${USAGE}` };
      options.timeoutSec = n;
    } else if (a === '--help' || a === '-h') return { error: USAGE };
    else return { error: `unknown option ${a}. ${USAGE}` };
  }
  return { options };
}

/** True when `pnpm install` has to run: no node_modules, or the lock file is newer than what was installed. */
export function installStale({ nodeModules, installedLock, lock }) {
  if (!nodeModules) return true;
  if (installedLock === null || installedLock === undefined) return true;
  return lock !== null && lock > installedLock;
}

/** Major version in a tool's version output ("openjdk version \"21.0.5\"", "v22.20.0", "pnpm 12.1"). */
export function majorOf(text) {
  const m = /(\d+)(?:\.\d+)?/.exec(String(text ?? ''));
  return m ? Number(m[1]) : NaN;
}

const HINTS = {
  node: {
    mac: 'brew install node@22',
    linux: 'nvm install 22 (https://nodejs.org)',
    win: 'winget install OpenJS.NodeJS.LTS',
  },
  pnpm: { mac: 'corepack enable', linux: 'corepack enable', win: 'corepack enable' },
  java: {
    mac: 'brew install --cask temurin@21',
    linux: 'sudo apt install openjdk-21-jdk',
    win: 'winget install EclipseAdoptium.Temurin.21.JDK',
  },
  uv: {
    mac: 'brew install uv',
    linux: 'curl -LsSf https://astral.sh/uv/install.sh | sh',
    win: 'winget install astral-sh.uv',
  },
  docker: {
    mac: 'start OrbStack/Colima/Docker Desktop, then pnpm setup:check',
    linux: 'install Docker Engine and start it (https://docs.docker.com/engine/install/)',
    win: 'start the WSL VM with Docker Engine (wsl -d Ubuntu-24.04 -- docker info); not Docker Desktop',
  },
};

/** Builds the prerequisite report: results are [{name, ok, detail}]; returns {ok, lines}. */
export function prerequisiteReport(results, os = OS) {
  const lines = [];
  for (const r of results) {
    lines.push(`${r.ok ? 'ok     ' : 'MISSING'} ${r.name}: ${r.detail}`);
    if (!r.ok) lines.push(`        fix: ${HINTS[r.name]?.[os] ?? 'see README, "Getting started"'}`);
  }
  return { ok: results.every((r) => r.ok), lines };
}

/**
 * Polls every check until each answers 2xx or the time is up. `fetchFn(url)` resolves to {ok} or rejects;
 * `now()` and `sleep(ms)` are injected so tests run on a fake clock; `aborted()` ends early (the stack exited).
 * Returns {ok, pending: [names still down], elapsedMs, aborted}.
 */
export async function waitForHealth({
  checks,
  fetchFn,
  now,
  sleep,
  timeoutMs,
  intervalMs = 2000,
  aborted = () => false,
  onUp = () => {},
}) {
  const started = now();
  let pending = [...checks];
  while (pending.length > 0) {
    const results = await Promise.all(pending.map((c) => probe(fetchFn, c)));
    for (const [i, up] of results.entries()) if (up) onUp(pending[i]);
    pending = pending.filter((_, i) => !results[i]);
    if (pending.length === 0) break;
    if (aborted())
      return {
        ok: false,
        pending: pending.map((c) => c.name),
        elapsedMs: now() - started,
        aborted: true,
      };
    if (now() - started >= timeoutMs) break;
    await sleep(intervalMs);
  }
  return {
    ok: pending.length === 0,
    pending: pending.map((c) => c.name),
    elapsedMs: now() - started,
    aborted: false,
  };
}

async function probe(fetchFn, check) {
  try {
    return Boolean((await fetchFn(check.url)).ok);
  } catch {
    return false;
  }
}

/** The one-line message for a stack that did not come up. */
export function failureMessage(result, timeoutMs) {
  const names = result.pending.join(', ');
  if (result.aborted) return `the dev stack exited before ${names} came up`;
  return `${names} did not answer its health check within ${Math.round(timeoutMs / 1000)} s`;
}

// ---- impure part ----------------------------------------------------------------------------------------

function out(text) {
  process.stdout.write(`[stack-smoke] ${text}\n`);
}

function run(cmd, args, { capture = false } = {}) {
  return spawnSync(cmd, args, {
    cwd: root,
    encoding: 'utf8',
    shell: isWindows,
    stdio: capture ? 'pipe' : 'inherit',
  });
}

function versionOf(cmd, args, pick = (t) => t) {
  const r = run(cmd, args, { capture: true });
  if (r.error || r.status !== 0) return null;
  return pick(`${r.stdout ?? ''}${r.stderr ?? ''}`.trim());
}

function probePrerequisites() {
  const pnpm = versionOf('pnpm', ['--version']);
  const java = versionOf('java', ['-version'], (t) => /version "(\d+)/.exec(t)?.[1] ?? t);
  const uv = versionOf('uv', ['--version']);
  const [dcmd, dargs] = dockerArgv(['compose', 'version']);
  const docker = versionOf(dcmd, dargs);
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  return [
    { name: 'node', ok: nodeMajor >= 22, detail: `v${process.versions.node} (need 22+)` },
    { name: 'pnpm', ok: pnpm !== null, detail: pnpm ?? 'not found' },
    {
      name: 'java',
      ok: java !== null && majorOf(java) >= 21,
      detail: java ? `${java} (need 21+)` : 'not found',
    },
    { name: 'uv', ok: uv !== null, detail: uv ?? 'not found' },
    {
      name: 'docker',
      ok: docker !== null,
      detail: docker
        ? `${docker.split('\n')[0]} (container host reachable)`
        : 'compose not reachable (VM or engine not running)',
    },
  ];
}

function mtime(file) {
  return existsSync(file) ? statSync(file).mtimeMs : null;
}

function needsInstall() {
  const nm = path.join(root, 'node_modules');
  return installStale({
    nodeModules: existsSync(nm),
    installedLock: mtime(path.join(nm, '.pnpm', 'lock.yaml')),
    lock: mtime(path.join(root, 'pnpm-lock.yaml')),
  });
}

function portTaken(port) {
  return new Promise((resolve) => {
    const s = createConnection({ port, host: '127.0.0.1' });
    s.once('connect', () => (s.destroy(), resolve(true)));
    s.once('error', () => resolve(false));
  });
}

function startStack(options, logFile) {
  const args = ['scripts/dev-stack.mjs', '--e2e', '--logs', LOG_DIR];
  if (options.noBuild) args.push('--no-build');
  const child = spawn(process.execPath, args, {
    cwd: root,
    detached: true,
    stdio: ['ignore', openLog(logFile), openLog(logFile)],
    windowsHide: true,
  });
  child.unref();
  return child;
}

function openLog(file) {
  return openSync(file, 'a');
}

/** Stops the child's process tree: taskkill /T on Windows, the process group elsewhere. Nothing else is touched. */
function stopTree(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (isWindows)
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // already gone
    }
  }
}

function step(n, text) {
  out(`${n}. ${text}`);
}

async function ensureFreePorts() {
  const taken = [];
  for (const c of HEALTH) if (await portTaken(c.port)) taken.push(`${c.name} :${c.port}`);
  return taken;
}

function installAndInfra(options) {
  if (!options.skipInstall && needsInstall()) {
    step(2, 'pnpm install --frozen-lockfile');
    const r = run('pnpm', ['install', '--frozen-lockfile']);
    if (r.status !== 0) return r.status ?? 1;
  } else step(2, 'dependencies are current (install skipped)');
  step(3, 'pnpm infra:up');
  return run('pnpm', ['infra:up']).status ?? 1;
}

function auditLogs() {
  step(7, `log audit of ${LOG_DIR}`);
  // by name: on Windows run() goes through the shell, which splits C:\Program Files\nodejs\node.exe at the space
  const r = run('node', ['scripts/log-audit.mjs', '--dir', LOG_DIR]);
  return r.status ?? 1;
}

async function main(argv) {
  const parsed = parseArgs(argv);
  if (parsed.error)
    return (process.stderr.write(`${parsed.error}\n`), parsed.error === USAGE ? 0 : 1);
  const { options } = parsed;
  step(1, 'prerequisites');
  const report = prerequisiteReport(probePrerequisites());
  for (const l of report.lines) out(`   ${l}`);
  if (!report.ok) return 2;
  const setup = installAndInfra(options);
  if (setup !== 0) return (out(`setup failed (exit ${setup})`), setup);
  const taken = await ensureFreePorts();
  if (taken.length > 0) {
    out(
      `ports already in use: ${taken.join(', ')}. Another stack is running; it was not started by this command, so it is left alone. Stop it yourself and run again.`,
    );
    return 3;
  }
  return runStack(options);
}

async function runStack(options) {
  const logFile = path.join(tmpdir(), `taxfiller-stack-smoke-${process.pid}.log`);
  step(4, `dev-stack --e2e --logs ${LOG_DIR} (its own output: ${logFile})`);
  const child = startStack(options, logFile);
  process.once('SIGINT', () => stopAndExit(child, 130));
  process.once('SIGTERM', () => stopAndExit(child, 143));
  try {
    return await smokeAndAudit(child, options);
  } finally {
    if (options.keep)
      out(
        `--keep: the stack stays up (dev-stack pid ${child.pid}; stop with ${isWindows ? `taskkill /pid ${child.pid} /T /F` : `kill -- -${child.pid}`})`,
      );
    else {
      out('8. stopping the dev stack this command started');
      stopTree(child);
    }
  }
}

function stopAndExit(child, code) {
  stopTree(child);
  process.exit(code);
}

async function smokeAndAudit(child, options) {
  step(5, `waiting for ${HEALTH.length} health endpoints (up to ${options.timeoutSec} s)`);
  const timeoutMs = options.timeoutSec * 1000;
  const wait = await waitForHealth({
    checks: HEALTH,
    fetchFn: (url) => fetch(url, { signal: AbortSignal.timeout(3000) }),
    now: Date.now,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    timeoutMs,
    aborted: () => child.exitCode !== null,
    onUp: (c) => out(`   up: ${c.name} :${c.port}`),
  });
  if (!wait.ok) return (out(failureMessage(wait, timeoutMs)), 5);
  step(6, 'pnpm --filter @taxfiller/e2e smoke');
  const smoke = run('pnpm', ['--filter', '@taxfiller/e2e', 'smoke']).status ?? 1;
  const audit = auditLogs();
  if (smoke !== 0) return smoke;
  return audit === 0 ? 0 : 4;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
