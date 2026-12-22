import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  HEALTH,
  failureMessage,
  installStale,
  majorOf,
  parseArgs,
  prerequisiteReport,
  waitForHealth,
} from './stack-smoke.mjs';

test('parseArgs: the separator pnpm passes through is ignored', () => {
  assert.equal(parseArgs(['--', '--keep']).options.keep, true);
});

test('parseArgs: defaults, flags and a timeout', () => {
  assert.deepEqual(parseArgs([]).options, {
    keep: false,
    skipInstall: false,
    noBuild: false,
    timeoutSec: 900,
  });
  const o = parseArgs(['--keep', '--skip-install', '--no-build', '--timeout', '60']).options;
  assert.deepEqual(o, { keep: true, skipInstall: true, noBuild: true, timeoutSec: 60 });
});

test('parseArgs: unknown option and bad timeout are errors', () => {
  assert.match(parseArgs(['--nope']).error, /unknown option --nope/);
  assert.match(parseArgs(['--timeout', 'x']).error, /--timeout needs/);
  assert.match(parseArgs(['--timeout']).error, /--timeout needs/);
});

test('installStale: missing, no marker, older and newer', () => {
  assert.equal(installStale({ nodeModules: false, installedLock: 5, lock: 1 }), true);
  assert.equal(installStale({ nodeModules: true, installedLock: null, lock: 1 }), true);
  assert.equal(installStale({ nodeModules: true, installedLock: 5, lock: 9 }), true);
  assert.equal(installStale({ nodeModules: true, installedLock: 9, lock: 5 }), false);
});

test('majorOf reads version output', () => {
  assert.equal(majorOf('v22.20.0'), 22);
  assert.equal(majorOf('21'), 21);
  assert.ok(Number.isNaN(majorOf('nothing')));
});

test('prerequisiteReport names what is missing and how to fix it', () => {
  const r = prerequisiteReport(
    [
      { name: 'node', ok: true, detail: 'v22' },
      { name: 'uv', ok: false, detail: 'not found' },
    ],
    'mac',
  );
  assert.equal(r.ok, false);
  assert.match(r.lines.join('\n'), /MISSING uv: not found/);
  assert.match(r.lines.join('\n'), /fix: brew install uv/);
  assert.equal(prerequisiteReport([{ name: 'node', ok: true, detail: 'v22' }]).ok, true);
});

function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms) => void (t += ms) };
}

test('waitForHealth: everything comes up, one service late', async () => {
  const c = clock();
  const seen = [];
  const checks = [
    { name: 'a', url: 'http://a' },
    { name: 'b', url: 'http://b' },
  ];
  const r = await waitForHealth({
    checks,
    ...c,
    timeoutMs: 60_000,
    fetchFn: async (u) => ({ ok: u === 'http://a' || c.now() >= 6000 }),
    onUp: (x) => seen.push(x.name),
  });
  assert.equal(r.ok, true);
  assert.deepEqual(seen, ['a', 'b']);
});

test('waitForHealth: names the one that never came up (fetch rejects or non-2xx)', async () => {
  const c = clock();
  const checks = [
    { name: 'a', url: 'http://a' },
    { name: 'b', url: 'http://b' },
    { name: 'c', url: 'http://c' },
  ];
  const r = await waitForHealth({
    checks,
    ...c,
    timeoutMs: 10_000,
    fetchFn: async (u) => {
      if (u === 'http://b') throw new Error('ECONNREFUSED');
      return { ok: u === 'http://a' };
    },
  });
  assert.equal(r.ok, false);
  assert.deepEqual(r.pending, ['b', 'c']);
  assert.ok(r.elapsedMs >= 10_000);
  assert.equal(failureMessage(r, 10_000), 'b, c did not answer its health check within 10 s');
});

test('waitForHealth: stops early when the stack exited', async () => {
  const c = clock();
  const r = await waitForHealth({
    checks: [{ name: 'a', url: 'http://a' }],
    ...c,
    timeoutMs: 600_000,
    fetchFn: async () => ({ ok: false }),
    aborted: () => true,
  });
  assert.equal(r.aborted, true);
  assert.equal(c.now(), 0);
  assert.match(failureMessage(r, 1), /exited before a came up/);
});

test('HEALTH covers the BFF, identity and the web app', () => {
  const names = HEALTH.map((h) => h.name);
  for (const n of ['bff', 'identity', 'web']) assert.ok(names.includes(n));
  assert.equal(HEALTH.find((h) => h.name === 'web').port, 8082);
});
