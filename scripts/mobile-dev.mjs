// Starts the Expo dev server for a real phone, with the app pointed at the local stack on this computer's
// network address instead of localhost (MB04). It never starts, stops or restarts the stack: run `pnpm dev:stack` first.
//   pnpm mobile:dev                       find the LAN address, print the pre-flight, start Expo (Expo Go)
//   pnpm mobile:dev -- --dev-client       for a development build (needed to sign in, see apps/client/README.md)
//   pnpm mobile:dev -- --host 192.168.1.20  use this address (when several adapters qualify)
//   pnpm mobile:dev -- --tunnel           let Expo tunnel the bundle (the stack is still reached on the host address)
//   pnpm mobile:dev -- --port 8099        port of the Expo dev server (default 8099; 8081 is identity's)
//   pnpm mobile:web                       serve the web app (mobile UI) on the LAN address for a phone browser (no native app)
//   pnpm mobile:dev -- --dry-run          print the command, the environment and the pre-flight, start nothing
//   pnpm mobile:dev -- --no-preflight     skip the port checks
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const STACK_PORTS = { bff: 8080, identity: 8081, web: 8082 };
export const DEFAULT_EXPO_PORT = 8099;

/** Adapter names of virtual, container, VPN and WSL / Hyper-V networks: not an address a phone can use. */
const VIRTUAL_NAME =
  /vethernet|wsl|hyper-v|vmware|vmnet|virtualbox|vbox|docker|\bbr-|veth|virbr|tailscale|zerotier|utun|\btun\d|\btap\d|vpn|loopback|bluetooth|ppp|awdl|llw|anpi|bridge\d/i;

/** Parses the command line; unknown arguments are an error so that a typo does not start Expo unnoticed. */
export function parseArgs(argv) {
  const out = {
    host: null,
    tunnel: false,
    devClient: false,
    web: false,
    dryRun: false,
    preflight: true,
    port: DEFAULT_EXPO_PORT,
    help: false,
    errors: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--') continue;
    if (a === '--tunnel') out.tunnel = true;
    else if (a === '--dev-client') out.devClient = true;
    else if (a === '--web') out.web = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--no-preflight') out.preflight = false;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--host' || a === '--port') {
      const value = argv[i + 1];
      i += 1;
      applyValue(out, a, value);
    } else out.errors.push(`unknown argument ${a}`);
  }
  return out;
}

function applyValue(out, flag, value) {
  if (flag === '--host') {
    if (isIpv4(value ?? '')) out.host = value;
    else out.errors.push('--host needs an IPv4 address such as 192.168.1.20');
    return;
  }
  const port = Number(value);
  if (Number.isInteger(port) && port > 1023 && port < 65536) out.port = port;
  else out.errors.push('--port needs a number from 1024 to 65535');
}

