// Starts the whole application on this machine for development, in one terminal, on macOS, Linux or Windows.
// The containers (PostgreSQL, Redis, NATS, S3, Mailpit) must already run: pnpm infra:up.
//   pnpm dev:stack                         every service, the BFF and the web app
//   pnpm dev:stack -- --only identity,bff  just these (names below)
//   pnpm dev:stack -- --e2e                raises identity's password-reset limit and turns on the flags the e2e specs need
//                                          (identity.phone_number, notifications.sms with the http text sink, admin.email_templates,
//                                          firm.work, firm.document_requests, filing's consent.health_data and privacy.draft_delete, billing's
//                                          billing.withdrawal and one fictional test plan, and the individual client journey:
//                                          portal.* and billing.invoice_notice, privacy.taxpayer_keys in filing); flags already
//                                          set in the shell stay; admin-service (dev profile) switches on every client flag
//                                          of flags/registry.yaml that has no override yet (ADMIN_DEV_FLAGS_ON=client)
//   pnpm dev:stack -- --skip web           leave these out (CI serves the exported web build itself, S04)
//   pnpm dev:stack -- --ready-file <path>  write the file once every port above accepts connections (CI waits for it)
//   pnpm dev:stack -- --no-build           skip the Gradle build (use the jars already built)
//   pnpm dev:stack -- --logs [folder]      also write each service's output, unprefixed, to <folder>/<service>.log
//                                          (default .dev-logs, git-ignored, emptied at start); the log audit reads them:
//                                          node scripts/log-audit.mjs --dir .dev-logs (P04)
// Feature flags: each service reads the flags its environment turns on from its own *_FLAGS_ENABLED variable
// (PRACTICE_FLAGS_ENABLED=firm.practice, ..., DOCUMENT_FLAGS_ENABLED=firm.files); set them in the shell before the
// command, they are inherited by every child. Default: none, so the firm features answer 404.
// Always (with or without --e2e), identity, practice-service and work-service get fixed development secrets for the
// machine clients taxfiller-practice-service and taxfiller-work-service (scripts/lib/dev-stack-env.mjs, DEV_CLIENTS).
// Builds the Kotlin services once with Gradle (one build, no lock contention), then runs each jar. Output is
// prefixed with the service name. Ctrl+C stops everything.
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bffEnv, javaOptions, serviceEnv } from './lib/dev-stack-env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;

const KOTLIN = {
  identity: ['identity-service', 8081],
  'tax-engine': ['tax-engine', 8083],
  filing: ['filing-service', 8084],
  notification: ['notification-service', 8086],
  admin: ['admin-service', 8087],
  submission: ['submission-service', 8089],
  audit: ['audit-service', 8090],
  practice: ['practice-service', 8091],
  work: ['work-service', 8092],
  conversation: ['conversation-service', 8093],
  compliance: ['compliance-service', 8094],
  accounting: ['accounting-service', 8097],
  insights: ['insights-service', 8095],
  billing: ['billing-service', 8096],
};
const docs = path.join(root, 'services/document-service');
const OTHER = {
  'document-api': {
    cmd: 'uv',
    args: ['run', 'python', '-m', 'docscan.api'],
    cwd: docs,
    port: 8085,
  },
  'document-worker': { cmd: 'uv', args: ['run', 'python', '-m', 'docscan.worker'], cwd: docs },
  bff: { cmd: 'pnpm', args: ['--filter', '@taxfiller/bff', 'start'], cwd: root, port: 8080 },
  web: { cmd: 'pnpm', args: ['--filter', '@taxfiller/client', 'web'], cwd: root, port: 8082 },
};
const logsAt = args.indexOf('--logs');
const logDir =
  logsAt < 0
    ? null
    : path.resolve(
        root,
        args[logsAt + 1] && !args[logsAt + 1].startsWith('--') ? args[logsAt + 1] : '.dev-logs',
      );
if (logDir) mkdirSync(logDir, { recursive: true });
const skipAt = args.indexOf('--skip');
const skipped = skipAt < 0 ? [] : args[skipAt + 1].split(',');
const wanted = (name) => (!only || only.includes(name)) && !skipped.includes(name);

