// Tests of year inheritance (CY08): the merge rules (scripts/lib/packflatten.mjs) and the flat bundles of packs with an
// overlay/ (scripts/lib/rulepacks.mjs). node --test scripts/packflatten.test.mjs. Synthetic content only, no tax data.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { parse } from 'yaml';
import { flattenFiles, mergeYamlText } from './lib/packflatten.mjs';
import {
  PACKS_REL,
  TEST_FIXTURE_PACKS_REL,
  TEST_PACKS_REL,
  checksumOfDir,
  checksumOfFiles,
  flatBundle,
  flatProblems,
  packDir,
  packFileNames,
  packKey,
  readManifest,
  release,
  verify,
  writeFlat,
} from './lib/rulepacks.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const merged = (name, parent, overlay) => parse(mergeYamlText(name, parent, overlay, 'XT/2030'));
const keysOf = (list) => list.map((entry) => entry.key);

const QUESTIONS = `taxYear: 2030
version: '2030.0.1'
questions:
  - { key: A, type: SINGLE, when: { eq: [X, 'yes'] }, text: { bg: 'a', en: 'a' } }
  - { key: B, type: MONEY }
  - { key: C, type: MONEY }
`;

test('list entries are matched by identity: replaced whole in place, new ones appended', () => {
  const out = merged(
    'questions.yaml',
    QUESTIONS,
    `taxYear: 2031\nquestions:\n  - { key: A, type: SINGLE, text: { en: 'new' } }\n  - { key: D, type: TEXT }\n`,
  );
  assert.equal(out.taxYear, 2031);
  assert.equal(out.version, '2030.0.1');
  assert.deepEqual(keysOf(out.questions), ['A', 'B', 'C', 'D']);
  // replaced whole: the parent's `when` and its bg text are not kept
  assert.deepEqual(out.questions[0], { key: 'A', type: 'SINGLE', text: { en: 'new' } });
});

test('$after and $before place a new entry or move an existing one; the directives are not in the output', () => {
  const out = merged(
    'questions.yaml',
    QUESTIONS,
    `questions:\n  - { key: D, $after: A, type: TEXT }\n  - { key: C, $before: A, type: MONEY }\n`,
  );
  assert.deepEqual(keysOf(out.questions), ['C', 'A', 'D', 'B']);
  assert.ok(!JSON.stringify(out).includes('$'));
});

test('$remove drops an entry of a list, of a map collection and a top-level key', () => {
  const out = merged(
    'questions.yaml',
    QUESTIONS,
    `version: { $remove: true }\nquestions:\n  - { key: B, $remove: true }\n`,
  );
  assert.deepEqual(keysOf(out.questions), ['A', 'C']);
  assert.ok(!('version' in out));
  const messages = merged(
    'messages.yaml',
    `issues:\n  a: { en: 'a' }\n  b: { en: 'b' }\n`,
    `issues:\n  a: { $remove: true }\n`,
  );
  assert.deepEqual(messages, { issues: { b: { en: 'b' } } });
});

test('a text is replaced whole: languages of two years are never mixed', () => {
  const out = merged(
    'messages.yaml',
    `issues:\n  a: { bg: 'старо', en: 'old' }\n  b: { en: 'kept' }\nsteps:\n  s: { en: 's' }\n`,
    `issues:\n  a: { en: 'new' }\n  c: { en: 'added' }\n`,
  );
  assert.deepEqual(out, {
    issues: { a: { en: 'new' }, b: { en: 'kept' }, c: { en: 'added' } },
    steps: { s: { en: 's' } },
  });
});

test('parameters merge by key as a list (BG) and by name as a map (XT)', () => {
  const list = merged(
    'parameters.yaml',
    `parameters:\n  - { key: rate, value: '10' }\n  - { key: cap, value: '5' }\n`,
    `parameters:\n  - { key: rate, value: '12' }\n`,
  );
  assert.deepEqual(list.parameters, [
    { key: 'rate', value: '12' },
    { key: 'cap', value: '5' },
  ]);
  const map = merged(
    'parameters.yaml',
    `parameters:\n  rate: { value: '0.10' }\n  band: { value: '5' }\n`,
    `parameters:\n  rate: { value: '0.12' }\n`,
  );
  assert.deepEqual(map.parameters, { rate: { value: '0.12' }, band: { value: '5' } });
});

test('a key that is not a collection is replaced whole', () => {
  const out = merged('form.yaml', `formId: A\nmeta: { a: 1, b: 2 }\n`, `meta: { a: 3 }\n`);
  assert.deepEqual(out, { formId: 'A', meta: { a: 3 } });
});

