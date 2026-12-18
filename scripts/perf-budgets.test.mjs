import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { groupThresholds, thresholdsFor, validateBudgets } from '../perf/lib/budgets.js';
import { assertOwnedTarget, assertSyntheticEmail, hostOf, listOf } from '../perf/lib/guard.js';
import { base32Decode, codeFromMac, counterBytes, stepAt } from '../perf/lib/totp.js';

const table = JSON.parse(readFileSync(new URL('../perf/budgets.json', import.meta.url), 'utf8'));

test('a group with p95, p99 and errors becomes three thresholds', () => {
  assert.deepEqual(groupThresholds('x', { p95: 400, p99: 1000, errors: 0.01 }), {
    'http_req_duration{ep:x}': ['p(95)<400', 'p(99)<1000'],
    'http_req_failed{ep:x}': ['rate<0.01'],
  });
});

test('a group without errors states no failure threshold', () => {
  assert.deepEqual(Object.keys(groupThresholds('x', { p95: 1 })), ['http_req_duration{ep:x}']);
});

test('a journey gets its groups plus the global thresholds, which can be left out', () => {
  const b = {
    groups: { a: { p95: 5 } },
    journeys: { j: { groups: ['a'] } },
    global: { checksOk: 0.99, rateLimited: 0 },
  };
  assert.deepEqual(thresholdsFor(b, 'j'), {
    'http_req_duration{ep:a}': ['p(95)<5'],
    checks: ['rate>0.99'],
    rate_limited: ['count==0'],
  });
  assert.equal(thresholdsFor(b, 'j', false).checks, undefined);
  assert.throws(() => thresholdsFor(b, 'nope'), /no journey/);
});

test('a malformed table is refused', () => {
  assert.throws(() => validateBudgets({ groups: { a: { p95: 0 } }, journeys: {} }), /p95/);
  assert.throws(() => validateBudgets({ groups: { a: { p95: 9, p99: 5 } }, journeys: {} }), /p99/);
  assert.throws(
    () => validateBudgets({ groups: { a: { p95: 9, errors: 2 } }, journeys: {} }),
    /errors/,
  );
  assert.throws(
    () => validateBudgets({ groups: { a: { p95: 9 } }, journeys: { j: { groups: ['b'] } } }),
    /unknown group b/,
  );
});

test('the real table is valid and every journey yields thresholds', () => {
  validateBudgets(table);
  for (const j of ['peak', 'firm-day', 'portal', 'firm-search']) {
    assert.ok(Object.keys(thresholdsFor(table, j)).length > 2, j);
  }
});

test('the budgets of the peak journey are unchanged from Q08 (p95 400 ms, sign-in 1500 ms)', () => {
  const t = thresholdsFor(table, 'peak');
  assert.deepEqual(t['http_req_duration{ep:signin}'], ['p(95)<1500']);
  assert.deepEqual(t['http_req_duration{ep:review}'], ['p(95)<400']);
});

test('every budgeted group is tagged by some script, and every tag has a budget', () => {
  const dir = new URL('../perf/', import.meta.url);
  const files = [dir, new URL('lib/', dir)].flatMap((d) =>
    readdirSync(d)
      .filter((f) => f.endsWith('.js') && f !== 'budgets.js')
      .map((f) => readFileSync(new URL(f, d), 'utf8')),
  );
  const source = files.join('\n');
  for (const g of Object.keys(table.groups)) {
    assert.ok(source.includes(`'${g}'`), `no script uses the group ${g}`);
  }
  for (const m of source.matchAll(
    /ep: '([a-z-]+)'|, '((?:firm|portal)-[a-z-]+)'|ep: '([a-z-]+)'/g,
  )) {
    const tag = m[1] || m[2] || m[3];
    if (table.journeys[tag] || tag === 'setup') continue; // a journey name or the unbudgeted setup()
    assert.ok(table.groups[tag], `tag ${tag} has no budget in budgets.json`);
  }
});

test('hostOf reads the host without port, path or case', () => {
  assert.equal(hostOf('http://LocalHost:8080/x'), 'localhost');
  assert.equal(hostOf('https://[::1]:8443'), '[::1]');
  assert.throws(() => hostOf('ftp://x'), /not an http/);
});

test('only local or named hosts are allowed as a target', () => {
  for (const u of [
    'http://localhost:8080',
    'http://127.0.0.1',
    'https://taxfiller.localhost',
    'https://x.test',
  ]) {
    assert.doesNotThrow(() => assertOwnedTarget(u, ''), u);
  }
  assert.throws(() => assertOwnedTarget('https://app.example.com', ''), /not a local stack/);
  assert.throws(
    () => assertOwnedTarget('https://app.example.com', 'other.example.com'),
    /not a local stack/,
  );
  assert.equal(
    assertOwnedTarget('https://stage.example.com', 'a.com, STAGE.example.com'),
    'stage.example.com',
  );
});

test('only reserved test domains are accepted as account addresses', () => {
  assert.doesNotThrow(() => assertSyntheticEmail('load-1@example.test'));
  assert.doesNotThrow(() => assertSyntheticEmail('a@firm.example.com'));
  // test-quality: synthetic made-up address that only proves the guard refuses non-test domains
  assert.throws(() => assertSyntheticEmail('someone@gmail.com'), /reserved test domain/);
  assert.throws(() => assertSyntheticEmail(''), /reserved/);
});

test('listOf trims and drops empty entries', () => {
  assert.deepEqual(listOf(' a, b ,,c '), ['a', 'b', 'c']);
  assert.deepEqual(listOf(undefined), []);
});

test('TOTP pieces follow RFC 6238 (SHA-1, 8-digit vector truncated to 6, time 59 s)', () => {
  assert.deepEqual(base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'), [
    ...Buffer.from('12345678901234567890'),
  ]);
  assert.deepEqual(counterBytes(1), [0, 0, 0, 0, 0, 0, 0, 1]);
  assert.equal(stepAt(59_000), 1);
  // HMAC-SHA1 of the RFC secret at step 1, from the RFC 4226/6238 test vectors: 94287082 -> last six 287082
  const mac = Buffer.from('75a48a19d4cbe100644e8ac1397eea747a2d33ab', 'hex');
  assert.equal(codeFromMac([...mac]), '287082');
});
