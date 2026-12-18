import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  cookieProblems,
  essentialCookieNames,
  failureMessage,
  isFirstParty,
  isListedCookie,
  offendingRequests,
  parseCookieRegistry,
  unexpectedKeys,
} from './privacy-checks.ts';

const ORIGINS = ['http://localhost:8082', 'http://localhost:8080', 'http://localhost:8081'];

const YAML = `cookies:
  - id: bff-session
    names: ['__Host-tf_session', 'tf_session']
    category: essential
    purpose:
      en: Keeps you signed in.
  - id: analytics-x
    names: ["_ga*"]
    category: analytics
  - id: identity
    names: ['identity_session']
    category: essential
`;

test('first-party origins, data: and blob: pass; other hosts and other ports fail', () => {
  assert.ok(isFirstParty('http://localhost:8082/documents?x=1', ORIGINS));
  assert.ok(isFirstParty('http://localhost:8081/login', ORIGINS));
  assert.ok(isFirstParty('data:image/png;base64,AAAA', ORIGINS));
  assert.ok(isFirstParty('blob:http://localhost:8082/abc', ORIGINS));
  assert.ok(!isFirstParty('https://fonts.googleapis.com/css', ORIGINS));
  assert.ok(!isFirstParty('http://localhost:9999/x', ORIGINS));
  assert.ok(!isFirstParty('https://localhost:8082/x', ORIGINS));
  assert.ok(!isFirstParty('not an address', ORIGINS));
});

test('offending requests are listed once, without query string or fragment', () => {
  const bad = offendingRequests(
    [
      'http://localhost:8082/a',
      'https://cdn.example.test/lib.js?token=secret#frag',
      'https://cdn.example.test/lib.js?token=other',
    ],
    ORIGINS,
  );
  assert.deepEqual(bad, ['https://cdn.example.test/lib.js']);
});

test('the registry gives the essential names only', () => {
  const entries = parseCookieRegistry(YAML);
  assert.equal(entries.length, 3);
  assert.deepEqual(essentialCookieNames(entries), [
    '__Host-tf_session',
    'tf_session',
    'identity_session',
  ]);
});

test('a cookie name matches exactly, with a wildcard suffix, and across the __Host- prefix', () => {
  assert.ok(isListedCookie('tf_session', ['tf_session']));
  assert.ok(isListedCookie('__Host-tf_session', ['tf_session']));
  assert.ok(isListedCookie('tf_session', ['__Host-tf_session']));
  assert.ok(isListedCookie('tf_x_1', ['tf_x_*']));
  assert.ok(!isListedCookie('_ga', ['tf_session']));
  assert.ok(!isListedCookie('tf_session_extra', ['tf_session']));
});

test('cookie problems name the cookie and the reason, never a value', () => {
  const essential = essentialCookieNames(parseCookieRegistry(YAML));
  assert.deepEqual(
    cookieProblems(
      [
        { name: 'tf_session', domain: 'localhost' },
        { name: 'identity_session', domain: '.localhost' },
      ],
      essential,
      ['localhost'],
    ),
    [],
  );
  const problems = cookieProblems(
    [
      { name: '_ga', domain: 'localhost' },
      { name: 'tf_session', domain: '.ads.example.test' },
    ],
    essential,
    ['localhost'],
  );
  assert.equal(problems.length, 2);
  assert.match(problems[0]!, /^_ga \(localhost\): not an essential cookie/);
  assert.match(problems[1]!, /not first-party/);
});

test('storage keys outside the allow list are returned; the failure text lists them', () => {
  assert.deepEqual(unexpectedKeys(['tf.theme.mode', 'tf_cookie_consent'], ['tf.theme.mode']), [
    'tf_cookie_consent',
  ]);
  assert.equal(failureMessage('bad', '/x', ['a', 'b']), 'bad on /x:\n  a\n  b');
});
