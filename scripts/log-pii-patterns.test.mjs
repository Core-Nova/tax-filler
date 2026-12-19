// Y13: the personal-data patterns of the log pipeline (deploy/platform/monitoring/log-patterns.json) run over sample
// lines. The expressions are the ones Alloy gets (scripts/log-pii-patterns.mjs generates its stages from the same file).
// All values here are synthetic: invented dates and numbers, reserved example domains, a documented test IBAN.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isEgnLike } from './lib/log-audit.mjs';
import {
  ALLOY_FILE,
  check,
  loadConfig,
  logqlQueries,
  markerQuery,
  queryLoki,
  sumResult,
  maskLine,
  renderAlloy,
  toJs,
  validate,
} from './log-pii-patterns.mjs';

const config = loadConfig();
const patterns = config.patterns;
const kindsOf = (line) => maskLine(line, patterns).hits;
const WEIGHTS = [2, 4, 8, 5, 10, 9, 7, 3, 6];

/** A synthetic ЕГН: date and three-digit serial from the arguments, check digit computed (null when it would be 10). */
function syntheticEgn(year, month, day, serial) {
  const mm = year >= 2000 ? month + 40 : month;
  const base = `${String(year % 100).padStart(2, '0')}${String(mm).padStart(2, '0')}${String(day).padStart(2, '0')}${String(serial).padStart(3, '0')}`;
  const sum = [...base].reduce((acc, d, i) => acc + Number(d) * WEIGHTS[i], 0) % 11;
  return sum === 10 ? null : `${base}${sum}`;
}

const fakeJwt = `eyJ${'a'.repeat(12)}.eyJ${'b'.repeat(20)}.${'c'.repeat(16)}`;

test('the pattern file is valid: unique kinds, one capture group each, nothing that breaks Alloy', () => {
  assert.deepEqual(validate(config), []);
  assert.ok(patterns.length >= 7);
});

test('every kind is caught in a realistic log line and replaced', () => {
  const samples = {
    token: `request failed token=${fakeJwt} status=401`,
    bearer: 'header Authorization: Bearer abcDEF123456xyz.token_value',
    // test-quality: synthetic documentation IBAN with a valid checksum: the pattern under test must mask it
    iban: 'payment to BG80BNBG96611020345678 failed',
    // test-quality: synthetic invented address on a real-looking domain on purpose: the pattern under test must mask it
    email: 'reset mail to maria.petrova@gmail.com queued',
    'phone-intl': 'sms to +359 888 123 456 sent',
    egn: `taxpayer ${syntheticEgn(1985, 7, 14, 123)} not found`,
    'phone-bg': 'call back 0888 123 456 please',
  };
  assert.deepEqual(Object.keys(samples).sort(), patterns.map((p) => p.kind).sort());
  for (const [kind, line] of Object.entries(samples)) {
    const { line: masked, hits } = maskLine(line, patterns);
    assert.ok(hits.includes(kind), `${kind} not matched in: ${line}`);
    assert.notEqual(masked, line, kind);
    for (const secret of [
      fakeJwt,
      'abcDEF123456xyz.token_value',
      // test-quality: synthetic documentation IBAN with a valid checksum: the pattern under test must mask it
      'BG80BNBG96611020345678',
      // test-quality: synthetic invented address on a real-looking domain on purpose: the pattern under test must mask it
      'maria.petrova@gmail.com',
      '+359 888 123 456',
      '0888 123 456',
      syntheticEgn(1985, 7, 14, 123),
    ]) {
      assert.ok(!masked.includes(secret), `${kind}: ${secret.slice(0, 6)}... survived`);
    }
  }
});

test('masking keeps the rest of the line and the marker words of the Kotlin redactor', () => {
  const { line, hits } = maskLine(
    // test-quality: synthetic documentation IBAN with a valid checksum: the pattern under test must mask it
    'user=maria.petrova@gmail.com iban BG80BNBG96611020345678 done',
    patterns,
  );
  assert.equal(line, 'user=[email] iban [iban] done');
  assert.deepEqual(hits.sort(), ['email', 'iban']);
  assert.equal(maskLine(`Bearer ${'x'.repeat(20)}`, patterns).line, 'Bearer [token]');
  assert.equal(
    maskLine(`id ${syntheticEgn(1990, 1, 2, 5)} x`, patterns).line,
    'id [personal-number] x',
  );
});

test('lines without personal data pass untouched, including ids and timestamps', () => {
  const clean = [
    'GET /v1/filings/3f2b8c1e-5d4a-4e7b-9a10-0c1d2e3f4a5b 200 12ms',
    'request id 9f8e7d6c-1234-5678-9abc-def012345678 done',
    'ts=1766000000 exp=1799999999 duration=1234567ms',
    'epoch ms 1766000000123 and a 12-digit number 123456789012',
    'order 123456789 has 3 items, port 8080, build 2026.11.25',
    'already masked: [email] [iban] [personal-number] [token] Bearer [token]',
    'version 1.2.3-rc1 sha256:9b2c4d5e6f70',
    'user.deleted event for subject 8d1f9c52 consumed',
  ];
  for (const line of clean) assert.deepEqual(maskLine(line, patterns), { line, hits: [] }, line);
});