const fails = (overlay, pattern, name = 'questions.yaml', parent = QUESTIONS) =>
  assert.throws(() => mergeYamlText(name, parent, overlay, 'XT/2030'), pattern);

test('merge errors name the file and the entry', () => {
  fails(`questions:\n  - { key: Z, $remove: true }\n`, /key=Z.*parent has no such entry/);
  fails(
    `questions:\n  - { key: A, $remove: true, type: TEXT }\n`,
    /\$remove: true goes with the key only/,
  );
  fails(`questions:\n  - { key: D, $after: Q }\n`, /Q \(\$after\) is not in the list/);
  fails(`questions:\n  - { key: D, $after: A, $before: B }\n`, /\$after and \$before together/);
  fails(`questions:\n  - { key: D, $first: true }\n`, /unknown directive \$first/);
  fails(`questions:\n  - { key: D }\n  - { key: D }\n`, /D is listed twice/);
  fails(`questions:\n  - { type: TEXT }\n`, /an entry has no key/);
  fails(`questions: { A: {} }\n`, /not the same kind of collection/);
  fails(`nothing: { $remove: true }\n`, /parent has no nothing/);
  fails(
    `questions:\n  - { key: D, options: [{ value: x, $after: y }] }\n`,
    /\$after outside an entry/,
  );
  fails(
    `issues:\n  a: { $after: b }\n`,
    /\$after outside an entry/,
    'messages.yaml',
    `issues:\n  b: {}\n`,
  );
  fails(
    `issues:\n  $after: b\n`,
    /only allowed in an entry of a list/,
    'messages.yaml',
    `issues:\n  b: {}\n`,
  );
  fails(`- a\n`, /must be a map at the top/);
});

test('aliases are expanded and scalars keep their style (YAML 1.1 readers see the same values)', () => {
  const parent = `opts: &yn\n  - { value: 'yes' }\nquestions:\n  - { key: A, options: *yn, min: 0.10, from: 2026-01-01 }\n`;
  const text = mergeYamlText('questions.yaml', parent, `taxYear: 2031\n`, 'XT/2030');
  assert.ok(!text.includes('*yn') && !text.includes('&yn'));
  assert.match(text, /value: 'yes'/);
  assert.match(text, /min: 0\.10/);
  assert.match(text, /from: 2026-01-01/);
  assert.match(
    text,
    /^# GENERATED by pnpm rulepacks:flatten from overlay\/questions.yaml on XT\/2030/,
  );
});

const files = (entries) =>
  new Map(Object.entries(entries).map(([name, text]) => [name, Buffer.from(text, 'utf8')]));

test('files: pack.yaml and carryover.yaml are never inherited, others kept, replaced, merged or removed', () => {
  const parent = files({
    'pack.yaml': 'year: 2030\n',
    'carryover.yaml': 'from: XT/2029\n',
    'documents.yaml': 'documents: []\n',
    'questions.yaml': QUESTIONS,
    'templates/a/x.yaml': 'layout: x\n',
    'templates/a/y.yaml': 'layout: y\n',
  });
  const overlay = files({
    'pack.yaml': 'year: 2031\n',
    'questions.yaml': `questions:\n  - { key: B, $remove: true }\n`,
    'templates/a/x.yaml': 'layout: x2\n',
    'templates/a/y.yaml': '$remove: true\n',
    'templates/b/z.yaml': 'layout: z\n',
  });
  const flat = flattenFiles(parent, overlay, 'XT/2030');
  assert.deepEqual([...flat.keys()].sort(), [
    'documents.yaml',
    'pack.yaml',
    'questions.yaml',
    'templates/a/x.yaml',
    'templates/b/z.yaml',
  ]);
  assert.equal(flat.get('pack.yaml').toString(), 'year: 2031\n');
  assert.equal(flat.get('documents.yaml'), parent.get('documents.yaml'));
  assert.equal(flat.get('templates/a/x.yaml').toString(), 'layout: x2\n');
  assert.deepEqual(keysOf(parse(flat.get('questions.yaml').toString()).questions), ['A', 'C']);
  assert.throws(
    () => flattenFiles(parent, files({ 'questions.yaml': 'x: 1\n' }), 'XT/2030'),
    /pack.yaml is missing/,
  );
  assert.throws(
    () =>
      flattenFiles(parent, files({ 'pack.yaml': '', 'gone.yaml': '$remove: true\n' }), 'XT/2030'),
    /removes a file XT\/2030 does not have/,
  );
});

const read = (name) => readFileSync(join(REPO, PACKS_REL, 'BG', '2026', name), 'utf8');

