import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { imagesBlock, loadReleaseDigests } from './k8s-gen-overlays.mjs';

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
