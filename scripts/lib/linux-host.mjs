// Runs commands on "the Linux host": the machine where k3s, the image registry and the VM-side scripts
// (scripts/vm-*.sh, scripts/docker-build-all.sh) live.
//
//   Windows  WSL 2 distribution            TAXFILLER_LINUX=wsl:Ubuntu-24.04   (default)
//   macOS    OrbStack Linux machine         TAXFILLER_LINUX=orb:taxfiller      (default)
//            or a Lima instance             TAXFILLER_LINUX=lima:taxfiller
//   Linux    this machine                   TAXFILLER_LINUX=local              (default)
//
// CLI (also `pnpm vm …`):
//   node scripts/lib/linux-host.mjs <script.sh> [args…]   run scripts/<script.sh> on the Linux host
//   node scripts/lib/linux-host.mjs --where                print the target and the repository path there
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '../..');

const DEFAULTS = { win32: 'wsl:Ubuntu-24.04', darwin: 'orb:taxfiller' };

/** The configured target as {kind, name}: kind is wsl, orb, lima or local. */
export function target() {
  const legacyWsl = process.env.TAXFILLER_WSL_DISTRO && `wsl:${process.env.TAXFILLER_WSL_DISTRO}`;
  const raw = process.env.TAXFILLER_LINUX ?? legacyWsl ?? DEFAULTS[process.platform] ?? 'local';
  const [kind, name = ''] = raw.split(':');
  if (!['wsl', 'orb', 'lima', 'local'].includes(kind)) {
    throw new Error(
      `TAXFILLER_LINUX=${raw}: expected wsl:<distro>, orb:<machine>, lima:<instance> or local`,
    );
  }
  return { kind, name };
}

/** The repository path as the Linux host sees it (WSL mounts C:\ at /mnt/c; OrbStack and Lima mount the home folder at the same path). */
export function repoPath() {
  if (target().kind !== 'wsl') return root;
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(root);
  if (!m) throw new Error(`cannot map ${root} into WSL`);
  return `/mnt/${m[1].toLowerCase()}/${m[2].replaceAll('\\', '/')}`;
}

/** [command, args] that run argv on the Linux host. */
export function linuxArgv(argv) {
  const { kind, name } = target();
  switch (kind) {
    case 'wsl':
      return ['wsl', ['-d', name, '--', ...argv]];
    case 'orb':
      return ['orb', ['-m', name, ...argv]];
    case 'lima':
      return ['limactl', ['shell', name, ...argv]];
    default:
      return [argv[0], argv.slice(1)];
  }
}

/** spawnSync of argv on the Linux host. */
export function linuxSync(argv, options = {}) {
  const [cmd, args] = linuxArgv(argv);
  return spawnSync(cmd, args, options);
}

/** Background spawn of argv on the Linux host. */
export function linuxSpawn(argv, options = {}) {
  const [cmd, args] = linuxArgv(argv);
  return spawn(cmd, args, options);
}

/** Runs a bash command line on the Linux host with KUBECONFIG and REPO set. */
export function linuxBash(cmd, options = {}) {
  return linuxSync(['bash', '-c', `${prelude()} ${cmd}`], options);
}

/** Runs a bash script given as text on the Linux host (stdin; no quoting needed). */
export function linuxScript(text, options = {}) {
  return linuxSync(['bash', '-s'], {
    ...options,
    input: `${prelude()}\n${text.replace(/\r/g, '')}`,
  });
}

/** Runs scripts/<name> on the Linux host; CR characters are stripped in case of a Windows checkout. */
export function runRepoScript(name, args = [], options = { stdio: 'inherit' }) {
  const file = `${repoPath()}/scripts/${name}`;
  const quoted = args.map((a) => `'${String(a).replaceAll("'", "'\\''")}'`).join(' ');
  return linuxBash(`tr -d '\\r' < '${file}' | bash -s -- ${quoted}`, options).status ?? 1;
}

/** Only WSL stops its VM when no command runs; elsewhere this is a no-op. Returns a stop function. */
export function keepAlive() {
  if (target().kind !== 'wsl') return () => {};
  const p = linuxSpawn(['sleep', '86400'], { detached: true, stdio: 'ignore', windowsHide: true });
  p.on('error', () => {});
  p.unref();
  return () => {
    p.kill();
    linuxSync(['pkill', '-f', 'sleep 86400'], { stdio: 'ignore' });
  };
}

/** docker on the machine that runs the local containers (pnpm infra:*): WSL on Windows, docker itself elsewhere. */
export function dockerArgv(args) {
  return process.platform === 'win32' ? linuxArgv(['docker', ...args]) : ['docker', args];
}

function prelude() {
  return `export KUBECONFIG="$HOME/.kube/config" REPO='${repoPath()}';`;
}

function main(argv) {
  if (argv[0] === '--where' || argv.length === 0) {
    const t = target();
    console.log(`target: ${t.kind}${t.name ? `:${t.name}` : ''}\nrepository there: ${repoPath()}`);
    if (argv.length === 0)
      console.log('usage: node scripts/lib/linux-host.mjs <script.sh> [args…] | --where');
    return 0;
  }
  return runRepoScript(argv[0], argv.slice(1));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
