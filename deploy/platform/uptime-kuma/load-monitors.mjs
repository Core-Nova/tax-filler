// Loads monitors.json into a running Uptime Kuma (OP02). Uptime Kuma has no declarative configuration, so this talks to
// its Socket.IO API, the one its own UI uses. Idempotent: monitors are matched by name (updated, never duplicated, never
// deleted), the status page by slug.
//
//   node load-monitors.mjs --dry-run        print the plan, no network (works anywhere)
//   node load-monitors.mjs --print-hosts    the hosts the monitors call, one per line (for hostAliases)
//   node load-monitors.mjs --setup          create the first (admin) account if none exists
//   node load-monitors.mjs --sync           login, create or update monitors, pause or resume, save the status page
//
// Environment (never in git): KUMA_URL (default http://127.0.0.1:3001), KUMA_USER, KUMA_PASSWORD, and for --setup/--sync
// KUMA_CLIENT_DIR, a folder whose node_modules holds socket.io-client (scripts/vm-k8s-uptime.sh installs it in a
// throw-away container). The password is never printed.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  expandMonitors,
  monitoredHosts,
  monitorPayload,
  statusPageConfig,
  statusPageMonitorNames,
  validateConfig,
} from './monitors-lib.mjs';

const CONFIG_PATH = fileURLToPath(new URL('./monitors.json', import.meta.url));
const WAIT_MS = 15000;

/** Prints one line to standard output (the installer reads --print-hosts from it). */
function out(line) {
  process.stdout.write(`${line}\n`);
}

/** One Socket.IO session with Uptime Kuma; keeps the monitor list the server pushes after login. */
class KumaSession {
  monitors = {};
  gotList = false;

  onMonitorList = (list) => {
    this.monitors = list;
    this.gotList = true;
  };

  constructor(socket) {
    this.socket = socket;
    socket.on('monitorList', this.onMonitorList);
  }

  async connect() {
    this.socket.connect();
    for (let waited = 0; !this.socket.connected && waited < WAIT_MS; waited += 100)
      await sleep(100);
    if (!this.socket.connected) throw new Error('cannot connect to Uptime Kuma');
  }

  async call(event, ...args) {
    const answer = await this.socket.timeout(WAIT_MS).emitWithAck(event, ...args);
    if (answer && answer.ok === false) throw new Error(`${event}: ${answer.msg ?? 'refused'}`);
    return answer;
  }

  async waitForList() {
    for (let waited = 0; !this.gotList && waited < WAIT_MS; waited += 100) await sleep(100);
    if (!this.gotList) throw new Error('Uptime Kuma sent no monitor list');
  }

  close() {
    this.socket.close();
  }
}

function openSession() {
  const dir = process.env.KUMA_CLIENT_DIR;
  if (!dir) throw new Error('KUMA_CLIENT_DIR is not set (see the header of this file)');
  const { io } = createRequire(`${dir}/`)('socket.io-client');
  const url = process.env.KUMA_URL ?? 'http://127.0.0.1:3001';
  return new KumaSession(
    io(url, { autoConnect: false, reconnection: false, transports: ['websocket'] }),
  );
}

function credentials() {
  const { KUMA_USER: username, KUMA_PASSWORD: password } = process.env;
  if (!username || !password) throw new Error('KUMA_USER and KUMA_PASSWORD must be set');
  return { username, password };
}

async function setup(session) {
  const needed = await session.socket.timeout(WAIT_MS).emitWithAck('needSetup');
  if (!needed) {
    out('setup: an account exists already, nothing to do');
    return;
  }
  const { username, password } = credentials();
  await session.call('setup', username, password);
  out('setup: first account created');
}

async function login(session) {
  const { username, password } = credentials();
  await session.call('login', { username, password, token: '' });
  await session.waitForList();
}

/** Create or update one monitor, then pause or resume it to match `enabled`. Returns the monitor id. */
async function syncMonitor(session, monitor, defaults) {
  const existing = Object.values(session.monitors).find((m) => m.name === monitor.name);
  const payload = monitorPayload(monitor, defaults);
  let id;
  if (existing) {
    id = existing.id;
    await session.call('editMonitor', { ...existing, ...payload, id });
    out(`monitor updated: ${monitor.name}`);
  } else {
    id = (await session.call('add', payload)).monitorID;
    out(`monitor created: ${monitor.name}`);
  }
  await session.call(monitor.enabled ? 'resumeMonitor' : 'pauseMonitor', id);
  return id;
}

async function syncStatusPage(session, cfg, idsByName) {
  const config = statusPageConfig(cfg);
  const known = await session.socket.timeout(WAIT_MS).emitWithAck('getStatusPage', config.slug);
  if (!known || known.ok === false) await session.call('addStatusPage', config.title, config.slug);
  const monitorList = statusPageMonitorNames(cfg).map((name) => ({ id: idsByName[name] }));
  const groups = [{ name: cfg.statusPage.groupName, monitorList }];
  await session.call('saveStatusPage', config.slug, config, config.icon, groups);
  out(`status page saved: /status/${config.slug} (${monitorList.length} public components)`);
}

async function sync(session, cfg) {
  await login(session);
  const ids = {};
  for (const monitor of expandMonitors(cfg)) {
    ids[monitor.name] = await syncMonitor(session, monitor, cfg.defaults);
  }
  await syncStatusPage(session, cfg, ids);
}

function dryRun(cfg) {
  for (const m of expandMonitors(cfg)) {
    out(
      `${m.enabled ? 'active' : 'paused'}\t${m.public ? 'public' : 'private'}\t${m.name}\t${m.url}`,
    );
  }
  out(`status page /status/${cfg.statusPage.slug}: ${statusPageMonitorNames(cfg).join(', ')}`);
}

async function main(mode) {
  const cfg = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  const problems = validateConfig(cfg);
  if (problems.length) throw new Error(`monitors.json: ${problems.join('; ')}`);
  if (mode === '--dry-run') return dryRun(cfg);
  if (mode === '--print-hosts') return out(monitoredHosts(cfg).join('\n'));
  if (mode !== '--setup' && mode !== '--sync') throw new Error(`unknown mode: ${mode ?? '(none)'}`);
  const session = openSession();
  try {
    await session.connect();
    await (mode === '--setup' ? setup(session) : sync(session, cfg));
  } finally {
    session.close();
  }
}

main(process.argv[2]).catch((err) => {
  console.error(err.message);
  process.exit(1);
});
