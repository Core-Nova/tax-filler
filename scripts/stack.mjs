// The whole application as containers: every service, the BFF, the web app, the admin panel and the data stores
// (docker-compose.yml with docker-compose.apps.yml), on the machine that runs the containers (scripts/lib/linux-host.mjs:
// the VM on Windows and macOS). The other two ways to run everything: pnpm dev:stack (processes of this computer, for
// changing code) and pnpm k8s:up (the k3s cluster).
//   pnpm stack:up                    start the data stores and every application; builds the images that are missing
//   pnpm stack:up -- --e2e           with every feature switched on, as dev:stack -- --e2e
//   pnpm stack:up -- --build         build all images again first (after a code change); or name them: --build bff,client
//   pnpm stack:up -- --gateway       also Kong on http://localhost:8000, in front of the BFF as in the cluster
//   pnpm stack:up -- --scan          also ClamAV, and the malware scan of uploads switched on
//   pnpm stack:down [-- --all]       stop the applications (--all: the data stores too); no data is deleted
//   pnpm stack:status                state of each container
//   pnpm stack:logs [-- <name> ...]  the last lines of these containers, or of all
//   pnpm stack:build [-- <name> ...] build images (scripts/docker-build-all.sh), all or the named ones
// Uses the ports of dev:stack (8080 to 8097): only one of the two can run. Exit 3 when a port is taken.
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, existsSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { stringify } from 'yaml';
import { stackDocument } from './compose-gen.mjs';
import { appNames, EDGE_PORTS, PORTS, runOverride } from './lib/compose-apps.mjs';
import { dockerArgv, dockerPath, root, runRepoScript, target } from './lib/linux-host.mjs';
import { mergeFlags } from './lib/dev-stack-env.mjs';

const OVERRIDE = path.join(root, 'build/stack/run.yml');
const doc = stackDocument();
const names = appNames(doc);

function docker(args, options = {}) {
  const [cmd, full] = dockerArgv(args);
  const r = spawnSync(cmd, full, { stdio: 'inherit', encoding: 'utf8', ...options });
  if (r.error) throw r.error;
  return r;
}

/** docker compose over both files, the override of the last start and .env.local. */
function compose(args, options) {
  const files = ['docker-compose.yml', 'docker-compose.apps.yml'].map((f) => path.join(root, f));
  if (existsSync(OVERRIDE)) files.push(OVERRIDE);
  const env = path.join(root, '.env.local');
  return docker(
    [
      'compose',
      '--project-directory',
      dockerPath(root),
      ...files.flatMap((f) => ['-f', dockerPath(f)]),
      ...(existsSync(env) ? ['--env-file', dockerPath(env)] : []),
      ...args,
    ],
    options,
  );
}

function fail(message, code = 1) {
  console.error(`stack: ${message}`);
  process.exit(code);
}
const must = (status, what) => status !== 0 && fail(`${what} failed`, status ?? 1);

function build(images) {
  must(runRepoScript('docker-build-all.sh', images), 'building the images');
}

const images = names.filter((n) => n !== 'edge');

function missingImages() {
  const r = docker(['images', '--format', '{{.Repository}}:{{.Tag}}'], { stdio: 'pipe' });
  must(r.status, 'docker images');
  const have = new Set(r.stdout.split(/\r?\n/));
  return images.filter((n) => !have.has(`taxfiller/${n}:dev`));
}

