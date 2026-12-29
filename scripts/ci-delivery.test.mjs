// S06, S15, S17 to S19: the workflows that may write (GHCR, commits, pull requests) and the image plan behind them.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import {
  changedSince,
  copiedPaths,
  imagesFor,
  planImages,
  promoteRelease,
  recordBuilds,
  stageRelease,
} from './ci-images.mjs';
import { deployState, verdict } from './ci-wait-deployed.mjs';
import { versionsToDelete } from './ghcr-cleanup.mjs';
import { GHCR, releaseProblems, releaseText } from './lib/releases.mjs';
import { imageTargets } from './scan-targets.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORKFLOWS = join(root, '.github', 'workflows');
const ALL = imageTargets(root).map((image) => image.name);
const OLD = 'sha-000000000001';
const NEW = 'sha-000000000002';
const digest = (n) => `sha256:${String(n).padStart(64, '0')}`;
const devRelease = (tag = OLD) => ({
  registry: GHCR,
  images: Object.fromEntries(ALL.map((name, i) => [name, { tag, digest: digest(i) }])),
});
const names = (images) => images.map((image) => image.name).sort();

test('without a record every image is built; with an up-to-date record none is', () => {
  assert.deepEqual(names(planImages(root, null)), [...ALL].sort());
  assert.deepEqual(
    planImages(root, devRelease(), () => []),
    [],
  );
});

test('a change builds the images it reaches, and documents or deploy files build none', () => {
  assert.deepEqual(imagesFor(root, ['apps/bff/src/main.ts']), ['bff']);
  assert.ok(imagesFor(root, ['libs/messaging/src/main/kotlin/A.kt']).includes('filing-service'));
  assert.ok(!imagesFor(root, ['libs/messaging/src/main/kotlin/A.kt']).includes('bff'));
  const none = ['docs/README.md', 'deploy/k8s/releases/dev.json', '.github/workflows/ci.yml'];
  assert.deepEqual(imagesFor(root, none), []);
});

test('a file a Dockerfile copies from outside the projects rebuilds that image', () => {
  assert.deepEqual(imagesFor(root, ['infra/docker/client-security-headers.conf']), ['client']);
  const text =
    'FROM a\nCOPY --chown=1 infra/x.conf ./b/ /etc/\nCOPY --from=build /app /app\nCOPY libs ./libs\n';
  assert.deepEqual(copiedPaths(text), ['infra/x.conf', 'b/']);
});

test('an image whose recorded commit is not an ancestor is built again', () => {
  assert.deepEqual(names(planImages(root, devRelease(), () => null)), [...ALL].sort());
  assert.equal(changedSince(root, 'sha-ffffffffffff'), null);
});

test('each image is compared with its own recorded build', () => {
  const release = devRelease(NEW);
  release.images.bff.tag = OLD; // its last build failed
  const changes = { [OLD]: ['apps/bff/src/main.ts', 'apps/admin/src/a.ts'], [NEW]: [] };
  assert.deepEqual(names(planImages(root, release, (tag) => changes[tag])), ['bff']);
});

test('recording keeps the other images and refuses what is not an image or a digest', () => {
  const next = recordBuilds(root, devRelease(), NEW, { bff: digest(99) });
  assert.deepEqual(next.images.bff, { tag: NEW, digest: digest(99) });
  assert.equal(next.images.client.tag, OLD);
  assert.deepEqual(releaseProblems(JSON.parse(releaseText(next)), ALL), []);
  assert.throws(() => recordBuilds(root, null, NEW, { nope: digest(1) }), /unknown image/);
  assert.throws(() => recordBuilds(root, null, NEW, { bff: 'latest' }), /not a digest/);
  assert.throws(() => recordBuilds(root, null, 'dev', {}), /tag must look like/);
});

test('staging gets exactly what dev records, and only when the tagged commit is built', () => {
  const dev = devRelease();
  assert.deepEqual(stageRelease(root, dev, '1.4.0', []).images, dev.images);
  assert.throws(() => stageRelease(root, dev, '1.4.0', [{ name: 'bff' }]), /not built for it: bff/);
  assert.throws(() => stageRelease(root, null, '1.4.0', []), /no image has been pushed/);
  assert.throws(() => stageRelease(root, dev, 'v1', []), /version must look like/);
});

test('prod gets the staging release unchanged, once', () => {
  const staging = { ...devRelease(), version: '1.4.0' };
  assert.deepEqual(promoteRelease(staging, null), staging);
  assert.throws(() => promoteRelease(staging, staging), /already has 1\.4\.0/);
  assert.throws(() => promoteRelease(devRelease(), null), /no released version/);
});

// ---- S19

