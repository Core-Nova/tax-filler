// Tests of the rule pack release scripts (PV17): node --test scripts/rulepacks.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  PACKS_REL,
  checksumOfFiles,
  compareVersions,
  goldenChangelogProblems,
  manifestPath,
  manifestText,
  parseManifest,
  readManifest,
  release,
  verify,
  yearDir,
} from './lib/rulepacks.mjs';

/** A repository root with one pack folder for 2031 (synthetic content, no tax data). */
function fixture(version = '2031.0.1') {
  const root = mkdtempSync(join(tmpdir(), 'rulepacks-'));
  const dir = yearDir(root, 2031);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'questions.yaml'),
    `taxYear: 2031\nversion: '${version}'\ncurrency: EUR\n`,
  );
  writeFileSync(join(dir, 'parameters.yaml'), 'rate: 0.1\n');
  return { root, dir, done: () => rmSync(root, { recursive: true, force: true }) };
}

test('the checksum does not depend on the order of files and changes with name or content', () => {
  const a = [
    ['a.yaml', Buffer.from('1')],
    ['b.yaml', Buffer.from('2')],
  ];
  assert.match(checksumOfFiles(a), /^[0-9a-f]{64}$/);
  assert.equal(checksumOfFiles([...a].reverse()), checksumOfFiles(a));
  assert.notEqual(
    checksumOfFiles([
      ['a.yaml', Buffer.from('1')],
      ['b.yaml', Buffer.from('3')],
    ]),
    checksumOfFiles(a),
  );
  assert.notEqual(
    checksumOfFiles([
      ['a.yaml', Buffer.from('1')],
      ['c.yaml', Buffer.from('2')],
    ]),
    checksumOfFiles(a),
  );
});

test('the checksum is SHA-256 over name, 0, bytes, 0 in name order (as tax-engine PackChecksum.of)', () => {
  const expected = createHash('sha256')
    .update('form.yaml\0y\0questions.yaml\0x\0', 'utf8')
    .digest('hex');
  const files = [
    ['questions.yaml', Buffer.from('x')],
    ['form.yaml', Buffer.from('y')],
  ];
  assert.equal(checksumOfFiles(files), expected);
});

test('versions order by number, not by text', () => {
  assert.ok(compareVersions('2026.0.10', '2026.0.4') > 0);
  assert.equal(compareVersions('2026.0.4', '2026.0.4'), 0);
  assert.ok(compareVersions('2026.0', '2026.0.1') < 0);
});

test('release copies the pack to history/<version>/ and records its checksum; a second release changes nothing', () => {
  const { root, dir, done } = fixture();
  try {
    const first = release(root, 2031);
    assert.equal(first.created, true);
    assert.deepEqual(readdirSync(join(dir, 'history', '2031.0.1')).sort(), [
      'parameters.yaml',
      'questions.yaml',
    ]);
    assert.equal(readManifest(root, 2031).versions['2031.0.1'], first.checksum);
    const text = readFileSync(manifestPath(root, 2031), 'utf8');
    assert.equal(text, manifestText(parseManifest(text)));
    const again = release(root, 2031);
    assert.equal(again.created, false);
    assert.equal(readFileSync(manifestPath(root, 2031), 'utf8'), text);
    assert.deepEqual(verify(root), []);
  } finally {
    done();
  }
});

test('release does not snapshot history or the changelog', () => {
  const { root, dir, done } = fixture();
  try {
    writeFileSync(join(dir, 'CHANGELOG.md'), '# changes\n');
    release(root, 2031);
    assert.ok(!readdirSync(join(dir, 'history', '2031.0.1')).includes('CHANGELOG.md'));
    const before = release(root, 2031).checksum;
    writeFileSync(join(dir, 'CHANGELOG.md'), '# changes\n\nmore\n');
    assert.equal(release(root, 2031).checksum, before);
  } finally {
    done();
  }
});

