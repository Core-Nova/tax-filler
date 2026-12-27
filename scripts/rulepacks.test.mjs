// Tests of the rule pack release scripts (PV17, CY02 keys by country and year): node --test scripts/rulepacks.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import {
  PACKS_REL,
  TEST_PACKS_REL,
  checksumOfDir,
  checksumOfFiles,
  compareVersions,
  fictionalPackProblems,
  goldenChangelogProblems,
  isFictionalCountry,
  legacyManifestRel,
  manifestPath,
  manifestRel,
  manifestText,
  packDir,
  packKey,
  packFileNames,
  packKeys,
  parseKey,
  parseManifest,
  readManifest,
  release,
  verify,
} from './lib/rulepacks.mjs';

/** The synthetic pack of the fixtures: a fictional country XT (no tax data). */
const KEY = packKey('XT', 2031);

/** pack.yaml text of the fixture pack. */
const header = (version, extra = {}) =>
  Object.entries({
    country: 'XT',
    year: '2031',
    version: `'${version}'`,
    currency: 'EUR',
    languages: '[en]',
    deadline: "'2032-04-30'",
    adapter: "{ id: xt, range: '^1' }",
    extends: 'null',
    ...extra,
  })
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}: ${value}`)
    .join('\n') + '\n';

/** A repository root with one pack folder XT/2031 (synthetic content, no tax data). */
function fixture(version = '2031.0.1') {
  const root = mkdtempSync(join(tmpdir(), 'rulepacks-'));
  const dir = packDir(root, KEY);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'questions.yaml'),
    `taxYear: 2031\nversion: '${version}'\ncurrency: EUR\n`,
  );
  writeFileSync(join(dir, 'pack.yaml'), header(version));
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
    const first = release(root, KEY);
    assert.equal(first.created, true);
    assert.deepEqual(readdirSync(join(dir, 'history', '2031.0.1')).sort(), [
      'pack.yaml',
      'parameters.yaml',
      'questions.yaml',
    ]);
    assert.equal(readManifest(root, KEY).versions['2031.0.1'], first.checksum);
    const text = readFileSync(manifestPath(root, KEY), 'utf8');
    assert.equal(text, manifestText(parseManifest(text)));
    const again = release(root, KEY);
    assert.equal(again.created, false);
    assert.equal(readFileSync(manifestPath(root, KEY), 'utf8'), text);
    assert.deepEqual(verify(root), []);
  } finally {
    done();
  }
});

test('files in subfolders are pack files named by their path, snapshotted and checked (CY13 templates)', () => {
  const { root, dir, done } = fixture();
  try {
    mkdirSync(join(dir, 'templates', 'demo'), { recursive: true });
    writeFileSync(join(dir, 'templates', 'demo', 'one.yaml'), 'doc_type: demo\n');
    assert.deepEqual(packFileNames(dir), [
      'pack.yaml',
      'parameters.yaml',
      'questions.yaml',
      'templates/demo/one.yaml',
    ]);
    // the same bytes tax-engine hashes: the name is the path inside the pack with '/'
    const files = packFileNames(dir).map((name) => [name, readFileSync(join(dir, name))]);
    assert.equal(checksumOfDir(dir), checksumOfFiles(files));
    const { checksum } = release(root, KEY);
    const snapshot = join(dir, 'history', '2031.0.1');
    assert.equal(
      readFileSync(join(snapshot, 'templates', 'demo', 'one.yaml'), 'utf8'),
      'doc_type: demo\n',
    );
    assert.equal(checksumOfDir(snapshot), checksum);
    assert.ok(!packFileNames(dir).some((name) => name.startsWith('history/')));
    writeFileSync(join(dir, 'templates', 'demo', 'one.yaml'), 'doc_type: changed\n');
    assert.match(verify(root).join('\n'), /differs from the released 2031\.0\.1/);
  } finally {
    done();
  }
});

test('release does not snapshot history or the changelog', () => {
  const { root, dir, done } = fixture();
  try {
    writeFileSync(join(dir, 'CHANGELOG.md'), '# changes\n');
    release(root, KEY);
    assert.ok(!readdirSync(join(dir, 'history', '2031.0.1')).includes('CHANGELOG.md'));
    const before = release(root, KEY).checksum;
    writeFileSync(join(dir, 'CHANGELOG.md'), '# changes\n\nmore\n');
    assert.equal(release(root, KEY).checksum, before);
  } finally {
    done();
  }
});

test('a changed pack under a released version id cannot be released again and fails the check', () => {
  const { root, dir, done } = fixture();
  try {
    release(root, KEY);
    writeFileSync(join(dir, 'parameters.yaml'), 'rate: 0.2\n');
    assert.throws(() => release(root, KEY), /already released with different content/);
    assert.match(verify(root).join('\n'), /current pack 2031\.0\.1 differs from the released/);
  } finally {
    done();
  }
});

test('a pack with Windows line endings is not released, and a snapshot with them fails the check', () => {
  const { root, dir, done } = fixture();
  try {
    writeFileSync(join(dir, 'parameters.yaml'), 'rate: 0.1\r\n');
    assert.throws(() => release(root, KEY), /Windows line endings in parameters\.yaml/);
    assert.match(verify(root).join('\n'), /XT\/2031: parameters\.yaml has Windows line endings/);
    writeFileSync(join(dir, 'parameters.yaml'), 'rate: 0.1\n');
    release(root, KEY);
    writeFileSync(join(dir, 'history', '2031.0.1', 'parameters.yaml'), 'rate: 0.1\r\n');
    assert.match(verify(root).join('\n'), /history\/2031\.0\.1\/parameters\.yaml has Windows/);
  } finally {
    done();
  }
});

test('a new version id after a change is not a problem and can be released next to the old one', () => {
  const { root, dir, done } = fixture();
  try {
    release(root, KEY);
    writeFileSync(join(dir, 'parameters.yaml'), 'rate: 0.2\n');
    writeFileSync(
      join(dir, 'questions.yaml'),
      "taxYear: 2031\nversion: '2031.0.2'\ncurrency: EUR\n",
    );
    writeFileSync(join(dir, 'pack.yaml'), header('2031.0.2'));
    assert.deepEqual(verify(root), []);
    release(root, KEY);
    assert.deepEqual(Object.keys(readManifest(root, KEY).versions), ['2031.0.1', '2031.0.2']);
    assert.deepEqual(verify(root), []);
  } finally {
    done();
  }
});

test('changing a released snapshot, or its manifest entry, is found', () => {
  const { root, dir, done } = fixture();
  try {
    release(root, KEY);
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
    release(root, KEY);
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
    release(root, KEY);
    const base = { versions: { '2031.0.1': 'a'.repeat(64) } };
    assert.match(
      verify(root, () => base).join('\n'),
      /released checksum of 2031\.0\.1 differs from the base commit/,
    );
    const same = readManifest(root, KEY);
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
    writeFileSync(manifestPath(root, KEY), '{"versions":{"2031.0.1":"nope"}}');
    assert.match(verify(root).join('\n'), /history\/manifest\.json is not valid/);
  } finally {
    done();
  }
});

const golden = (name) => `services/tax-engine/src/test/resources/golden/BG/2026/${name}.yaml`;

test('golden cases: a changed or deleted case needs the pack changelog in the same change, a new one does not', () => {
  const changelog = `${PACKS_REL}/BG/2026/CHANGELOG.md`;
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
  // a changelog of another year, or of another country, does not cover this pack
  for (const other of ['BG/2027', 'XT/2026']) {
    assert.equal(
      goldenChangelogProblems([
        { status: 'M', path: golden('01-a') },
        { status: 'M', path: `${PACKS_REL}/${other}/CHANGELOG.md` },
      ]).length,
      1,
    );
  }
  assert.deepEqual(
    goldenChangelogProblems([{ status: 'M', path: 'services/tax-engine/README.md' }]),
    [],
  );
});

test('golden cases moved under their country with the same bytes need no entry; moved and changed they do (CY02)', () => {
  const legacy = 'services/tax-engine/src/test/resources/golden/2026/01-a.yaml';
  assert.deepEqual(goldenChangelogProblems([{ status: 'R', path: golden('01-a') }]), []);
  const problems = goldenChangelogProblems([
    { status: 'D', path: legacy },
    { status: 'A', path: golden('01-a') },
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^BG\/2026: /);
});

test('pack keys: folders rulepacks/<CC>/<YYYY>; a bare year means BG; the manifest before CY02 is found for BG only', () => {
  assert.deepEqual(parseKey('BG/2026'), { country: 'BG', year: 2026 });
  assert.deepEqual(parseKey('2026'), { country: 'BG', year: 2026 });
  assert.throws(() => parseKey('bg/2026'), /not a pack key/);
  assert.equal(manifestRel(packKey('BG', 2026)), `${PACKS_REL}/BG/2026/history/manifest.json`);
  assert.equal(legacyManifestRel(packKey('BG', 2026)), `${PACKS_REL}/2026/history/manifest.json`);
  assert.equal(legacyManifestRel(KEY), null);
  const { root, done } = fixture();
  try {
    mkdirSync(packDir(root, packKey('BG', 2026)), { recursive: true });
    assert.deepEqual(packKeys(root), [packKey('BG', 2026), KEY]);
  } finally {
    done();
  }
});

test('a year folder in the layout before CY02 is reported', () => {
  const { root, done } = fixture();
  try {
    mkdirSync(join(root, PACKS_REL, '2030'));
    assert.match(verify(root).join('\n'), /rulepacks\/2030 is in the layout before CY02/);
  } finally {
    done();
  }
});

test('the header must exist, have every field and agree with its folder and questions.yaml', () => {
  const { root, dir, done } = fixture();
  try {
    assert.deepEqual(verify(root), []);
    writeFileSync(join(dir, 'pack.yaml'), header('2031.0.1', { country: 'BG', currency: 'BGN' }));
    const problems = verify(root).join('\n');
    assert.match(problems, /XT\/2031: pack\.yaml says country BG, expected XT/);
    assert.match(problems, /pack\.yaml says currency BGN, expected EUR/);
    writeFileSync(join(dir, 'pack.yaml'), header('2031.0.9'));
    assert.match(verify(root).join('\n'), /says version 2031\.0\.9, expected 2031\.0\.1/);
    writeFileSync(join(dir, 'pack.yaml'), header('2031.0.1', { deadline: undefined }));
    assert.match(verify(root).join('\n'), /pack\.yaml has no deadline/);
    rmSync(join(dir, 'pack.yaml'));
    assert.match(verify(root).join('\n'), /XT\/2031: pack\.yaml is missing/);
  } finally {
    done();
  }
});

/** A pack folder XT/2026 in the test packs folder of a fixture root (CY21), with a header that agrees. */
function testPack(root, version = '2026.0.1') {
  const key = packKey('XT', 2026, TEST_PACKS_REL);
  const dir = packDir(root, key);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'questions.yaml'),
    `taxYear: 2026\nversion: '${version}'\ncurrency: XTS\n`,
  );
  writeFileSync(
    join(dir, 'pack.yaml'),
    header(version, { year: '2026', currency: 'XTS', deadline: "'2027-03-31'" }),
  );
  return { key, dir };
}

test('test packs (CY21): checked like real packs, keyed with their folder, never among the real keys', () => {
  const { root, done } = fixture();
  try {
    const { key, dir } = testPack(root);
    assert.deepEqual(packKeys(root, TEST_PACKS_REL), [key]);
    assert.deepEqual(packKeys(root), [KEY]);
    assert.equal(manifestRel(key), `${TEST_PACKS_REL}/XT/2026/history/manifest.json`);
    assert.equal(legacyManifestRel(packKey('BG', 2026, TEST_PACKS_REL)), null);
    assert.deepEqual(verify(root), []);
    writeFileSync(join(dir, 'pack.yaml'), header('2026.0.1', { year: '2026', currency: 'EUR' }));
    assert.match(verify(root).join('\n'), /XT\/2026: pack\.yaml says currency EUR, expected XTS/);
  } finally {
    done();
  }
});

test('a fictional country among the real packs, or a real one among the test packs, is reported (CY21)', () => {
  const { root, done } = fixture();
  try {
    assert.ok(isFictionalCountry('XT') && isFictionalCountry('QM') && !isFictionalCountry('BG'));
    assert.match(fictionalPackProblems(root).join('\n'), /XT\/2031 is a fictional test country/);
    rmSync(join(root, PACKS_REL), { recursive: true });
    testPack(root);
    mkdirSync(join(root, TEST_PACKS_REL, 'BG', '2026'), { recursive: true });
    assert.deepEqual(fictionalPackProblems(root), [
      `BG/2026 is not a fictional test country; its pack belongs in ${PACKS_REL}`,
    ]);
  } finally {
    done();
  }
});

test('a changed golden case of a test country needs the changelog of its test pack (CY21)', () => {
  const path = 'services/tax-engine/src/test/resources/golden/XT/2026/01-a.yaml';
  assert.equal(goldenChangelogProblems([{ status: 'M', path }]).length, 1);
  assert.deepEqual(
    goldenChangelogProblems([
      { status: 'M', path },
      { status: 'M', path: `${TEST_PACKS_REL}/XT/2026/CHANGELOG.md` },
    ]),
    [],
  );
});

test('the repository: XT is a test pack only, and every pack passes the header check (CY21)', () => {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  assert.deepEqual(fictionalPackProblems(repo), []);
  assert.ok(packKeys(repo, TEST_PACKS_REL).some((key) => key.country === 'XT'));
  assert.ok(!packKeys(repo).some((key) => isFictionalCountry(key.country)));
});

test('every text of a pack has its default language and only declared ones (CY19 LocalText)', () => {
  const { root, dir, done } = fixture();
  try {
    writeFileSync(join(dir, 'pack.yaml'), header('2031.0.1', { languages: '[qaa, en]' }));
    writeFileSync(
      join(dir, 'messages.yaml'),
      [
        "ok: { qaa: '[[Tax]]', en: 'Tax' }",
        "default_only: { qaa: '[[Tax]]' }",
        "no_default: { en: 'Tax' }",
        "undeclared: { qaa: '[[Tax]]', en: 'Tax', bg: 'Данък' }",
        'nested: { a: [ { label: { qaa: "[[A]]", en: " " } } ] }',
        "adapter: { id: xt, range: '^1' }",
      ].join('\n') + '\n',
    );
    assert.deepEqual(verify(root), [
      "XT/2031: messages.yaml no_default has no text in the pack's default language qaa",
      'XT/2031: messages.yaml undeclared has a text in bg, which the pack does not declare',
      'XT/2031: messages.yaml nested.a[0].label has a blank text in en',
    ]);
    writeFileSync(join(dir, 'pack.yaml'), header('2031.0.1', { languages: '[English]' }));
    assert.match(verify(root).join('\n'), /languages must be a list of BCP-47 language tags/);
  } finally {
    done();
  }
});

test('the repository: every pack text is in its pack languages (CY19)', () => {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const problems = verify(repo).filter((p) =>
    /default language|does not declare|blank text|BCP-47/.test(p),
  );
  assert.deepEqual(problems, []);
});

test('a pack with only the rules of a month (TX26) has no questions.yaml and takes its version from the header', () => {
  const { root, dir, done } = fixture();
  try {
    writeFileSync(join(dir, 'pack.yaml'), header('2031.0.1', { scope: 'monthly' }));
    assert.deepEqual(verify(root), [
      'XT/2031: pack.yaml says scope monthly but the pack has a questions.yaml',
    ]);
    rmSync(join(dir, 'questions.yaml'));
    assert.deepEqual(verify(root), []);
    assert.equal(release(root, KEY).version, '2031.0.1');
    writeFileSync(join(dir, 'parameters.yaml'), 'rate: 0.2\n');
    assert.match(verify(root).join('\n'), /differs from the released 2031\.0\.1/);
    writeFileSync(join(dir, 'pack.yaml'), header('2031.0.1'));
    assert.throws(() => verify(root), /questions\.yaml/);
  } finally {
    done();
  }
});

test('the repository: BG/2027 is a monthly draft without an annual return (TX26)', () => {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const names = packFileNames(packDir(repo, packKey('BG', 2027)));
  assert.ok(names.includes('deadlines.yaml') && names.includes('payroll.yaml'));
  for (const name of ['questions.yaml', 'documents.yaml', 'form.yaml', 'messages.yaml'])
    assert.ok(!names.includes(name), name);
});