/** True when something accepts connections on this port. */
async function taken(port) {
  const socket = net.connect({ host: '127.0.0.1', port });
  try {
    await once(socket, 'connect', { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false; // refused, or no answer
  } finally {
    socket.destroy();
  }
}

async function refuseTakenPorts() {
  const running = compose(['ps', '--services', '--status', 'running'], { stdio: 'pipe' });
  must(running.status, 'docker compose ps');
  const ours = new Set(running.stdout.split(/\r?\n/));
  const wanted = Object.entries(PORTS).filter(([name]) => !ours.has(name));
  if (!ours.has('edge')) wanted.push(...Object.entries(EDGE_PORTS));
  const results = await Promise.all(
    wanted.map(async ([name, port]) => (await taken(port)) && `${port} (${name})`),
  );
  const busy = results.filter(Boolean);
  if (busy.length)
    fail(`ports in use: ${busy.join(', ')}. Stop pnpm dev:stack or the program there first.`, 3);
}

/** The run's own settings: flags, and the user that may write dev-admins.env (this one; on Windows any user may). */
function writeOverride({ e2e, scan }) {
  const shell = { ...process.env };
  if (scan)
    shell.DOCUMENT_FLAGS_ENABLED = mergeFlags(shell.DOCUMENT_FLAGS_ENABLED, [
      'document.malware_scan',
    ]);
  const user = process.getuid ? `${process.getuid()}:${process.getgid()}` : null;
  mkdirSync(path.dirname(OVERRIDE), { recursive: true });
  const header = '# Written by pnpm stack:up for this run (scripts/stack.mjs); not committed.\n';
  writeFileSync(OVERRIDE, header + stringify(runOverride(doc, { e2e, user, shell })));
  // the mount needs a file: Docker would make a folder of a missing one. identity-service fills it.
  closeSync(openSync(path.join(root, 'dev-admins.env'), 'a', 0o600));
}

/** The value after `--build`: names, or all images. */
function toBuild(args) {
  const at = args.indexOf('--build');
  if (at < 0) return missingImages();
  const value = args[at + 1];
  return value && !value.startsWith('--') ? value.split(',') : images;
}

async function up(args) {
  const [e2e, gateway, scan] = ['--e2e', '--gateway', '--scan'].map((f) => args.includes(f));
  await refuseTakenPorts();
  const wanted = toBuild(args);
  if (wanted.length) build(wanted);
  const infra = [path.join(root, 'scripts/infra.mjs'), 'up'];
  must(spawnSync(process.execPath, infra, { stdio: 'inherit' }).status, 'infra:up');
  writeOverride({ e2e, scan });
  const profiles = [gateway && 'gateway', scan && 'clamav'].filter(Boolean);
  const extra = [gateway && 'kong', scan && 'clamav'].filter(Boolean);
  const flags = profiles.flatMap((p) => ['--profile', p]);
  const wait = ['up', '-d', '--wait', '--wait-timeout', '600'];
  const r = compose([...flags, ...wait, ...names, ...extra]);
  if (r.status !== 0) {
    compose(['ps', '-a', '--format', 'table {{.Service}}\t{{.Status}}']);
    fail('not every container became healthy; read one: pnpm stack:logs -- <name>', r.status ?? 1);
  }
  printAddresses(gateway);
}

function printAddresses(gateway) {
  console.log(`
The app          http://localhost:${EDGE_PORTS.client}
Admin panel      http://localhost:${EDGE_PORTS['admin-web']}   (staff passwords: dev-admins.env)
E-mails it sends http://localhost:8025${gateway ? '\nGateway (Kong)   http://localhost:8000' : ''}
Stop it with     pnpm stack:down`);
  if (target().kind === 'wsl')
    console.log('Keep the VM awake in another terminal: wsl -d Ubuntu-24.04 -- sleep infinity');
}

function down(args) {
  const profiles = ['--profile', 'gateway', '--profile', 'clamav'];
  const all = args.includes('--all');
  const what = all ? ['down'] : ['rm', '--stop', '--force', ...names, 'kong', 'clamav'];
  must(compose([...profiles, ...what]).status, 'stopping');
}

const [action, ...rest] = process.argv.slice(2);
const args = rest.filter((a) => a !== '--');
switch (action) {
  case 'up':
    await up(args);
    break;
  case 'down':
    down(args);
    break;
  case 'status':
    must(
      compose(['ps', '-a', '--format', 'table {{.Service}}\t{{.Status}}\t{{.Ports}}']).status,
      'status',
    );
    break;
  case 'logs':
    must(compose(['logs', '--tail', '200', ...args]).status, 'logs');
    break;
  case 'build':
    build(args);
    break;
  default:
    fail('usage: node scripts/stack.mjs up|down|status|logs|build (see the top of the file)', 2);
}
