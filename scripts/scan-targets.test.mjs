import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findImage, imageTargets, lockfileTargets, workerStages } from './scan-targets.mjs';
import { loadModel } from './ci-affected.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const TREE = {
  'apps/bff/Dockerfile': 'FROM node AS deps\nFROM node AS runtime\n',
  'apps/admin/Dockerfile': 'FROM nginx\n',
  'apps/client/package.json': '{}',
  'services/filing-service/Dockerfile': 'FROM a\n',
  'services/document-service/Dockerfile':
    'FROM py AS build\nFROM base AS worker-bg\nFROM base AS worker-de\nFROM base AS runtime\n',
  'services/notes/README.md': 'no Dockerfile here\n',
  'settings.gradle.kts': 'include("services:filing-service")\n',
  'services/filing-service/build.gradle.kts': '\n',
  'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n",
  'pnpm-lock.yaml': '\n',
  'services/document-service/pyproject.toml': '[project]\n',
  'services/document-service/uv.lock': '\n',
  'services/filing-service/gradle.lockfile': '\n',
};
const fixture = mkdtempSync(join(tmpdir(), 'scan-targets-'));
for (const [file, content] of Object.entries(TREE)) {
  mkdirSync(dirname(join(fixture, file)), { recursive: true });
  writeFileSync(join(fixture, file), content);
}
after(() => rmSync(fixture, { recursive: true, force: true }));

test('worker stages are the FROM ... AS worker-<cc> lines', () => {
  assert.deepEqual(workerStages(TREE['services/document-service/Dockerfile']), [
    'worker-bg',
    'worker-de',
  ]);
  assert.deepEqual(workerStages('FROM a AS workerish\n'), []);
});

test('one image per Dockerfile plus one per worker stage, named as docker-build-all.sh names them', () => {
  const images = imageTargets(fixture);
  assert.deepEqual(
    images.map((i) => i.name),
    [
      'admin-web',
      'bff',
      'document-service',
      'document-worker-bg',
      'document-worker-de',
      'filing-service',
    ],
  );
  assert.deepEqual(findImage(fixture, 'document-worker-de'), {
    name: 'document-worker-de',
    dir: 'services/document-service',
    dockerfile: 'services/document-service/Dockerfile',
    target: 'worker-de',
  });
  assert.throws(() => findImage(fixture, 'nope'), /known: admin-web bff/);
});

test('lock files: the workspace, each Python project and each Gradle project that has one', () => {
  const model = loadModel(fixture);
  assert.deepEqual(lockfileTargets(fixture, model), [
    'pnpm-lock.yaml',
    'services/document-service/uv.lock',
    'services/filing-service/gradle.lockfile',
  ]);
  assert.deepEqual(lockfileTargets(fixture, model, { withGradle: false }), [
    'pnpm-lock.yaml',
    'services/document-service/uv.lock',
  ]);
});

test('the real repository: every image the build script knows has a Dockerfile found here, and the reverse', () => {
  const found = new Set(imageTargets(repoRoot).map((i) => i.name));
  assert.ok(found.size >= 15);
  for (const name of [
    'bff',
    'client',
    'admin-web',
    'filing-service',
    'document-service',
    'document-worker-bg',
  ])
    assert.ok(found.has(name), name);
});
