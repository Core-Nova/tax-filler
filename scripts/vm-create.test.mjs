// The Mac's Linux machine (pnpm vm:create): the commands per kind, and the Lima file they use.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { DEFAULT_VM_GB } from './lib/k8s-budget.mjs';
import { commandsFor, sizesOf } from './vm-create.mjs';

const template = parse(
  readFileSync(new URL('../deploy/vm/taxfiller.yaml', import.meta.url), 'utf8'),
);

test('the Lima machine uses the Mac processor, leaves room for macOS and has no engine of its own', () => {
  assert.equal(template.vmType, 'vz');
  assert.equal(template.arch, undefined, 'no arch: the one of the Mac');
  assert.deepEqual([template.cpus, template.memory, template.disk], [8, '20GiB', '200GiB']);
  assert.deepEqual(template.containerd, { system: false, user: false });
  assert.equal(template.mounts, undefined, 'the repository is mounted by vm:create, nothing else');
});

test('create mounts only the repository, at its own path, and starts the machine; again only starts', () => {
  const [create, start] = commandsFor('lima', 'taxfiller', 'create', {
    sizes: { cpus: 6 },
    repo: '/Users/a b/tax',
  });
  assert.deepEqual(create.slice(0, 7), [
    'limactl',
    'create',
    '--tty=false',
    '--name=taxfiller',
    '--cpus=6',
    '--set',
    '.mounts = [{"location":"/Users/a b/tax","writable":true}]',
  ]);
  assert.deepEqual(start, ['limactl', 'start', '--tty=false', 'taxfiller']);
  assert.deepEqual(commandsFor('lima', 'taxfiller', 'create', { exists: true }), [start]);
});

test('OrbStack gets the same sizes', () => {
  const steps = commandsFor('orb', 'taxfiller', 'create').map((c) => c.join(' '));
  assert.deepEqual(steps, [
    'orb config set cpu 8',
    'orb config set memory_mib 20480',
    'orb create ubuntu:noble taxfiller',
  ]);
});

test('no action deletes a machine', () => {
  for (const kind of ['lima', 'orb'])
    for (const action of ['create', 'restart', 'start', 'stop', 'status'])
      assert.doesNotMatch(JSON.stringify(commandsFor(kind, 'x', action)), /delete|--force|"rm"/);
});

test('sizes are whole numbers', () => {
  assert.deepEqual(sizesOf(['--memory', '16', '--disk', '100']), { memory: 16, disk: 100 });
  assert.throws(() => sizesOf(['--cpus', 'x']), /whole number/);
  assert.throws(() => sizesOf(['--cpus']), /whole number/);
});

/** linux-host.mjs reads the platform when it loads, so each case runs in its own process. */
function hostOn(platform, expression, env = {}) {
  const code = `Object.defineProperty(process, 'platform', { value: '${platform}' });
    const h = await import('./scripts/lib/linux-host.mjs'); console.log(JSON.stringify(${expression}));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
    env: { ...process.env, TAXFILLER_LINUX: undefined, TAXFILLER_WSL_DISTRO: undefined, ...env },
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('containers and scripts go to the same machine: Lima on a Mac, WSL on Windows, this one on Linux', () => {
  assert.deepEqual(hostOn('darwin', "h.dockerArgv(['ps'])"), [
    'limactl',
    ['shell', 'taxfiller', 'docker', 'ps'],
  ]);
  assert.deepEqual(hostOn('win32', "h.dockerArgv(['ps'])"), [
    'wsl',
    ['-d', 'Ubuntu-24.04', '--', 'docker', 'ps'],
  ]);
  assert.deepEqual(hostOn('linux', "h.dockerArgv(['ps'])"), ['docker', ['ps']]);
  const orb = { TAXFILLER_LINUX: 'orb:taxfiller' };
  assert.deepEqual(hostOn('darwin', "h.dockerArgv(['ps'])", orb), ['docker', ['ps']]);
  assert.deepEqual(hostOn('darwin', "h.linuxArgv(['id'])", orb), [
    'orb',
    ['-m', 'taxfiller', 'id'],
  ]);
});

test('the budget assumes the size the machine gets', () => {
  const expected = process.platform === 'darwin' ? Number.parseInt(template.memory, 10) : 15;
  assert.equal(DEFAULT_VM_GB, expected);
});
