// Every service of the repository can be run in each of the four ways, on an Intel or AMD and on an ARM machine:
//   its own Dockerfile, the image build (docker-build-all.sh), the container stack (docker-compose.apps.yml),
//   the cluster (deploy/k8s/base, vm-k8s-apps.sh), as a process (dev-stack.mjs), and a row in the README.
// The list of services is the folders themselves: a new one fails here until all of its setup is there.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { manifests, stackDocument } from './compose-gen.mjs';
import { EDGE_PORTS, PORTS } from './lib/compose-apps.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

/** Workload -> its folder in the repository. Kong is configuration only (services/api-gateway), checked on its own. */
const FOLDERS = {
  bff: 'apps/bff',
  client: 'apps/client',
  'admin-web': 'apps/admin',
  ...Object.fromEntries(
    readdirSync(path.join(root, 'services'), { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name !== 'api-gateway')
      .map((e) => [e.name, `services/${e.name}`]),
  ),
};
const names = Object.keys(FOLDERS);
const listIn = (file, variable) =>
  new RegExp(`^${variable}="([^"]+)"`, 'm').exec(read(file))[1].split(' ');
const deployments = manifests().filter((d) => d.kind === 'Deployment');
const stack = stackDocument().services;

test('there are services to check', () => assert.ok(names.length >= 18, names.join(' ')));

test('each has a Dockerfile that does not run as root', () => {
  for (const name of names) {
    const file = `${FOLDERS[name]}/Dockerfile`;
    assert.ok(existsSync(path.join(root, file)), file);
    assert.match(read(file), /^USER \d+/m, `${file}: USER with a number`);
  }
});

test('each is in the image build, with every scanner worker', () => {
  const built = listIn('scripts/docker-build-all.sh', 'ALL');
  const workers = [
    ...read('services/document-service/Dockerfile').matchAll(/ AS worker-([a-z]{2})$/gm),
  ];
  const expected = [...names, ...workers.map((m) => `document-worker-${m[1]}`)];
  assert.deepEqual([...built].sort(), expected.sort());
});

test('each is in the container stack, built from its own Dockerfile, with a health check', () => {
  for (const name of names) {
    assert.equal(stack[name]?.build.dockerfile, `${FOLDERS[name]}/Dockerfile`, name);
    assert.ok(stack[name].healthcheck, name);
  }
});

test('each is deployed: a manifest, both lists of the base, the local install script', () => {
  const base = parse(read('deploy/k8s/base/kustomization.yaml')).resources;
  const apps = parse(read('deploy/k8s/base/apps/kustomization.yaml')).resources;
  const installed = listIn('scripts/vm-k8s-apps.sh', 'APPS');
  for (const name of [...names, 'kong']) {
    assert.ok(
      deployments.some((d) => d.metadata.name === name),
      `${name}: Deployment`,
    );
    assert.ok(base.includes(`apps/${name}`), `${name}: deploy/k8s/base/kustomization.yaml`);
    assert.ok(apps.includes(name), `${name}: deploy/k8s/base/apps/kustomization.yaml`);
    assert.ok(installed.includes(name), `${name}: scripts/vm-k8s-apps.sh`);
  }
});

test('each listens on the same port everywhere: process, container, cluster, README', () => {
  const devStack = read('scripts/dev-stack.mjs');
  const readme = read('README.md');
  for (const [name, port] of Object.entries(PORTS)) {
    const own = deployments
      .find((d) => d.metadata.name === name)
      .spec.template.spec.containers[0].ports.find((p) => p.name === 'http');
    assert.equal(own.containerPort, port, `${name}: manifest`);
    const line = name.endsWith('-service') || name === 'tax-engine' ? `['${name}', ${port}]` : null;
    const process = line && devStack.includes(line);
    assert.ok(process || new RegExp(`port: ${port}\\b`).test(devStack), `${name}: dev-stack.mjs`);
  }
  for (const [name, port] of Object.entries({ ...PORTS, ...EDGE_PORTS }))
    assert.match(
      readme,
      new RegExp(`\\(${FOLDERS[name]}/README\\.md\\)[^\\n]*\\| ${port} `),
      `${name}: README, "The parts and their ports"`,
    );
  assert.deepEqual(Object.keys({ ...PORTS, ...EDGE_PORTS }).sort(), names.sort());
});

test('the gateway runs next to the containers and next to processes', () => {
  assert.deepEqual(parse(read('docker-compose.yml')).services.kong.profiles, ['gateway']);
  assert.match(read('docker-compose.apps.yml'), /^ {2}kong:\n {4}extra_hosts: !reset \[\]/m);
});

// Images with a linux/arm64 build, looked up in the registries on 2026-12-28 (docker buildx imagetools inspect).
// A new image goes here after the same look-up: without an arm64 build it does not start on a Mac with Apple silicon.
const ARM_IMAGES = new Set([
  'axllent/mailpit',
  'chrislusf/seaweedfs',
  'clamav/clamav-debian',
  'eclipse-temurin',
  'ghcr.io/navikt/mock-oauth2-server',
  'jaegertracing/jaeger',
  'kong',
  'nats',
  'nginxinc/nginx-unprivileged',
  'node',
  'otel/opentelemetry-collector',
  'postgres',
  'python',
  'redis',
  'ubuntu',
]);
const imageName = (image) => image.replace(/@sha256:.*$/, '').replace(/:[^:/]+$/, '');

function basesOf(file) {
  const lines = [...read(file).matchAll(/^FROM (?:--platform=\S+ )?(\S+)(?: AS (\S+))?$/gm)];
  const stages = new Set(lines.map((m) => m[2]));
  return lines.map((m) => m[1]).filter((image) => !stages.has(image));
}

test('every image has an ARM build, for Macs with Apple silicon', () => {
  const used = Object.values(FOLDERS).flatMap((folder) => basesOf(`${folder}/Dockerfile`));
  used.push(...basesOf('deploy/ci-runner/Dockerfile'));
  used.push(...Object.values(parse(read('docker-compose.yml')).services).map((s) => s.image));
  for (const file of readdirSync(path.join(root, 'deploy/k8s/base/data')).filter((f) =>
    f.endsWith('.yaml'),
  ))
    used.push(
      ...[...read(`deploy/k8s/base/data/${file}`).matchAll(/^\s+(?:- )?image: (\S+)/gm)].map(
        (m) => m[1],
      ),
    );
  for (const image of used) assert.ok(ARM_IMAGES.has(imageName(image)), image);
});

test('no Dockerfile or VM script downloads for one processor only', () => {
  const scripts = readdirSync(path.join(root, 'scripts')).filter((f) => f.endsWith('.sh'));
  const files = [
    ...scripts.map((f) => `scripts/${f}`),
    ...Object.values(FOLDERS).map((f) => `${f}/Dockerfile`),
    'deploy/ci-runner/Dockerfile',
  ];
  for (const file of files) {
    const code = read(file)
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith('#'));
    for (const line of code)
      if (/amd64|x86_64|linux[-_]x64|linux\/amd64/.test(line))
        assert.match(line, /by_arch|dpkg --print-architecture/, `${file}: ${line.trim()}`);
  }
});

test('no VM script needs a WSL path', () => {
  for (const file of readdirSync(path.join(root, 'scripts')).filter((f) => f.endsWith('.sh')))
    for (const line of read(`scripts/${file}`).split(/\r?\n/))
      if (!line.trimStart().startsWith('#'))
        assert.doesNotMatch(line, /\/mnt\/c|\bwsl(\.exe)? -/, `${file}: ${line}`);
});