export function isIpv4(text) {
  const parts = text.split('.');
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

/** True for 10/8, 172.16/12 and 192.168/16: the ranges a home or office network hands out. */
export function isPrivateIpv4(address) {
  if (!isIpv4(address)) return false;
  const [a, b] = address.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * The usable addresses of this machine, from os.networkInterfaces(): IPv4, not internal, not link-local, not on
 * an adapter whose name says virtual / WSL / Hyper-V / VPN / container. Sorted so that private ranges come first.
 */
export function candidateAddresses(interfaces) {
  const found = [];
  for (const [name, entries] of Object.entries(interfaces ?? {})) {
    if (VIRTUAL_NAME.test(name)) continue;
    for (const e of entries ?? []) {
      const v4 = e.family === 'IPv4' || e.family === 4;
      if (!v4 || e.internal || e.address.startsWith('169.254.')) continue;
      found.push({ name, address: e.address, private: isPrivateIpv4(e.address) });
    }
  }
  const privateOnes = found.filter((c) => c.private);
  return privateOnes.length > 0 ? privateOnes : found;
}

/** {address, candidates, reason}: the address to use, or null with the reason (none found, or several to choose from). */
export function chooseAddress(interfaces, requested) {
  if (requested) return { address: requested, candidates: [], reason: null };
  const candidates = candidateAddresses(interfaces);
  if (candidates.length === 1) return { address: candidates[0].address, candidates, reason: null };
  const reason = candidates.length === 0 ? 'none' : 'several';
  return { address: null, candidates, reason };
}

/** The addresses the phone will call, all on the host address. */
export function stackUrls(host) {
  return {
    bff: `http://${host}:${STACK_PORTS.bff}`,
    identity: `http://${host}:${STACK_PORTS.identity}`,
    web: `http://${host}:${STACK_PORTS.web}`,
  };
}

/** The environment for Expo: the app reads EXPO_PUBLIC_* at bundle time (providers.tsx, nativeSignIn.ts, webLink.ts). */
export function buildEnv(host) {
  const urls = stackUrls(host);
  return {
    EXPO_PUBLIC_BFF_URL: urls.bff,
    EXPO_PUBLIC_IDENTITY_URL: urls.identity,
    EXPO_PUBLIC_WEB_URL: urls.web,
    REACT_NATIVE_PACKAGER_HOSTNAME: host,
  };
}

/**
 * The environment for the web app opened in a phone browser (owner decision 2026-12-20: the phone runs use the mobile web UI).
 * The browser calls the BFF on the host address; the app is served on it too.
 */
export function buildWebEnv(host) {
  const urls = stackUrls(host);
  return { EXPO_PUBLIC_BFF_URL: urls.bff, EXPO_PUBLIC_WEB_URL: urls.web };
}

/** The command line of `expo start` for the options; the working directory is apps/client. */
export function expoArgs(options) {
  if (options.web) return ['exec', 'expo', 'start', '--web', '--port', '8082', '--lan'];
  const args = ['exec', 'expo', 'start', '--port', String(options.port)];
  args.push(options.devClient ? '--dev-client' : '--go');
  args.push(options.tunnel ? '--tunnel' : '--lan');
  return args;
}

/** What identity and the BFF must have been started with, so that tokens issued to the phone are accepted. */
export function stackSettings(host) {
  return { IDENTITY_ISSUER: stackUrls(host).identity };
}

/**
 * What the stack needs for a phone browser: the BFF allows CORS and redirects only for its own APP_URL and builds its
 * callback from PUBLIC_URL, so both name the host address; the issuer as for the native app.
 */
export function webStackSettings(host) {
  const urls = stackUrls(host);
  return { IDENTITY_ISSUER: urls.identity, APP_URL: urls.web, PUBLIC_URL: urls.bff };
}

function finish(socket, resolve, ok) {
  socket.destroy();
  resolve(ok);
}

/** Resolves true when something accepts a TCP connection at host:port within the time. */
export function canConnect(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.setTimeout(timeoutMs, () => finish(socket, resolve, false));
    socket.once('connect', () => finish(socket, resolve, true));
    socket.once('error', () => finish(socket, resolve, false));
  });
}

/** One pre-flight line per stack port: listening on this machine, and answering on the LAN address (bound beyond loopback). */
export async function preflightPort(name, port, host, probe = canConnect) {
  const local = await probe('127.0.0.1', port);
  if (!local)
    return {
      name,
      port,
      status: 'down',
      note: 'nothing listens; start the stack (pnpm dev:stack)',
    };
  const lan = await probe(host, port);
  if (!lan) {
    return {
      name,
      port,
      status: 'loopback',
      note: `listens on localhost only; it must bind 0.0.0.0 or ${host}`,
    };
  }
  return { name, port, status: 'ok', note: `answers on ${host}:${port}` };
}

/** Compares the issuer the running identity reports with the one the phone will use; null when it cannot be read. */
export async function issuerCheck(host, fetchJson) {
  const expected = stackUrls(host).identity;
  const body = await fetchJson(`${expected}/.well-known/openid-configuration`);
  if (!body || typeof body.issuer !== 'string') return { status: 'unknown', expected };
  const same = body.issuer.replace(/\/$/, '') === expected;
  return { status: same ? 'ok' : 'differs', expected, actual: body.issuer };
}

