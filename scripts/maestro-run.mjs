// Runs the Maestro flows of the phone app (apps/client/.maestro) on an attached Android device or emulator (Q07, MB08).
// It never installs, starts or stops anything: it checks what is there and says what is missing.
//   pnpm mobile:e2e                     all flows, in the order of .maestro/config.yaml
//   pnpm mobile:e2e -- --flow 02        the flows whose file name starts with or contains this text
//   pnpm mobile:e2e -- --device emulator-5554   when several devices are attached
//   pnpm mobile:e2e -- --host 10.0.2.2  address the app uses for the stack (only checked, default: from mobile:dev)
//   pnpm mobile:e2e -- --dry-run        print the checks and the command, run nothing
// Credentials of a synthetic account come from E2E_MOBILE_EMAIL and E2E_MOBILE_PASSWORD (never from files).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { STACK_PORTS, canConnect } from './mobile-dev.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WORKSPACE = path.join(root, 'apps', 'client', '.maestro');
export const APP_ID = 'bg.taxfiller.client';

/** Parses the command line; an unknown argument is an error so that a typo does not run everything. */
export function parseArgs(argv) {
  const out = { flow: null, device: null, host: null, dryRun: false, help: false, errors: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--') continue;
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--flow' || a === '--device' || a === '--host') {
      const value = argv[i + 1];
      i += 1;
      if (!value || value.startsWith('--')) out.errors.push(`${a} needs a value`);
      else out[a.slice(2)] = value;
    } else out.errors.push(`unknown argument ${a}`);
  }
  return out;
}

/** The flow files of the workspace, sorted; `filter` keeps those whose name contains it. */
export function listFlows(dir = path.join(WORKSPACE, 'flows'), filter = null) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml') && (!filter || f.includes(filter)))
    .sort()
    .map((f) => path.join(dir, f));
}

/** Device ids from the text of `adb devices` (lines ending in a tab and "device"; "offline" and "unauthorized" do not count). */
export function parseAdbDevices(text) {
  return text
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p.length >= 2 && p[1] === 'device')
    .map((p) => p[0]);
}

/**
 * What stops a run, as a list of plain sentences. `facts` is what was found:
 * { maestro: bool, adb: bool, devices: string[], device: string|null, appInstalled: bool|null,
 *   email: bool, password: bool, flows: number, closed: string[] (stack ports not answering) }.
 */
export function missingPrerequisites(facts) {
  const out = [];
  if (!facts.maestro) {
    out.push(
      'Maestro is not installed (the `maestro` command is not on the PATH). See https://maestro.mobile.dev for the installer.',
    );
  }
  if (!facts.adb) {
    out.push(
      'adb is not found (Android SDK platform-tools): put it on the PATH or set ANDROID_HOME.',
    );
  } else if (facts.devices.length === 0) {
    out.push(
      'No Android device or emulator is attached (`adb devices` lists none). Start an AVD or connect a phone with USB debugging.',
    );
  } else if (facts.device && !facts.devices.includes(facts.device)) {
    out.push(`The device ${facts.device} is not attached (attached: ${facts.devices.join(', ')}).`);
  } else if (!facts.device && facts.devices.length > 1) {
    out.push(
      `Several devices are attached (${facts.devices.join(', ')}): pick one with --device <id>.`,
    );
  }
  if (facts.appInstalled === false) {
    out.push(
      `The app ${APP_ID} is not installed on the device: install a development build (pnpm mobile:dev -- --dev-client, see apps/client/README.md).`,
    );
  }
  if (!facts.email)
    out.push(
      'E2E_MOBILE_EMAIL is not set (the e-mail of a synthetic account, e.g. @example.test).',
    );
  if (!facts.password) out.push('E2E_MOBILE_PASSWORD is not set (the password of that account).');
  if (facts.flows === 0) out.push('No flow files found under apps/client/.maestro/flows.');
  for (const name of facts.closed) {
    out.push(
      `The local stack does not answer on ${name} (run \`pnpm dev:stack\`, with IDENTITY_ISSUER set to an address the device can reach).`,
    );
  }
  return out;
}

/** The maestro command line: workspace or one flow file and the device. Credentials go by environment (MAESTRO_*), not by argument. */
export function maestroArgs({ flows, workspace = WORKSPACE, device, all }) {
  const args = [];
  if (device) args.push('--device', device);
  args.push('test');
  args.push(all ? workspace : (flows[0] ?? workspace));
  return args;
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32' });
  return r.error || r.status === null ? null : r;
}

function adbPath() {
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const fromSdk = sdk ? path.join(sdk, 'platform-tools', exe) : null;
  if (fromSdk && existsSync(fromSdk)) return fromSdk;
  return run('adb', ['version']) ? 'adb' : null;
}

async function gather(opts, flows) {
  const maestro = run('maestro', ['--version']);
  const adb = adbPath();
  const list = adb ? run(adb, ['devices']) : null;
  const devices = list ? parseAdbDevices(list.stdout) : [];
  const device = opts.device ?? (devices.length === 1 ? devices[0] : null);
  let appInstalled = null;
  if (adb && device) {
    const pm = run(adb, ['-s', device, 'shell', 'pm', 'list', 'packages', APP_ID]);
    appInstalled = pm ? pm.stdout.includes(`package:${APP_ID}`) : null;
  }
  const closed = [];
  for (const [name, port] of Object.entries(STACK_PORTS)) {
    if (name === 'web') continue;
    if (!(await canConnect('127.0.0.1', port))) closed.push(`${name} (port ${port})`);
  }
  return {
    facts: {
      maestro: Boolean(maestro && maestro.status === 0),
      adb: Boolean(adb),
      devices,
      device: opts.device,
      appInstalled,
      email: Boolean(process.env.E2E_MOBILE_EMAIL),
      password: Boolean(process.env.E2E_MOBILE_PASSWORD),
      flows: flows.length,
      closed,
    },
    device,
  };
}

const HELP = `Usage: pnpm mobile:e2e [-- --flow <text>] [--device <id>] [--dry-run]
Needs: Maestro, adb with one device or emulator, the dev build ${APP_ID}, the local stack (pnpm dev:stack),
E2E_MOBILE_EMAIL and E2E_MOBILE_PASSWORD (a synthetic account).`;

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help || opts.errors.length > 0) {
    for (const e of opts.errors) console.error(e);
    console.log(HELP);
    process.exitCode = opts.errors.length > 0 ? 2 : 0;
    return;
  }
  const flows = listFlows(undefined, opts.flow);
  const { facts, device } = await gather(opts, flows);
  const missing = missingPrerequisites(facts);
  const args = maestroArgs({ flows, device, all: !opts.flow });
  console.log(`flows: ${flows.map((f) => path.basename(f)).join(', ') || '(none)'}`);
  console.log(`maestro ${args.join(' ')}`);
  if (missing.length > 0) {
    console.error('\nCannot run the Maestro flows yet:');
    for (const m of missing) console.error(`  - ${m}`);
    process.exitCode = 2;
    return;
  }
  if (opts.dryRun) return;
  const child = spawn('maestro', args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      // Maestro hands environment variables with this prefix to the flows as ${MAESTRO_EMAIL} and ${MAESTRO_PASSWORD}
      MAESTRO_EMAIL: process.env.E2E_MOBILE_EMAIL,
      MAESTRO_PASSWORD: process.env.E2E_MOBILE_PASSWORD,
    },
  });
  child.on('exit', (code) => process.exit(code ?? 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