/** Synthetic ЕГН of every year from 1920 to 2026, several months, days and serials; only those with a valid check digit. */
function* syntheticEgns() {
  const dates = [];
  for (let year = 1920; year <= 2026; year += 1) {
    for (let month = 1; month <= 12; month += 1) dates.push([year, month]);
  }
  const rest = [];
  for (const day of [1, 9, 15, 28, 31])
    for (const serial of [0, 17, 250, 999]) rest.push([day, serial]);
  for (const [year, month] of dates) {
    for (const [day, serial] of rest) {
      const egn = syntheticEgn(year, month, day, serial);
      if (egn && isEgnLike(egn)) yield egn;
    }
  }
}

/** Deterministic pseudo-random ten-digit strings. */
function* tenDigitNumbers(count) {
  let state = 12345;
  for (let i = 0; i < count; i += 1) {
    state = (state * 1103515245 + 12345) % 2147483648;
    yield String(state % 10000000000).padStart(10, '0');
  }
}

/** True when the ЕГН is of a person born before 1920 (month 01-12 with year 00-19) or before 1900 (month 21-32). */
function bornBefore1920(n) {
  const month = Number(n.slice(2, 4));
  return (month <= 12 && Number(n.slice(0, 2)) < 20) || (month >= 21 && month <= 32);
}

test('every well-formed ЕГН born 1920 or later is matched; the Kotlin-side check agrees on what a valid one is', () => {
  let tried = 0;
  for (const egn of syntheticEgns()) {
    tried += 1;
    assert.deepEqual(kindsOf(`value ${egn} end`), ['egn'], egn);
  }
  assert.ok(tried > 3000, `only ${tried} samples`);
});

test('what the log audit calls an ЕГН (valid check digit) is always caught when the person is born 1920 or later', () => {
  let valid = 0;
  for (const n of tenDigitNumbers(200000)) {
    if (!isEgnLike(n)) continue;
    valid += 1;
    if (!bornBefore1920(n))
      assert.ok(kindsOf(n).includes('egn'), `${n.slice(0, 2)}.. valid but not matched`);
  }
  assert.ok(valid > 1000);
});

test('epoch seconds of today and the next years do not look like an ЕГН', () => {
  for (const ts of [1766000000, 1780000000, 1799999999, 1850000000, 1900000000, 1950000000]) {
    assert.deepEqual(kindsOf(`ts=${ts}`), [], String(ts));
  }
});

test('the Alloy config holds exactly the expressions of the pattern file, in order, with one counter per kind', () => {
  const alloy = readFileSync(ALLOY_FILE, 'utf8');
  assert.equal(alloy, renderAlloy(config), 'run pnpm logging:gen');
  let from = 0;
  for (const p of patterns) {
    const at = alloy.indexOf(`expression = \`${p.regex}\``, from);
    assert.ok(at >= from, `${p.kind}: expression missing or out of order`);
    from = at;
    assert.ok(
      alloy.includes(`name        = "pii_masked_${p.kind.replace(/-/g, '_')}_total"`),
      p.kind,
    );
    assert.ok(alloy.includes(`replace    = "${p.replace}"`), p.kind);
  }
  assert.equal((alloy.match(/stage\.match \{/g) ?? []).length, patterns.length);
  assert.ok(alloy.includes(`regex         = "${config.namespaces}"`), 'namespace filter');
  assert.deepEqual(check(), []);
});

test('the pipeline reads only the taxfiller namespaces and never reaches the monitoring namespace', () => {
  const re = new RegExp(`^(${config.namespaces})$`);
  for (const ns of [
    'taxfiller',
    'taxfiller-data',
    'taxfiller-dev',
    'taxfiller-prod-data',
    'taxfiller-staging',
  ]) {
    assert.match(ns, re);
  }
  for (const ns of [
    'monitoring',
    'kube-system',
    'gitea',
    'argocd',
    'taxfiller-other',
    'xtaxfiller',
  ]) {
    assert.doesNotMatch(ns, re);
  }
});

test('the LogQL queries of the runbook use the same expressions', () => {
  const queries = logqlQueries(config);
  assert.equal(queries.length, patterns.length);
  for (const [i, q] of queries.entries()) {
    assert.ok(q.query.includes(`\`${patterns[i].regex}\``), q.kind);
    assert.match(q.query, /^sum\(count_over_time\(\{namespace=~"taxfiller/);
  }
});

test('the JavaScript form of an expression keeps the case-insensitive flag', () => {
  assert.equal(toJs('(?i)abc').flags, 'gi');
  assert.equal(toJs('abc').flags, 'g');
});

test('the marker query lists the replacement words of the Kotlin redactor and of this pipeline', () => {
  const q = markerQuery(config);
  for (const word of ['email', 'iban', 'personal-number', 'token', 'phone'])
    assert.ok(q.includes(word), word);
});

/** A stand-in for fetch: three stored lines match the token pattern, nothing else matches. */
async function fakeLoki(url) {
  const hit = decodeURIComponent(url).includes('eyJ');
  const result = hit ? [{ metric: {}, value: [1766000000, '3'] }] : [];
  return { ok: true, status: 200, json: async () => ({ data: { result } }) };
}

test('queryLoki sums the instant-query result per pattern and reports counts only', async () => {
  const out = await queryLoki('http://localhost:3100/', logqlQueries(config), fakeLoki);
  assert.equal(out.length, patterns.length);
  assert.deepEqual(
    out.find((r) => r.kind === 'token'),
    { kind: 'token', count: 3 },
  );
  assert.equal(out.filter((r) => r.count > 0).length, 1);
  assert.equal(sumResult({ data: { result: [] } }), 0);
  await assert.rejects(
    queryLoki('http://x', logqlQueries(config), async () => ({ ok: false, status: 500 })),
    /500/,
  );
});