test('the real BG/2026 pack survives a merge: every value but the changed ones is the same', () => {
  const parentQuestions = parse(read('questions.yaml'));
  const first = parentQuestions.questions[0];
  const out = parse(
    mergeYamlText(
      'questions.yaml',
      read('questions.yaml'),
      `version: '2027.0.1'\nquestions:\n  - { key: ${first.key}, type: TEXT, text: { bg: 'x', en: 'x' } }\n`,
      'BG/2026',
    ),
  );
  assert.equal(out.version, '2027.0.1');
  assert.deepEqual(out.questions[0], { key: first.key, type: 'TEXT', text: { bg: 'x', en: 'x' } });
  assert.deepEqual(out.questions.slice(1), parentQuestions.questions.slice(1));
  assert.deepEqual(out.outcomes, parentQuestions.outcomes);
  for (const name of [
    'parameters.yaml',
    'messages.yaml',
    'form.yaml',
    'documents.yaml',
    'deadlines.yaml',
    'obligations.yaml',
  ]) {
    const same = parse(mergeYamlText(name, read(name), 'zzz_marker: 1\n', 'BG/2026'));
    delete same.zzz_marker;
    assert.deepEqual(same, parse(read(name)), name);
  }
});

// ---- folders ------------------------------------------------------------------------------------------------------

const header = (year, parent) =>
  `country: XT\nyear: ${year}\nversion: '${year}.0.1'\ncurrency: EUR\nlanguages: [en]\n` +
  `deadline: '${year + 1}-04-30'\nadapter: { id: xt, range: '^1' }\nextends: ${parent ?? 'null'}\n`;