test('a changed pack under a released version id cannot be released again and fails the check', () => {
  const { root, dir, done } = fixture();
  try {
    release(root, 2031);
    writeFileSync(join(dir, 'parameters.yaml'), 'rate: 0.2\n');
    assert.throws(() => release(root, 2031), /already released with different content/);
    assert.match(verify(root).join('\n'), /current pack 2031\.0\.1 differs from the released/);
  } finally {
    done();
  }
});

test('a new version id after a change is not a problem and can be released next to the old one', () => {
  const { root, dir, done } = fixture();
  try {
    release(root, 2031);
    writeFileSync(join(dir, 'parameters.yaml'), 'rate: 0.2\n');
    writeFileSync(
      join(dir, 'questions.yaml'),
      "taxYear: 2031\nversion: '2031.0.2'\ncurrency: EUR\n",
    );
    assert.deepEqual(verify(root), []);
    release(root, 2031);
    assert.deepEqual(Object.keys(readManifest(root, 2031).versions), ['2031.0.1', '2031.0.2']);
    assert.deepEqual(verify(root), []);
  } finally {
    done();
  }
});

test('changing a released snapshot, or its manifest entry, is found', () => {
  const { root, dir, done } = fixture();
  try {
    release(root, 2031);
    writeFileSync(join(dir, 'history', '2031.0.1', 'parameters.yaml'), 'rate: 0.3\n');
    assert.match(
      verify(root).join('\n'),
      /released version 2031\.0\.1 was changed after its release/,
    );
  } finally {
    done();
  }
});

test('a snapshot missing from the manifest, and a manifest entry without a snapshot, are found', () => {
  const { root, dir, done } = fixture();
  try {
    release(root, 2031);
    rmSync(join(dir, 'history', '2031.0.1'), { recursive: true });
    assert.match(
      verify(root).join('\n'),
      /manifest lists 2031\.0\.1 but history\/2031\.0\.1 is missing/,
    );
    mkdirSync(join(dir, 'history', '2031.0.9'));
    assert.match(verify(root).join('\n'), /history\/2031\.0\.9 is not in history\/manifest\.json/);
  } finally {
    done();
  }
});

test('a checksum that differs from the base commit is found even when manifest and snapshot agree with each other', () => {
  const { root, dir, done } = fixture();
  try {
    release(root, 2031);
    const base = { versions: { '2031.0.1': 'a'.repeat(64) } };
    assert.match(
      verify(root, () => base).join('\n'),
      /released checksum of 2031\.0\.1 differs from the base commit/,
    );
    const same = readManifest(root, 2031);
    assert.deepEqual(
      verify(root, () => same),
      [],
    );
    assert.ok(dir);
  } finally {
    done();
  }
});

test('an invalid manifest is reported, not thrown', () => {
  const { root, dir, done } = fixture();
  try {
    mkdirSync(join(dir, 'history'));
    writeFileSync(manifestPath(root, 2031), '{"versions":{"2031.0.1":"nope"}}');
    assert.match(verify(root).join('\n'), /history\/manifest\.json is not valid/);
  } finally {
    done();
  }
});

const golden = (name) => `services/tax-engine/src/test/resources/golden/2026/${name}.yaml`;

test('golden cases: a changed or deleted case needs the year changelog in the same change, a new one does not', () => {
  const changelog = `${PACKS_REL}/2026/CHANGELOG.md`;
  assert.deepEqual(goldenChangelogProblems([{ status: 'A', path: golden('99-new') }]), []);
  assert.equal(goldenChangelogProblems([{ status: 'M', path: golden('01-a') }]).length, 1);
  assert.equal(goldenChangelogProblems([{ status: 'D', path: golden('01-a') }]).length, 1);
  assert.deepEqual(
    goldenChangelogProblems([
      { status: 'M', path: golden('01-a') },
      { status: 'M', path: changelog },
    ]),
    [],
  );
  // a changelog of another year does not cover this year
  assert.equal(
    goldenChangelogProblems([
      { status: 'M', path: golden('01-a') },
      { status: 'M', path: `${PACKS_REL}/2027/CHANGELOG.md` },
    ]).length,
    1,
  );
  assert.deepEqual(
    goldenChangelogProblems([{ status: 'M', path: 'services/tax-engine/README.md' }]),
    [],
  );
});
