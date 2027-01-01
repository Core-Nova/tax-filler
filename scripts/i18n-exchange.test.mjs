// Tests of the translation exchange (scripts/i18n-exchange.mjs). Fixture catalogues live in a temp folder;
// the real message files in apps/client are never written.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { catalogueFromSources, loadCatalogue, readSources } from './lib/i18n-catalogue.mjs';
import {
  csvField,
  parseCsv,
  parseCsvRecords,
  parseXliff,
  placeholdersOf,
  writeCsv,
  writeXliff,
} from './lib/i18n-formats.mjs';
import { changedKeys, exportRows, planImport, valueProblems } from './lib/i18n-rules.mjs';
import { applyChanges, main, parseArgs, readRows, runExport, runImport } from './i18n-exchange.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const MAIN = `import { greetMessages } from './greetMessages';

export const messages = {
  bg: {
    'app.name': 'Данък',
    'lang.switch': 'English',
    ...greetMessages.bg,
  },
  en: {
    'app.name': 'Danak',
    'lang.switch': 'Български',
    ...greetMessages.en,
  },
} as const;
`;

const GREET = `/** Greeting text. */
export const greetMessages = {
  bg: {
    'greet.hello': 'Здравей, {name}.',
    'greet.long': 'Дълъг ред, ' + 'в два низа.',
    'greet.quote': 'Кажи "здравей" & тръгвай, {name}.',
    'greet.plain': 'Добре дошъл',
  },
  en: {
    'greet.hello': 'Hello, {name}.',
    'greet.long': 'A long line in two strings.',
    'greet.quote': 'Say "hello" & go, {name}.',
    'greet.plain': 'Welcome',
  },
} as const;
`;

/** The repository's prettier options, so the fixture is formatted like the real files. */
const PRETTIER_CONFIG = JSON.stringify({
  singleQuote: true,
  trailingComma: 'all',
  printWidth: 100,
  endOfLine: 'lf',
});

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'i18n-ex-'));
  writeFileSync(join(dir, 'messages.ts'), MAIN, 'utf8');
  writeFileSync(join(dir, 'greetMessages.ts'), GREET, 'utf8');
  writeFileSync(join(dir, '.prettierrc'), PRETTIER_CONFIG);
  return dir;
}

const noFormat = () => {};
const writeIn = (dir, name, text) => writeFileSync(join(dir, name), text, 'utf8');
const snapshot = (dir) =>
  Object.fromEntries(
    readdirSync(dir)
      .filter((n) => n.endsWith('.ts'))
      .map((n) => [n, readFileSync(join(dir, n), 'utf8')]),
  );

test('the catalogue reader merges the files like messages.ts and decodes strings', () => {
  const dir = fixture();
  const { entries, problems } = loadCatalogue(dir);
  assert.deepEqual(problems, []);
  assert.equal(entries.size, 6);
  assert.equal(entries.get('greet.long').bg.value, 'Дълъг ред, в два низа.');
  assert.equal(entries.get('greet.hello').bg.file, 'greetMessages.ts');
  assert.equal(entries.get('app.name').en.value, 'Danak');
  rmSync(dir, { recursive: true });
});

test('a table that loads later is part of the catalogue and can be imported; one that is not found is a problem', () => {
  const dir = fixture();
  writeIn(
    dir,
    'areaMessages.ts',
    "export const areaMessages = {\n  bg: { 'area.title': 'Раздел', 'app.name': 'Друго' },\n  en: { 'area.title': 'Area', 'app.name': 'Other' },\n};\n",
  );
  writeIn(
    dir,
    'areaTables.ts',
    'export const areaTables = {\n  bg: { ...areaMessages.bg },\n  en: { ...areaMessages.en },\n} as const;\n',
  );
  writeIn(dir, 'areaCatalog.ts', 'registerMessages(areaTables);\n');
  const { entries, problems } = loadCatalogue(dir);
  assert.deepEqual(problems, []);
  assert.equal(entries.get('area.title').bg.file, 'areaMessages.ts');
  assert.equal(entries.get('app.name').bg.value, 'Данък', 'a later table never replaces a text');

  const out = mkdtempSync(join(tmpdir(), 'i18n-out-'));
  const { csv } = runExport({ dir, out });
  writeFileSync(csv, readFileSync(csv, 'utf8').replace('Раздел', 'Нов раздел'), 'utf8');
  assert.equal(runImport({ file: csv, dir, format: noFormat }).ok, true);
  assert.match(readFileSync(join(dir, 'areaMessages.ts'), 'utf8'), /'area\.title': 'Нов раздел'/);

  writeIn(dir, 'otherCatalog.ts', 'registerMessages(nowhereTables);\n');
  assert.match(loadCatalogue(dir).problems.join(), /otherCatalog\.ts: no registerMessages/);
  rmSync(dir, { recursive: true });
  rmSync(out, { recursive: true });
});

test('XLIFF writing escapes & < " and protects placeholders; parsing returns the same rows', () => {
  const rows = [
    { key: 'a.b', file: 'x.ts', en: 'Tom & "Jerry" <b> {name}', bg: 'Том & Джери {name}' },
    { key: 'c', file: 'x.ts', en: 'two\nlines', bg: 'два\nреда' },
  ];
  const xml = writeXliff(rows);
  assert.match(xml, /source-language="en" target-language="bg"/);
  assert.match(xml, /resname="a\.b"/);
  assert.match(xml, /Tom &amp; &quot;Jerry&quot; &lt;b&gt; <ph id="1">\{name\}<\/ph>/);
  assert.match(xml, /<note>placeholders: \{name\}<\/note>/);
  const parsed = parseXliff(xml);
  assert.deepEqual(
    parsed.map(({ key, file, en, bg }) => ({ key, file, en, bg })),
    rows,
  );
  assert.equal(
    parsed.some((r) => r.markup),
    false,
  );
});

test('XLIFF parsing flags markup a translator typed into a target', () => {
  const xml = writeXliff([{ key: 'k', file: 'x.ts', en: 'Hi', bg: 'Здрасти' }]).replace(
    'Здрасти',
    '<b>Здрасти</b>',
  );
  assert.equal(parseXliff(xml)[0].markup, true);
});

test('CSV writing quotes commas, quotes and newlines; parsing returns the same rows', () => {
  assert.equal(csvField('plain'), 'plain');
  assert.equal(csvField('a,b'), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.equal(csvField('x\ny'), '"x\ny"');
  const rows = [
    {
      key: 'k1',
      file: 'f.ts',
      en: 'One, two "three"\nfour {n}',
      bg: 'Едно, две "три"\nчетири {n}',
    },
    { key: 'k2', file: 'f.ts', en: 'a & <b>', bg: 'а & <б>' },
  ];
  const csv = writeCsv(rows);
  assert.ok(csv.startsWith('﻿key,file,en,bg,placeholders\n'));
  assert.deepEqual(
    parseCsv(csv).map(({ key, file, en, bg }) => ({ key, file, en, bg })),
    rows,
  );
  assert.deepEqual(parseCsvRecords('a,"b\r\nc",d\r\ne,f,g'), [
    ['a', 'b\r\nc', 'd'],
    ['e', 'f', 'g'],
  ]);
  assert.throws(() => parseCsv('a,b\n1,2'), /columns key and bg/);
});

test('placeholders are listed in order of appearance', () => {
  assert.deepEqual(placeholdersOf('{a} and {b_2}, not {} or { x }'), ['{a}', '{b_2}']);
});

test('text rules: empty, markup, control characters, Cyrillic, exclamation mark', () => {
  assert.deepEqual(valueProblems('k', 'bg', '  '), ['value is empty']);
  assert.match(valueProblems('k', 'bg', 'Здрасти <b>')[0], /markup/);
  assert.match(valueProblems('k', 'bg', 'Здрасти\u0007')[0], /control/);
  assert.deepEqual(valueProblems('k', 'bg', 'Hello'), ['Bulgarian text has no Cyrillic letter']);
  assert.deepEqual(valueProblems('k', 'bg', 'Здрасти!'), ["Bulgarian text contains '!'"]);
  assert.deepEqual(valueProblems('lang.switch', 'bg', 'English'), []);
  assert.deepEqual(valueProblems('k', 'en', 'Здрасти'), ['English text contains Cyrillic']);
  assert.deepEqual(valueProblems('lang.switch', 'en', 'Български'), []);
  assert.deepEqual(valueProblems('k', 'bg', 'Добре дошъл'), []);
});

test('export then import of the unedited XLIFF and CSV changes nothing', () => {
  const dir = fixture();
  const out = mkdtempSync(join(tmpdir(), 'i18n-out-'));
  const before = snapshot(dir);
  const r = runExport({ dir, out });
  assert.equal(r.count, 6);
  for (const file of [r.xliff, r.csv]) {
    const result = runImport({ file, dir, dryRun: false, format: noFormat });
    assert.equal(result.ok, true);
    assert.deepEqual(result.changes, []);
  }
  assert.deepEqual(snapshot(dir), before);
  rmSync(dir, { recursive: true });
  rmSync(out, { recursive: true });
});

test('import rewrites only the changed bg literals, keeps the rest and runs prettier', () => {
  const dir = fixture();
  const out = mkdtempSync(join(tmpdir(), 'i18n-out-'));
  const r = runExport({ dir, out });
  const edited = readFileSync(r.xliff, 'utf8')
    .replace('Здравей, <ph id="1">{name}</ph>.', 'Добър ден, <ph id="1">{name}</ph>.')
    .replace('Добре дошъл', "Добре дошли, приятел'ю");
  writeFileSync(r.xliff, edited, 'utf8');
  const before = snapshot(dir);
  const dry = runImport({ file: r.xliff, dir, dryRun: true });
  assert.equal(dry.changes.length, 2);
  assert.match(
    dry.lines.join('\n'),
    /greet\.hello \| bg \| Здравей, \{name\}\. \| Добър ден, \{name\}\./,
  );
  assert.deepEqual(snapshot(dir), before, 'a dry run writes nothing');
  const done = runImport({ file: r.xliff, dir, dryRun: false });
  assert.equal(done.ok, true);
  const after = snapshot(dir);
  assert.equal(after['messages.ts'], before['messages.ts']);
  assert.equal(
    after['greetMessages.ts'],
    before['greetMessages.ts']
      .replace("'Здравей, {name}.'", "'Добър ден, {name}.'")
      .replace("'Добре дошъл'", `"Добре дошли, приятел'ю"`),
  );
  assert.equal(loadCatalogue(dir).entries.get('greet.hello').bg.value, 'Добър ден, {name}.');
  rmSync(dir, { recursive: true });
  rmSync(out, { recursive: true });
});

test('a value spread over two string literals is replaced as a whole', () => {
  const dir = fixture();
  const catalogue = loadCatalogue(dir);
  const entry = catalogue.entries.get('greet.long').bg;
  const changes = [{ key: 'greet.long', lang: 'bg', from: entry.value, to: 'Кратък ред.', entry }];
  applyChanges(dir, changes, noFormat);
  const text = readFileSync(join(dir, 'greetMessages.ts'), 'utf8');
  assert.match(text, /'greet\.long': 'Кратък ред\.',/);
  assert.doesNotMatch(text, /затова/);
  rmSync(dir, { recursive: true });
});

/** Applies a patch to the row with the key. */
function setRow(rows, key, patch) {
  Object.assign(
    rows.find((r) => r.key === key),
    patch,
  );
}

function rowsOf(dir) {
  return exportRows(loadCatalogue(dir));
}

test('the whole import is refused with a report per key', () => {
  const dir = fixture();
  const catalogue = loadCatalogue(dir);
  const rows = rowsOf(dir).map((r) => ({ ...r, markup: false }));
  setRow(rows, 'greet.hello', { bg: 'Здравей, {who}.' });
  setRow(rows, 'greet.plain', { bg: 'Plain' });
  setRow(rows, 'greet.quote', { bg: 'Здравей!' });
  setRow(rows, 'greet.long', { bg: '' });
  setRow(rows, 'app.name', { bg: 'Данък <b>' });
  rows.push({ key: 'no.such.key', file: 'x.ts', en: 'x', bg: 'х', markup: false });
  const { changes, refusals } = planImport(catalogue, rows);
  const reasons = Object.fromEntries(refusals.map((r) => [r.key, r.reason]));
  assert.match(reasons['greet.hello'], /placeholders differ/);
  assert.match(reasons['greet.plain'], /no Cyrillic/);
  assert.match(reasons['greet.quote'], /'!'/);
  assert.match(reasons['greet.long'], /empty/);
  assert.match(reasons['app.name'], /markup/);
  assert.equal(reasons['no.such.key'], 'unknown key');
  assert.ok(changes.length > 0);
  rmSync(dir, { recursive: true });
});

test('a refused import writes nothing and exits with 1', () => {
  const dir = fixture();
  const out = mkdtempSync(join(tmpdir(), 'i18n-out-'));
  const r = runExport({ dir, out });
  writeFileSync(r.csv, readFileSync(r.csv, 'utf8').replace('Добре дошъл', 'Welcome'), 'utf8');
  const before = snapshot(dir);
  const lines = [];
  const code = main(['import', r.csv, '--messages-dir', dir], (l) => lines.push(l));
  assert.equal(code, 1);
  assert.match(
    lines.join('\n'),
    /Import refused, nothing was changed:\n {2}greet\.plain: Bulgarian text has no Cyrillic/,
  );
  assert.deepEqual(snapshot(dir), before);
  rmSync(dir, { recursive: true });
  rmSync(out, { recursive: true });
});

test('English changes need --allow-source', () => {
  const dir = fixture();
  const catalogue = loadCatalogue(dir);
  const rows = rowsOf(dir).map((r) => (r.key === 'greet.plain' ? { ...r, en: 'Welcome back' } : r));
  const refused = planImport(catalogue, rows);
  assert.match(refused.refusals[0].reason, /--allow-source/);
  const allowed = planImport(catalogue, rows, { allowSource: true });
  assert.deepEqual(allowed.refusals, []);
  assert.deepEqual(
    allowed.changes.map((c) => [c.key, c.lang, c.to]),
    [['greet.plain', 'en', 'Welcome back']],
  );
  rmSync(dir, { recursive: true });
});

test('--missing lists keys whose bg is empty or equals en; --changed-since compares catalogues', () => {
  const sources = new Map([
    ['messages.ts', MAIN],
    ['greetMessages.ts', GREET],
  ]);
  const older = catalogueFromSources(
    new Map([
      ['messages.ts', MAIN],
      ['greetMessages.ts', GREET.replace('Добре дошъл', 'Добре')],
    ]),
  );
  const current = catalogueFromSources(sources);
  assert.deepEqual([...changedKeys(current, older)], ['greet.plain']);
  const same = catalogueFromSources(
    new Map([
      ['messages.ts', MAIN.replace("'Данък'", "'Danak'")],
      ['greetMessages.ts', GREET],
    ]),
  );
  assert.deepEqual(
    exportRows(same, { missing: true }).map((r) => r.key),
    ['app.name'],
  );
  assert.deepEqual(
    exportRows(current, { only: new Set(['greet.plain']) }).map((r) => r.key),
    ['greet.plain'],
  );
});

test('argument parsing and unsupported file types', () => {
  const { positional, flags } = parseArgs(['file.xlf', '--dry-run', '--changed-since', 'HEAD~3']);
  assert.deepEqual(positional, ['file.xlf']);
  assert.deepEqual(flags, { '--dry-run': true, '--changed-since': 'HEAD~3' });
  assert.throws(() => readRows(join(ROOT, 'package.json')), /unsupported file type/);
  assert.equal(
    main(['frobnicate'], () => {}),
    2,
  );
});

test('the real catalogue reads without problems and round-trips through both formats', () => {
  const real = join(ROOT, 'apps', 'client', 'src', 'i18n');
  const catalogue = loadCatalogue(real);
  assert.deepEqual(catalogue.problems, []);
  assert.ok(catalogue.entries.size > 1000);
  const rows = exportRows(catalogue).map((r) => ({ ...r, markup: false }));
  assert.deepEqual(planImport(catalogue, parseXliff(writeXliff(rows))), {
    changes: [],
    refusals: [],
  });
  assert.deepEqual(planImport(catalogue, parseCsv(writeCsv(rows))), { changes: [], refusals: [] });
});

/** The keys written in a file itself, found without the catalogue reader. */
const keysWritten = (text) => [...text.matchAll(/^ +'([\w.]+)':/gm)].map((m) => m[1]);

test('the real catalogue holds every text of the i18n folder, also the tables that load later', () => {
  const real = join(ROOT, 'apps', 'client', 'src', 'i18n');
  const { entries } = loadCatalogue(real);
  const sources = readSources(real);
  const catalogs = [...sources.keys()].filter((name) => name.endsWith('Catalog.ts'));
  assert.ok(catalogs.includes('firmCatalog.ts') && catalogs.includes('planCatalog.ts'));
  const missing = [...sources]
    .filter(([name]) => name.endsWith('Messages.ts'))
    .flatMap(([name, text]) =>
      keysWritten(text)
        .filter((key) => !entries.has(key))
        .map((key) => `${name}: ${key}`),
    );
  assert.deepEqual(missing, []);
  const without = new Map([...sources].filter(([name]) => name !== 'planCatalog.ts'));
  assert.equal(catalogueFromSources(without).entries.has('plans.withdraw.open'), false);
});