function buildKotlin(names) {
  if (names.length === 0 || args.includes('--no-build')) return;
  const tasks = names.map((n) => `:services:${KOTLIN[n][0]}:bootJar`);
  console.log(`[dev-stack] gradle ${tasks.join(' ')}`);
  const gradle = isWindows ? '.\\gradlew.bat' : './gradlew';
  const r = spawnSync(gradle, ['--console=plain', '-q', ...tasks], {
    cwd: root,
    stdio: 'inherit',
    shell: isWindows,
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

function jarOf(service) {
  const dir = path.join(root, 'services', service, 'build/libs');
  const jar =
    existsSync(dir) &&
    readdirSync(dir).find((f) => f.endsWith('.jar') && !f.endsWith('-plain.jar'));
  if (!jar) throw new Error(`no boot jar in ${dir}; run without --no-build`);
  return path.join(dir, jar);
}

/** Copies a child's output line by line, each line prefixed with the service name. */
function pipeLines(stream, out, prefix, file = null) {
  let rest = '';
  stream.on('data', (chunk) => {
    const lines = (rest + chunk).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) {
      out.write(`${prefix}${line}\n`);
      file?.write(`${line}\n`);
    }
  });
}

const children = [];
function start(name, cmd, cmdArgs, cwd, env = {}) {
  const child = spawn(cmd, cmdArgs, {
    cwd,
    env: { ...process.env, ...env },
    shell: isWindows,
    detached: !isWindows,
  });
  const prefix = `[${name}] `;
  const file = logDir ? createWriteStream(path.join(logDir, `${name}.log`), { flags: 'w' }) : null;
  pipeLines(child.stdout, process.stdout, prefix, file);
  pipeLines(child.stderr, process.stderr, prefix, file);
  child.on('exit', (code) => console.log(`${prefix}exited (${code})`));
  children.push(child);
}

function stopAll() {
  for (const c of children) {
    if (c.exitCode !== null) continue;
    if (isWindows) spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
    else {
      try {
        process.kill(-c.pid, 'SIGTERM');
      } catch {
        // already gone
      }
    }
  }
}

/** Extra environment of the BFF and of the scanner (API and worker). */
function otherEnv(name) {
  if (name === 'bff') return bffEnv(process.env);
  if (name.startsWith('document'))
    return serviceEnv('document', args.includes('--e2e'), process.env);
  return {};
}

const kotlinNames = Object.keys(KOTLIN).filter(wanted);
buildKotlin(kotlinNames);
for (const n of kotlinNames) {
  const env = serviceEnv(n, args.includes('--e2e'), process.env);
  start(n, 'java', [...javaOptions(), '-jar', jarOf(KOTLIN[n][0])], root, env);
}
for (const [n, o] of Object.entries(OTHER).filter(([n]) => wanted(n)))
  start(n, o.cmd, o.args, o.cwd, otherEnv(n));

const portList = [
  ...kotlinNames.map((n) => [n, KOTLIN[n][1]]),
  ...Object.entries(OTHER)
    .filter(([n, o]) => wanted(n) && o.port)
    .map(([n, o]) => [n, o.port]),
];
const ports = portList.map(([n, port]) => `${n} :${port}`);
console.log(
  `[dev-stack] starting ${ports.join(', ')}. Open http://localhost:8082 once the web app says it is ready.`,
);

function listening(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
  });
}

/** --ready-file: poll every port of the table above until all of them accept connections, then write the file. */
async function writeReadyFile(file) {
  for (;;) {
    const states = await Promise.all(portList.map(([, port]) => listening(port)));
    if (states.every(Boolean)) break;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  writeFileSync(file, 'ready\n');
  console.log(`[dev-stack] every port is listening; wrote ${file}`);
}
const readyAt = args.indexOf('--ready-file');
if (readyAt >= 0) void writeReadyFile(path.resolve(root, args[readyAt + 1]));
process.on('SIGINT', () => (stopAll(), process.exit(0)));
process.on('SIGTERM', () => (stopAll(), process.exit(0)));
