import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  SCAN_COUNTRIES,
  SCAN_WORKERS,
  checkScanWorkers,
  imagesBlock,
  loadReleaseDigests,
  namespacesByMode,
  policyCopies,
} from './k8s-gen-overlays.mjs';

const DIGEST = `sha256:${'a'.repeat(64)}`;

function releaseFile(content) {
  const dir = mkdtempSync(join(tmpdir(), 'release-'));
  const file = join(dir, 'prod.json');
  writeFileSync(file, content);
  return { file, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('no release file means no digests and no images block', () => {
  assert.equal(loadReleaseDigests(join(tmpdir(), 'no-such-release', 'prod.json')), null);
  assert.equal(imagesBlock(null), '');
});

test('a release file pins each service by digest, never by tag', () => {
  const { file, cleanup } = releaseFile(JSON.stringify({ bff: DIGEST, 'tax-engine': DIGEST }));
  try {
    const block = imagesBlock(loadReleaseDigests(file));
    assert.equal(
      block,
      `images:\n  - name: localhost:5000/taxfiller/bff\n    digest: ${DIGEST}\n` +
        `  - name: localhost:5000/taxfiller/tax-engine\n    digest: ${DIGEST}\n`,
    );
    assert.doesNotMatch(block, /:dev|tag/);
  } finally {
    cleanup();
  }
});

test('an unknown service or a tag instead of a digest is refused', () => {
  const unknown = releaseFile(JSON.stringify({ nope: DIGEST }));
  const tag = releaseFile(JSON.stringify({ bff: '1.4.0' }));
  try {
    assert.throws(() => loadReleaseDigests(unknown.file), /unknown service "nope"/);
    assert.throws(() => loadReleaseDigests(tag.file), /needs a digest/);
  } finally {
    unknown.cleanup();
    tag.cleanup();
  }
});

test('every scanner country has its worker manifest, image stage and build entry (CY14)', () => {
  assert.deepEqual(checkScanWorkers(), []);
  assert.deepEqual(SCAN_COUNTRIES, ['BG']);
  assert.deepEqual(SCAN_WORKERS, ['document-worker-bg']);
});

test('a country without its pieces is reported', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scan-'));
  try {
    const problems = checkScanWorkers(dir);
    assert.ok(problems.some((p) => /worker-bg\.yaml is missing/.test(p)));
    assert.ok(problems.some((p) => /no stage worker-bg/.test(p)));
    assert.ok(
      problems.some((p) => /docker-build-all\.sh does not know document-worker-bg/.test(p)),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const POLICY = [
  'apiVersion: policies.kyverno.io/v1',
  'kind: ValidatingPolicy',
  'metadata:',
  '  name: tf-example',
  'spec:',
  '  # @@ACTIONS@@',
  '  matchConstraints:',
  '    # @@NAMESPACES@@',
  '    resourceRules: []',
  '',
].join('\n');

test('policy mode follows the environment table: prod and staging deny, dev reports (Y11)', () => {
  assert.deepEqual(namespacesByMode('Enforce'), [
    'taxfiller-staging',
    'taxfiller-staging-data',
    'taxfiller-prod',
    'taxfiller-prod-data',
  ]);
  assert.deepEqual(namespacesByMode('Audit'), ['taxfiller-dev', 'taxfiller-dev-data']);
});

test('a policy source becomes an Audit copy and a Deny copy for the enforced namespaces (Y11)', () => {
  const [audit, enforce, ...more] = policyCopies(POLICY);
  assert.equal(more.length, 0);
  assert.match(audit, /name: tf-example\n/);
  assert.match(audit, /validationActions: \[Audit\]/);
  assert.match(
    audit,
    /values: \[taxfiller-dev, taxfiller-dev-data, taxfiller, taxfiller-data, gitea, headlamp, monitoring, cnpg-system, uptime-kuma, renovate, argo-rollouts\]/,
  );
  assert.match(enforce, /name: tf-example-enforce\n/);
  assert.match(enforce, /validationActions: \[Deny\]/);
  assert.match(
    enforce,
    /values: \[taxfiller-staging, taxfiller-staging-data, taxfiller-prod, taxfiller-prod-data\]/,
  );
  assert.doesNotMatch(audit + enforce, /@@/);
});

test('an audit-only policy stays Audit in every namespace, enforced ones included (Y11)', () => {
  const copies = policyCopies('# @@AUDIT_ONLY@@\n' + POLICY);
  assert.equal(copies.length, 1);
  assert.match(copies[0], /validationActions: \[Audit\]/);
  assert.match(copies[0], /taxfiller-prod-data/);
  assert.doesNotMatch(copies[0], /Deny|-enforce|@@/);
});

test('U14: only staging carries the mail sandbox CronJob, and it is suspended', async () => {
  const { ENVS, files, mailCheckYaml } = await import('./k8s-gen-overlays.mjs');
  assert.ok(files('staging', ENVS.staging)['apps/mail-sandbox-check.yaml']);
  for (const n of ['dev', 'prod']) {
    assert.equal(files(n, ENVS[n])['apps/mail-sandbox-check.yaml'], undefined);
  }
  const y = mailCheckYaml('taxfiller-staging');
  assert.match(y, /suspend: true/);
  assert.match(y, /concurrencyPolicy: Forbid/);
  assert.doesNotMatch(y, /value: /); // no literal values: every setting comes from the optional Secret
});