async function fetchJson(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

function printChoice(choice) {
  if (choice.reason === 'none') {
    console.error(
      '[mobile:dev] no usable network address found (no Wi-Fi or Ethernet with a private IPv4).',
    );
  } else {
    console.error("[mobile:dev] several addresses qualify; pick the one on the phone's network:");
    for (const c of choice.candidates) console.error(`  ${c.address}  (${c.name})`);
  }
  console.error('Run again with: pnpm mobile:dev -- --host <address>');
}

function printPlan(options, host, env) {
  const urls = stackUrls(host);
  console.log(
    `[mobile:dev] host address ${host}; client: ${options.devClient ? 'development build' : 'Expo Go'}`,
  );
  console.log(`  app calls the BFF at      ${urls.bff}`);
  console.log(`  sign-in page (browser)    ${urls.identity}   redirect taxfiller://auth/callback`);
  console.log(`  web links open            ${urls.web}`);
  console.log(
    `  Expo dev server           port ${options.port}${options.tunnel ? ' (tunnel)' : ' (LAN)'}`,
  );
  console.log(`  set in the app environment: ${Object.keys(env).join(', ')}`);
  if (!options.devClient) {
    console.log(
      '  Expo Go cannot finish sign-in (its redirect is exp://, not registered); use --dev-client.',
    );
  }
}

function printWebPlan(host, env) {
  const urls = stackUrls(host);
  console.log(`[mobile:web] host address ${host}; the phone browser opens ${urls.web}`);
  console.log(`  the web app calls the BFF at ${urls.bff}`);
  console.log(`  set in the app environment: ${Object.keys(env).join(', ')}`);
  const settings = Object.entries(webStackSettings(host))
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');
  console.log(
    `  the stack must run with: ${settings}   (start it with --skip web; this serves the web app)`,
  );
}

function printPreflight(results, issuer, host, options = {}) {
  console.log('[mobile:dev] pre-flight (from this machine; the firewall is not tested by it):');
  for (const r of results) console.log(`  ${r.status.padEnd(8)} ${r.name} :${r.port}  ${r.note}`);
  if (issuer.status === 'differs') {
    console.log(
      `  WARNING identity reports issuer ${issuer.actual}, the phone uses ${issuer.expected}`,
    );
  } else if (issuer.status === 'unknown') {
    console.log('  issuer   not read from identity (not running, or no discovery document)');
  } else console.log('  issuer   identity reports the same issuer');
  const needs = options.web
    ? Object.entries(webStackSettings(host))
        .map(([k, v]) => `${k}=${v}`)
        .join(' ')
    : `IDENTITY_ISSUER=${stackSettings(host).IDENTITY_ISSUER}`;
  console.log(`  Stack must be started with ${needs} (see apps/client/README.md).`);
  if (process.platform === 'win32') {
    console.log(
      '  Windows: allow Node/Java through the firewall for private networks when Windows asks, or the phone times out.',
    );
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return console.log(readHelp());
  if (options.errors.length > 0) {
    for (const e of options.errors) console.error(`[mobile:dev] ${e}`);
    process.exitCode = 2;
    return undefined;
  }
  const choice = chooseAddress(os.networkInterfaces(), options.host);
  if (!choice.address) {
    printChoice(choice);
    process.exitCode = 2;
    return undefined;
  }
  const env = options.web ? buildWebEnv(choice.address) : buildEnv(choice.address);
  if (options.web) printWebPlan(choice.address, env);
  else printPlan(options, choice.address, env);
  if (options.preflight) {
    const results = [];
    for (const [name, port] of Object.entries(STACK_PORTS)) {
      if (options.web && name === 'web') continue;
      results.push(await preflightPort(name, port, choice.address));
    }
    printPreflight(results, await issuerCheck(choice.address, fetchJson), choice.address, options);
  }
  const args = expoArgs(options);
  if (options.dryRun) {
    console.log(`[mobile:dev] dry run: pnpm ${args.join(' ')}  (in apps/client)`);
    return undefined;
  }
  return run(args, env);
}

function readHelp() {
  return 'pnpm mobile:dev [-- --host <ip>] [--web] [--tunnel] [--dev-client] [--port <n>] [--dry-run] [--no-preflight]';
}

function run(args, env) {
  const child = spawn('pnpm', args, {
    cwd: path.join(root, 'apps/client'),
    env: { ...process.env, ...env },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  process.on('SIGINT', () => child.kill('SIGTERM'));
  process.on('SIGTERM', () => child.kill('SIGTERM'));
  child.on('exit', (code) => process.exit(code ?? 0));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
