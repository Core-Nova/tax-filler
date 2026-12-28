// The Linux machine of a Mac: Lima by default (free, one file in the repository: deploy/vm/taxfiller.yaml), or OrbStack
// with TAXFILLER_LINUX=orb:taxfiller. On Windows the machine is WSL and on Linux this computer (deploy/vm/README.md).
//   pnpm vm:create [-- --cpus 8 --memory 20 --disk 200]   create, start, install the packages; safe to run again
//   pnpm vm:create -- --dry-run                           print the commands, run nothing
//   pnpm vm:start | vm:stop | vm:status
// Deleting the machine is left to you, because it deletes the databases in it: limactl delete taxfiller
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { linuxArgv, root, runRepoScript, target } from './lib/linux-host.mjs';

const TEMPLATE = path.join(root, 'deploy/vm/taxfiller.yaml');
const SIZES = { cpus: 8, memory: 20, disk: 200 };

/** --cpus/--memory/--disk (GiB) from the arguments; undefined when not given. Throws on anything but a whole number. */
export function sizesOf(args) {
  const sizes = {};
  for (const name of Object.keys(SIZES)) {
    const at = args.indexOf(`--${name}`);
    if (at < 0) continue;
    if (!/^[1-9]\d*$/.test(args[at + 1] ?? '')) throw new Error(`--${name} needs a whole number`);
    sizes[name] = Number(args[at + 1]);
  }
  return sizes;
}

/** The commands of an action for one kind of machine, in order. `exists`: the machine is there already. */
export function commandsFor(kind, name, action, { sizes = {}, exists = false, repo = root } = {}) {
  if (kind === 'lima') {
    const mount = JSON.stringify([{ location: repo, writable: true }]);
    const flags = Object.entries(sizes).map(([k, v]) => `--${k}=${v}`);
    const create = [
      'limactl',
      'create',
      '--tty=false',
      `--name=${name}`,
      ...flags,
      '--set',
      `.mounts = ${mount}`,
      TEMPLATE,
    ];
    return {
      create: [...(exists ? [] : [create]), ['limactl', 'start', '--tty=false', name]],
      restart: [
        ['limactl', 'stop', name],
        ['limactl', 'start', '--tty=false', name],
      ],
      start: [['limactl', 'start', '--tty=false', name]],
      stop: [['limactl', 'stop', name]],
      status: [['limactl', 'list', name]],
    }[action];
  }
  const { cpus = SIZES.cpus, memory = SIZES.memory } = sizes;
  return {
    // OrbStack shares one VM between its machines: the limits are the app's, and it mounts the home folder itself
    create: [
      ['orb', 'config', 'set', 'cpu', String(cpus)],
      ['orb', 'config', 'set', 'memory_mib', String(memory * 1024)],
      exists ? ['orb', 'start', name] : ['orb', 'create', 'ubuntu:noble', name],
    ],
    restart: [['orb', 'restart', name]],
    start: [['orb', 'start', name]],
    stop: [['orb', 'stop', name]],
    status: [['orb', 'info', name]],
  }[action];
}

const TOOL = {
  lima: ['limactl', 'brew install lima'],
  orb: ['orb', 'brew install --cask orbstack (commercial use needs a licence)'],
};

function run([cmd, ...args], options = { stdio: 'inherit' }) {
  return spawnSync(cmd, args, { encoding: 'utf8', ...options });
}

function runAll(commands) {
  for (const command of commands) {
    console.log(`$ ${command.join(' ')}`);
    const r = run(command);
    if (r.error || r.status !== 0) throw new Error(`${command[0]} ${command[1]} failed`);
  }
}

function machineExists(kind, name) {
  const [list, args] =
    kind === 'lima' ? ['limactl', ['list', '--quiet']] : ['orb', ['list', '--quiet']];
  const r = run([list, ...args], { stdio: 'pipe' });
  return !r.error && r.status === 0 && r.stdout.split(/\r?\n/).includes(name);
}

/** The repository is shared with the machine when it is created; a machine made for another copy does not see this one. */
function requireRepository() {
  const [cmd, args] = linuxArgv(['test', '-f', `${root}/package.json`]);
  if (run([cmd, ...args]).status !== 0)
    throw new Error(
      `the machine does not see ${root}: it was created for another folder. Add it with limactl edit ${target().name} (mounts), or use TAXFILLER_LINUX with another name`,
    );
}

function create(kind, name, args) {
  const exists = machineExists(kind, name);
  const sizes = sizesOf(args);
  if (exists && Object.keys(sizes).length)
    throw new Error(`${name} exists: change its size with limactl edit ${name}, stopped`);
  runAll(commandsFor(kind, name, 'create', { sizes, exists }));
  requireRepository();
  if (runRepoScript('vm-provision.sh') !== 0) throw new Error('installing the packages failed');
  runAll(commandsFor(kind, name, 'restart')); // the docker group applies from the next login
  if (runRepoScript('vm-check.sh') !== 0) throw new Error('the check failed');
  console.log('\nThe machine is ready. Next: pnpm setup');
}

function main([action, ...args]) {
  const { kind, name } = target();
  if (!['create', 'start', 'stop', 'status'].includes(action))
    throw new Error('usage: node scripts/vm-create.mjs create|start|stop|status');
  if (args.includes('--dry-run')) {
    const [machine, called] = TOOL[kind] ? [kind, name] : ['lima', 'taxfiller'];
    const steps = commandsFor(machine, called, action, { sizes: sizesOf(args) });
    console.log(steps.map((c) => c.join(' ')).join('\n'));
    return;
  }
  if (!TOOL[kind])
    throw new Error(
      `the Linux host is ${kind}${name ? `:${name}` : ''}, nothing to ${action}. On Windows: wsl --install -d Ubuntu-24.04; then pnpm vm vm-provision.sh (deploy/vm/README.md)`,
    );
  const [tool, hint] = TOOL[kind];
  if (run([tool, '--version'], { stdio: 'ignore' }).error)
    throw new Error(`${tool} not found: ${hint}`);
  if (action === 'create') create(kind, name, args);
  else runAll(commandsFor(kind, name, action));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`vm: ${e.message}`);
    process.exit(1);
  }
}
