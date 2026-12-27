// Offline checks of the Maestro flows (Q07): they cannot run without the Android SDK, so this keeps them from rotting.
// A flow must be valid YAML that starts with the app id of app.json, may only call sub-flow files that exist, and may only
// use ids (testIDs) that the app source still has. Credentials must come from variables, never from the files.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';
import {
  APP_ID,
  listFlows,
  maestroArgs,
  missingPrerequisites,
  parseAdbDevices,
  parseArgs,
} from './maestro-run.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const client = path.join(root, 'apps', 'client');
const workspace = path.join(client, '.maestro');

function yamlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return yamlFiles(full);
    return e.name.endsWith('.yaml') ? [full] : [];
  });
}

/** The two documents of a flow file: the header (appId first) and the command list. */
function readFlow(file) {
  const docs = parseAllDocuments(readFileSync(file, 'utf8'));
  for (const d of docs) assert.deepEqual(d.errors, [], `${file}: invalid YAML`);
  return docs.map((d) => d.toJSON());
}

function walk(node, visit) {
  if (Array.isArray(node)) node.forEach((n) => walk(n, visit));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      visit(k, v);
      walk(v, visit);
    }
  }
}

function sourceFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((e) => {
    const full = path.join(dir, e);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(tsx?|jsx?)$/.test(e) ? [full] : [];
  });
}

/** Every quoted string and template start of the app source, as the set of text a testID can come from. */
function sourceTexts() {
  const files = [
    ...sourceFiles(path.join(client, 'src')),
    ...sourceFiles(path.join(client, 'app')),
  ];
  const exact = new Set();
  const prefixes = new Set();
  const suffixes = new Set();
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
      const [lit] = m[2].split('${');
      if (!m[2].includes('${')) exact.add(m[2]);
      else if (lit.endsWith('-')) prefixes.add(lit);
      // `${testID}-confirm`: a component that adds its part to the id its screen gives it
      else if (/^\$\{\w+\}-[\w-]+$/.test(m[2])) suffixes.add(m[2].slice(m[2].indexOf('}') + 1));
    }
  }
  return { exact, prefixes, suffixes };
}

/** True when an id of a flow (a regular expression in Maestro) can match a testID of the source. */
export function idExists(id, { exact, prefixes, suffixes }) {
  const stop = id.search(/[.*+?^${}()|[\]\\]/);
  const literal = stop === -1 ? id : id.slice(0, stop);
  if (stop === -1) {
    return (
      exact.has(id) ||
      [...prefixes].some((p) => p !== '' && id.startsWith(p)) ||
      [...suffixes].some((s) => id.endsWith(s) && exact.has(id.slice(0, -s.length)))
    );
  }
  if ([...exact].some((s) => s.startsWith(literal) && new RegExp(`^(?:${id})$`).test(s)))
    return true;
  return [...prefixes].some((p) => p !== '' && (p.startsWith(literal) || literal.startsWith(p)));
}

const appJson = JSON.parse(readFileSync(path.join(client, 'app.json'), 'utf8'));
const flowFiles = yamlFiles(workspace).filter((f) => path.basename(f) !== 'config.yaml');

test('there are flows for sign-in, the questionnaire and camera capture', () => {
  const names = listFlows().map((f) => path.basename(f));
  assert.deepEqual(names, ['01-sign-in.yaml', '02-questionnaire.yaml', '03-camera-capture.yaml']);
});

test('the runner and app.json agree on the app id', () => {
  assert.equal(APP_ID, appJson.expo.android.package);
  assert.equal(APP_ID, appJson.expo.ios.bundleIdentifier);
});

test('config.yaml is valid and lists only flow files that exist', () => {
  const [config] = readFlow(path.join(workspace, 'config.yaml'));
  assert.ok(config.flows.length > 0);
  for (const name of config.executionOrder.flowsOrder) {
    assert.ok(
      existsSync(path.join(workspace, 'flows', `${name}.yaml`)),
      `${name} is in flowsOrder but missing`,
    );
  }
});