const hex = (n) => digest(n).slice('sha256:'.length);
const NOW = Date.parse('2027-03-01T00:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86_400_000).toISOString();
const version = (n, tags, age) => ({ id: n, digest: digest(n), tags, created: daysAgo(age) });
const noChildren = async () => ({});
const broken = () => Promise.reject(new Error('HTTP 500'));
const doomedIds = async (versions, manifest = noChildren, options = {}) =>
  (await versionsToDelete(versions, manifest, { keep: 2, now: NOW, ...options })).map((v) => v.id);

test('clean-up keeps the newest builds, releases, pinned digests, unknown tags and young versions', async () => {
  const versions = [
    version(1, ['sha-aaaaaaaaaaa1'], 60),
    version(2, ['sha-aaaaaaaaaaa2'], 50),
    version(3, ['sha-aaaaaaaaaaa3', '1.4.0'], 90),
    version(4, ['sha-aaaaaaaaaaa4'], 95),
    version(5, ['buildcache'], 90),
    version(6, ['sha-aaaaaaaaaaa6'], 80),
    version(7, [], 3),
  ];
  assert.deepEqual(await doomedIds(versions, noChildren, { pinned: new Set([digest(4)]) }), [6]);
});

test('clean-up keeps the manifests and signatures of a kept image and removes those of a deleted one', async () => {
  const versions = [
    version(1, ['sha-aaaaaaaaaaa1'], 20),
    version(2, ['sha-aaaaaaaaaaa2'], 21),
    version(3, ['sha-aaaaaaaaaaa3'], 40),
    version(11, [], 20), // platform manifest of 1
    version(13, [], 40), // platform manifest of 3
    version(21, [`sha256-${hex(1)}.sig`], 20),
    version(23, [`sha256-${hex(3)}.sig`], 40),
    version(31, [], 20), // signature stored as a referrer of 1
    version(33, [], 40), // the same, of 3
  ];
  const manifests = {
    [digest(1)]: { manifests: [{ digest: digest(11) }] },
    [digest(31)]: { subject: { digest: digest(1) } },
    [digest(33)]: { subject: { digest: digest(3) } },
  };
  assert.deepEqual(await doomedIds(versions, async (d) => manifests[d] ?? {}), [3, 13, 23, 33]);
});

test('clean-up deletes nothing of an image whose manifests cannot be read', async () => {
  await assert.rejects(doomedIds([version(1, ['sha-aaaaaaaaaaa1'], 60)], broken), /HTTP 500/);
});

const context = 'argocd/taxfiller-dev-apps';
const at = (state, minute, name = context) => ({
  context: name,
  state,
  updated_at: `2027-01-01T10:0${minute}:00Z`,
});

test('S16: the newest status of the environment decides; only dev may stay undeployed', () => {
  assert.equal(deployState([at('failure', 1), at('success', 2)], context), 'success');
  assert.equal(deployState([at('success', 2, 'argocd/taxfiller-prod-apps')], context), 'pending');
  assert.deepEqual(verdict('dev', 'pending'), { deployed: false });
  assert.throws(() => verdict('staging', 'pending'), /not deployed staging in time/);
  assert.throws(() => verdict('dev', 'failure'), /reports failure/);
});

// ---- the workflows

const workflows = readdirSync(WORKFLOWS)
  .filter((file) => file.endsWith('.yml'))
  .map((file) => {
    const text = readFileSync(join(WORKFLOWS, file), 'utf8');
    return { file, text, doc: parse(text) };
  });
const permissionSets = (doc) => [
  doc.permissions,
  ...Object.values(doc.jobs).map((j) => j.permissions),
];
const writes = (doc) =>
  permissionSets(doc).some((p) => p === 'write-all' || Object.values(p ?? {}).includes('write'));

test('only the delivery workflows may write, and ci stays read-only', () => {
  assert.deepEqual(
    workflows.filter((w) => writes(w.doc)).map((w) => w.file),
    ['images.yml', 'promote.yml', 'registry-cleanup.yml', 'release.yml'],
  );
  for (const { file, doc } of workflows)
    assert.deepEqual(doc.permissions, { contents: 'read' }, `${file}: default permissions`);
});

test('a workflow that writes never starts from a pull request and pins its actions by commit', () => {
  for (const { file, text, doc } of workflows.filter((w) => writes(w.doc))) {
    for (const event of ['pull_request', 'pull_request_target', 'issue_comment'])
      assert.ok(!(event in doc.on), `${file} starts on ${event}`);
    for (const [, action] of text.matchAll(/uses:\s*(\S+)/g))
      assert.match(action, /@[0-9a-f]{40}$/, `${file}: ${action}`);
  }
});

test('no run script holds an expression: inputs and names reach the shell as variables', () => {
  for (const { file, doc } of workflows.filter((w) => writes(w.doc))) {
    for (const [name, job] of Object.entries(doc.jobs))
      for (const step of job.steps ?? [])
        assert.doesNotMatch(step.run ?? '', /\$\{\{/, `${file}: job ${name}`);
  }
});

test('images are pushed only after a green ci run of a push to main, or by hand from main', () => {
  const { on, jobs } = workflows.find((w) => w.file === 'images.yml').doc;
  assert.deepEqual(on.workflow_run, {
    workflows: ['ci'],
    types: ['completed'],
    branches: ['main'],
  });
  assert.match(
    jobs.plan.if,
    /conclusion == 'success' && github\.event\.workflow_run\.event == 'push'/,
  );
  assert.match(jobs.plan.if, /github\.ref == 'refs\/heads\/main'/);
});

test('S16: only the environment tests use the VM runner, and never for prod', () => {
  const onVm = workflows.filter((w) =>
    Object.values(w.doc.jobs).some((job) => job['runs-on'] === 'taxfiller-vm'),
  );
  assert.deepEqual(
    onVm.map((w) => w.file),
    ['environment-tests.yml'],
  );
  assert.deepEqual(onVm[0].doc.on.workflow_dispatch.inputs.environment.options, ['dev', 'staging']);
  assert.match(onVm[0].doc.jobs.test.if, /vars\.VM_RUNNER == 'true'/);
});
