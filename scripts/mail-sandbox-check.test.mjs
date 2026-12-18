import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  domainOf,
  evaluateMessage,
  isReservedTestAddress,
  newToken,
  parseAuthenticationResults,
  parseHeaders,
  readConfig,
  relaxedAligned,
  run,
} from './mail-sandbox-check.mjs';

const GOOD = [
  'Authentication-Results: mx.sandbox.test;',
  '  spf=pass smtp.mailfrom=bounce.mail.example.org;',
  '  dkim=pass header.d=mail.example.org header.s=s1;',
  '  dmarc=pass header.from=mail.example.org',
  'From: Tax Filler <no-reply@mail.example.org>',
  'Subject: mailcheck-x',
  '',
  'body',
].join('\r\n');

test('only reserved test domains are accepted as recipients', () => {
  assert.equal(isReservedTestAddress('inbox@sandbox.test'), true);
  assert.equal(isReservedTestAddress('a@example.com'), true);
  assert.equal(isReservedTestAddress('a@mail.example.org'), true);
  // test-quality: synthetic made-up address that only proves the check refuses non-test domains
  assert.equal(isReservedTestAddress('a@gmail.com'), false);
  // test-quality: synthetic made-up address that only proves the check refuses non-test domains
  assert.equal(isReservedTestAddress('a@notexample.com'), false);
  assert.equal(isReservedTestAddress('no-at-sign'), false);
});

test('headers are unfolded and domains extracted', () => {
  const h = parseHeaders(GOOD);
  assert.match(h[0][1], /spf=pass smtp.mailfrom=bounce.mail.example.org; dkim=pass/);
  assert.equal(domainOf('Tax Filler <no-reply@Mail.Example.org>'), 'mail.example.org');
  assert.equal(domainOf('garbage'), null);
});

test('Authentication-Results is parsed into the three methods', () => {
  const a = parseAuthenticationResults(
    'mx.sandbox.test; spf=fail smtp.mailfrom=x.example.org; dkim=pass header.d=a.example.org; dmarc=fail (p=NONE) header.from=a.example.org',
  );
  assert.equal(a.authserv, 'mx.sandbox.test');
  assert.equal(a.spf.result, 'fail');
  assert.equal(a.dkim.props['header.d'], 'a.example.org');
  assert.equal(a.dmarc.result, 'fail');
  assert.equal(parseAuthenticationResults('mx.sandbox.test; none').dkim.result, 'none');
});

test('relaxed alignment accepts subdomains in both directions, not siblings', () => {
  assert.equal(relaxedAligned('bounce.mail.example.org', 'mail.example.org'), true);
  assert.equal(relaxedAligned('example.org', 'mail.example.org'), true);
  assert.equal(relaxedAligned('other.example.org', 'mail.example.org'), false);
  assert.equal(relaxedAligned(undefined, 'mail.example.org'), false);
});

test('a fully passing, aligned message is ok', () => {
  const r = evaluateMessage(GOOD, { expectedFromDomain: 'mail.example.org' });
  assert.equal(r.ok, true, r.problems.join());
  assert.equal(r.summary.dmarc, 'pass');
});

test('failures and misalignment are named', () => {
  const bad = GOOD.replace('spf=pass', 'spf=softfail').replace(
    'header.d=mail.example.org',
    'header.d=esp.example.net',
  );
  const r = evaluateMessage(bad, { expectedFromDomain: 'mail.example.org' });
  assert.equal(r.ok, false);
  assert.ok(r.problems.includes('spf=softfail'));
  assert.ok(r.problems.some((p) => p.startsWith('dkim domain esp.example.net is not aligned')));
  // test-quality: synthetic made-up address that only proves the check refuses non-test domains
  assert.equal(evaluateMessage('From: a@b.test\r\n\r\nx').ok, false);
  assert.equal(evaluateMessage(GOOD, { expectedFromDomain: 'other.example.org' }).ok, false);
});

test('configuration: missing keys and non-test recipients are refused', () => {
  assert.deepEqual(readConfig({}).missing.length, 4);
  const env = {
    MAIL_CHECK_TRIGGER_URL: 'http://n/x',
    MAIL_CHECK_TRIGGER_TOKEN: 't',
    MAIL_CHECK_INBOX_URL: 'http://i/m',
    // test-quality: synthetic made-up address that only proves the check refuses non-test domains
    MAIL_CHECK_RECIPIENT: 'real@gmail.com',
  };
  assert.match(readConfig(env).missing[0], /reserved test domain/);
  assert.equal(
    readConfig({ ...env, MAIL_CHECK_RECIPIENT: 'in@sandbox.test' }).config.timeoutMs,
    300000,
  );
});

test('token is unique per id and carries no personal data', () => {
  assert.match(
    newToken(new Date('2026-12-18T00:00:00Z'), 'abcdef12-0000'),
    /^mailcheck-2026-12-18-abcdef12$/,
  );
});

const fakeFetch = (triggerOk, raw) => async (url) =>
  url.startsWith('http://n/')
    ? { ok: triggerOk, status: triggerOk ? 202 : 503 }
    : { ok: true, json: async () => ({ messages: raw ? [{ raw }] : [] }) };

function makeClock() {
  let t = 0;
  return () => (t += 400);
}

async function noSleep() {}

test('run: pass, authentication failure, trigger error and timeout map to exit codes', async () => {
  const env = {
    MAIL_CHECK_TRIGGER_URL: 'http://n/x',
    MAIL_CHECK_TRIGGER_TOKEN: 't',
    MAIL_CHECK_INBOX_URL: 'http://i/m',
    MAIL_CHECK_RECIPIENT: 'in@sandbox.test',
    MAIL_CHECK_TIMEOUT_SECONDS: '1',
    MAIL_CHECK_POLL_SECONDS: '0',
  };
  const mk = fakeFetch;
  let clock = makeClock();
  assert.equal((await run(env, mk(true, GOOD), noSleep, clock)).code, 0);
  assert.equal(
    (await run(env, mk(true, GOOD.replace('dmarc=pass', 'dmarc=fail')), noSleep, clock)).code,
    1,
  );
  assert.equal((await run(env, mk(false, GOOD), noSleep, clock)).code, 2);
  clock = makeClock();
  assert.equal((await run(env, mk(true, null), noSleep, clock)).code, 2);
  assert.equal((await run({}, mk(true, GOOD))).code, 3);
});