for (const file of flowFiles) {
  const rel = path.relative(workspace, file).split(path.sep).join('/');

  test(`${rel}: valid YAML that starts with the app id of app.json`, () => {
    const [header, commands] = readFlow(file);
    assert.equal(Object.keys(header)[0], 'appId', 'appId must be the first key');
    assert.equal(header.appId, appJson.expo.android.package);
    assert.ok(
      Array.isArray(commands) && commands.length > 0,
      'a command list follows the --- line',
    );
  });

  test(`${rel}: sub-flow files exist`, () => {
    const [, commands] = readFlow(file);
    walk(commands, (key, value) => {
      if (key === 'runFlow' && typeof value === 'string') {
        assert.ok(existsSync(path.resolve(path.dirname(file), value)), `${value} does not exist`);
      }
      if (key === 'file' && typeof value === 'string') {
        assert.ok(existsSync(path.resolve(path.dirname(file), value)), `${value} does not exist`);
      }
    });
  });

  test(`${rel}: every id is a testID of apps/client`, () => {
    const [, commands] = readFlow(file);
    const texts = sourceTexts();
    const missing = [];
    walk(commands, (key, value) => {
      if (key === 'id' && typeof value === 'string' && !idExists(value, texts)) missing.push(value);
    });
    assert.deepEqual(missing, [], `ids not found in apps/client/src: ${missing.join(', ')}`);
  });

  test(`${rel}: no credentials are written in the file`, () => {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/inputText:\s*(.+)/g)) {
      assert.match(
        m[1].trim(),
        /^\$\{MAESTRO_[A-Z_]+\}$/,
        `inputText must take a MAESTRO_ variable: ${m[1]}`,
      );
    }
    assert.doesNotMatch(text, /^\s*(env|EMAIL|PASSWORD):/m);
  });
}

test('idExists accepts real ids, templates and regular expressions and refuses invented ones', () => {
  const texts = sourceTexts();
  assert.ok(idExists('sign-in', texts));
  assert.ok(idExists('option-.*', texts));
  assert.ok(idExists('option-employed', texts));
  assert.ok(!idExists('no-such-test-id-anywhere', texts));
  assert.ok(!idExists('no-such-prefix-.*', texts));
});

test('the runner parses its arguments', () => {
  assert.deepEqual(parseArgs(['--', '--flow', '02', '--dry-run']).errors, []);
  assert.equal(parseArgs(['--flow', '02']).flow, '02');
  assert.ok(parseArgs(['--nope']).errors.length > 0);
  assert.ok(parseArgs(['--device']).errors.length > 0);
});

test('adb devices output: only ready devices count', () => {
  const text =
    'List of devices attached\nemulator-5554\tdevice\nR58M\toffline\nZX1\tunauthorized\n\n';
  assert.deepEqual(parseAdbDevices(text), ['emulator-5554']);
  assert.deepEqual(parseAdbDevices('List of devices attached\n\n'), []);
});

test('the runner says what is missing', () => {
  const none = missingPrerequisites({
    maestro: false,
    adb: false,
    devices: [],
    device: null,
    appInstalled: null,
    email: false,
    password: false,
    flows: 3,
    closed: ['bff (port 8080)'],
  });
  assert.equal(none.length, 5);
  assert.match(none[0], /Maestro is not installed/);
  const ready = missingPrerequisites({
    maestro: true,
    adb: true,
    devices: ['emulator-5554'],
    device: null,
    appInstalled: true,
    email: true,
    password: true,
    flows: 3,
    closed: [],
  });
  assert.deepEqual(ready, []);
  const many = missingPrerequisites({
    maestro: true,
    adb: true,
    devices: ['a', 'b'],
    device: null,
    appInstalled: null,
    email: true,
    password: true,
    flows: 3,
    closed: [],
  });
  assert.match(many[0], /--device/);
});

test('the maestro command carries no credential', () => {
  const args = maestroArgs({ flows: [], device: 'emulator-5554', all: true });
  assert.deepEqual(args.slice(0, 3), ['--device', 'emulator-5554', 'test']);
  assert.ok(!args.join(' ').match(/EMAIL|PASSWORD/));
});