function write(dir, entries) {
  for (const [name, text] of Object.entries(entries)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
}

/** XT/2029 (complete), XT/2030 extends it, XT/2031 extends XT/2030: all real-pack folders of a temporary root. */
const xtDir = (root, year) => packDir(root, packKey('XT', year));
const problemOf = (root, year) => flatProblems(root, packKey('XT', year))[0];

function chain() {
  const root = mkdtempSync(join(tmpdir(), 'packflatten-'));
  const dir = xtDir.bind(null, root);
  write(dir(2029), {
    'pack.yaml': header(2029),
    'questions.yaml': `taxYear: 2029\nversion: '2029.0.1'\ncurrency: EUR\nquestions:\n  - { key: A }\n`,
    'parameters.yaml': `parameters:\n  rate: { value: '0.10' }\n`,
    'carryover.yaml': 'from: XT/2028\nanswers: {}\n',
  });
  write(join(dir(2030), 'overlay'), {
    'pack.yaml': header(2030, 'XT/2029'),
    'questions.yaml': `taxYear: 2030\nversion: '2030.0.1'\nquestions:\n  - { key: B }\n`,
  });
  write(join(dir(2031), 'overlay'), {
    'pack.yaml': header(2031, 'XT/2030'),
    'questions.yaml': `taxYear: 2031\nversion: '2031.0.1'\nquestions:\n  - { key: A, $remove: true }\n`,
    'parameters.yaml': `parameters:\n  rate: { value: '0.12' }\n`,
    'carryover.yaml': 'from: XT/2030\nanswers: { B: B }\n',
  });
  return { root, dir, done: () => rmSync(root, { recursive: true, force: true }) };
}

test('a chain is resolved up to the complete pack; writeFlat writes the flat bundle and check is then clean', () => {
  const { root, dir, done } = chain();
  try {
    const { files: flat, chain: path } = flatBundle(root, packKey('XT', 2031));
    assert.deepEqual(path, ['XT/2031', 'XT/2030', 'XT/2029']);
    assert.deepEqual(keysOf(parse(flat.get('questions.yaml').toString()).questions), ['B']);
    assert.equal(parse(flat.get('parameters.yaml').toString()).parameters.rate.value, '0.12');
    assert.equal(parse(flat.get('carryover.yaml').toString()).from, 'XT/2030');
    assert.equal(flatBundle(root, packKey('XT', 2030)).files.has('carryover.yaml'), false);
    assert.ok(flatProblems(root, packKey('XT', 2031))[0].includes('run pnpm rulepacks:flatten'));
    writeFlat(root, packKey('XT', 2030));
    writeFlat(root, packKey('XT', 2031));
    assert.deepEqual(packFileNames(dir(2031)), [...flat.keys()].sort());
    assert.deepEqual(verify(root), []);
  } finally {
    done();
  }
});

test('a hand-edited flat file, a changed overlay or a stale extra file fails the check', () => {
  const { root, dir, done } = chain();
  const key = packKey('XT', 2031);
  try {
    writeFlat(root, packKey('XT', 2030));
    writeFlat(root, key);
    writeFileSync(join(dir(2031), 'parameters.yaml'), 'parameters: {}\n');
    assert.match(
      flatProblems(root, key)[0],
      /differs from overlay\/ on its parent in parameters.yaml/,
    );
    writeFlat(root, key);
    writeFileSync(join(dir(2031), 'overlay', 'messages.yaml'), 'issues: {}\n');
    assert.match(flatProblems(root, key)[0], /in messages.yaml/);
    writeFlat(root, key);
    writeFileSync(join(dir(2031), 'extra.yaml'), 'a: 1\n');
    assert.match(flatProblems(root, key)[0], /in extra.yaml/);
    writeFlat(root, key);
    assert.deepEqual(flatProblems(root, key), []);
  } finally {
    done();
  }
});

test('release refuses a stale flat bundle and snapshots the flat files without overlay/', () => {
  const { root, dir, done } = chain();
  const key = packKey('XT', 2030);
  try {
    assert.throws(() => release(root, key), /released only as its flat bundle/);
    writeFlat(root, key);
    const { checksum } = release(root, key);
    assert.equal(checksum, checksumOfDir(dir(2030)));
    assert.deepEqual(
      packFileNames(join(dir(2030), 'history', '2030.0.1')),
      packFileNames(dir(2030)),
    );
    assert.equal(readManifest(root, key).versions['2030.0.1'], checksum);
  } finally {
    done();
  }
});

test('overlay/ is not part of the pack: adding one does not change the checksum of the files beside it', () => {
  const { dir, done } = chain();
  try {
    const before = checksumOfDir(dir(2029));
    write(join(dir(2029), 'overlay'), { 'note.yaml': 'a: 1\n' });
    assert.equal(checksumOfDir(dir(2029)), before);
    assert.ok(!packFileNames(dir(2029)).some((name) => name.startsWith('overlay/')));
  } finally {
    done();
  }
});

test('cycles, other countries, later years, missing parents and extends without overlay are refused', () => {
  const { root, dir, done } = chain();
  const problem = problemOf.bind(null, root);
  try {
    write(join(dir(2031), 'overlay'), { 'pack.yaml': header(2031, 'XT/2031') });
    assert.match(problem(2031), /extends cycle: XT\/2031 -> XT\/2031/);
    write(join(dir(2030), 'overlay'), { 'pack.yaml': header(2030, 'XT/2031') });
    write(join(dir(2031), 'overlay'), { 'pack.yaml': header(2031, 'XT/2030') });
    assert.match(problem(2031), /extends cycle: XT\/2031 -> XT\/2030 -> XT\/2031/);
    write(join(dir(2031), 'overlay'), { 'pack.yaml': header(2031, 'BG/2030') });
    assert.match(problem(2031), /a pack of another country/);
    write(join(dir(2031), 'overlay'), { 'pack.yaml': header(2031, 'XT/2032') });
    assert.match(problem(2031), /not an earlier year/);
    write(join(dir(2031), 'overlay'), { 'pack.yaml': header(2031, 'XT/2020') });
    assert.match(problem(2031), /XT\/2020, which does not exist/);
    write(join(dir(2031), 'overlay'), { 'pack.yaml': header(2031) });
    assert.match(problem(2031), /extends nothing/);
    write(dir(2029), { 'pack.yaml': header(2029, 'XT/2028') });
    assert.match(problem(2029), /extends XT\/2028 but has no overlay\//);
  } finally {
    done();
  }
});

test('a real pack never extends a test pack; a test pack may extend one in another test folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'packflatten-'));
  try {
    const parent = packDir(root, packKey('XT', 2026, TEST_PACKS_REL));
    write(parent, { 'pack.yaml': header(2026), 'questions.yaml': 'questions: []\n' });
    const overlay = { 'pack.yaml': header(2027, 'XT/2026') };
    write(join(packDir(root, packKey('XT', 2027, TEST_FIXTURE_PACKS_REL)), 'overlay'), overlay);
    write(join(packDir(root, packKey('XT', 2027)), 'overlay'), overlay);
    assert.equal(flatBundle(root, packKey('XT', 2027, TEST_FIXTURE_PACKS_REL)).files.size, 2);
    assert.throws(() => flatBundle(root, packKey('XT', 2027)), /XT\/2026, which does not exist/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the repository: BG/2026 is its own flat bundle (same checksum); the XT/2027 fixture is up to date', () => {
  const bg = packKey('BG', 2026);
  assert.equal(checksumOfFiles([...flatBundle(REPO, bg).files]), checksumOfDir(packDir(REPO, bg)));
  const xt = packKey('XT', 2027, TEST_FIXTURE_PACKS_REL);
  assert.deepEqual(flatBundle(REPO, xt).chain, ['XT/2027', 'XT/2026']);
  assert.deepEqual(flatProblems(REPO, xt), []);
});
