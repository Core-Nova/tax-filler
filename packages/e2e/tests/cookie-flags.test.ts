/* eslint-disable @typescript-eslint/no-floating-promises -- node:test registers the tests, there is nothing to await */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  allCookieProblems,
  cookieFlagProblems,
  describeCookies,
  fromBrowserCookie,
  plainFormsOfHostCookies,
  isDeclaredName,
  parseSetCookie,
} from './cookie-flags.ts';
import type { CookieObservation } from './cookie-flags.ts';

const DECLARED = [
  '__Host-tf_session',
  'tf_session',
  'tf_login',
  'identity_session',
  '__Host-identity',
  'ext_*',
];
const ENTRIES = [
  { names: ['__Host-tf_session', 'tf_session'] },
  { names: ['tf_login'] },
  { names: ['identity_session', '__Host-identity'] },
];
const PLAIN = plainFormsOfHostCookies(ENTRIES);
const HTTPS = { declared: DECLARED, plainForms: PLAIN, httpsRulesApply: true };
const HTTP = { declared: DECLARED, plainForms: PLAIN, httpsRulesApply: false };

function header(h: string): CookieObservation {
  const seen = parseSetCookie(h, '/x');
  if (!seen) throw new Error('header without a name');
  return seen;
}

test('parseSetCookie reads the flags and never keeps the value', () => {
  const c = header('__Host-tf_session=abc123; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60');
  assert.equal(c.name, '__Host-tf_session');
  assert.deepEqual(
    [c.httpOnly, c.secure, c.sameSite, c.path, c.domain],
    [true, true, 'Lax', '/', undefined],
  );
  assert.ok(!JSON.stringify(c).includes('abc123'));
  assert.equal(parseSetCookie('=x; Path=/', '/x'), null);
  assert.equal(header('a=1; samesite=strict; DOMAIN=example.test').domain, 'example.test');
});

test('a fully conforming __Host- session cookie passes on https', () => {
  const ok = header('__Host-tf_session=v; Path=/; HttpOnly; Secure; SameSite=Lax');
  assert.deepEqual(cookieFlagProblems(ok, HTTPS), []);
});

test('the plain forms pass on http, and the https-only rules are not applied there', () => {
  const ok = header('tf_session=v; Path=/; HttpOnly; SameSite=Lax');
  assert.deepEqual(cookieFlagProblems(ok, HTTP), []);
  assert.equal(cookieFlagProblems(ok, HTTPS).length, 2); // not Secure, and declared with a __Host- form
});

test('HttpOnly is required, with no exemption in the platform', () => {
  const p = cookieFlagProblems(header('tf_login=v; Path=/api/v1/auth; Secure; SameSite=Lax'), HTTP);
  assert.deepEqual(p, ['tf_login (/x): not HttpOnly']);
});

test('SameSite must be present and Lax or Strict', () => {
  for (const [attr, shown] of [
    ['; SameSite=None', 'None'],
    ['', 'missing'],
  ] as const) {
    const p = cookieFlagProblems(header(`tf_login=v; HttpOnly; Secure${attr}`), HTTP);
    assert.equal(p.length, 1);
    assert.match(p[0] ?? '', new RegExp(`SameSite is ${shown}`));
  }
  assert.deepEqual(cookieFlagProblems(header('tf_login=v; HttpOnly; SameSite=Strict'), HTTP), []);
});

test('on https every cookie must be Secure', () => {
  const p = cookieFlagProblems(header('tf_login=v; Path=/; HttpOnly; SameSite=Lax'), HTTPS);
  assert.deepEqual(p, ['tf_login (/x): not Secure on an https address']);
});

test('a __Host- cookie needs Secure, Path=/ and no Domain', () => {
  const noSecure = header('__Host-identity=v; Path=/; HttpOnly; SameSite=Lax');
  assert.match(cookieFlagProblems(noSecure, HTTP).join(), /must be Secure/);
  const badPath = header('__Host-identity=v; Path=/app; HttpOnly; Secure; SameSite=Lax');
  assert.match(cookieFlagProblems(badPath, HTTPS).join(), /Path=\/ \(has \/app\)/);
  const noPath = header('__Host-identity=v; HttpOnly; Secure; SameSite=Lax');
  assert.match(cookieFlagProblems(noPath, HTTPS).join(), /has none/);
  const domain = header(
    '__Host-identity=v; Path=/; Domain=example.test; HttpOnly; Secure; SameSite=Lax',
  );
  assert.match(cookieFlagProblems(domain, HTTPS).join(), /no Domain/);
});

test('a browser cookie: a leading dot in its domain breaks the __Host- rule, a plain host does not', () => {
  const base = {
    name: '__Host-tf_session',
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
  };
  assert.deepEqual(
    cookieFlagProblems(fromBrowserCookie({ ...base, domain: 'taxfiller.localhost' }), HTTPS),
    [],
  );
  assert.match(
    cookieFlagProblems(
      fromBrowserCookie({ ...base, domain: '.taxfiller.localhost' }),
      HTTPS,
    ).join(),
    /no Domain/,
  );
});

test('a name outside the declared list fails, also with a __Host- prefix added to a plain declared name', () => {
  assert.match(
    cookieFlagProblems(header('_ga=v; HttpOnly; SameSite=Lax'), HTTP).join(),
    /not a cookie declared/,
  );
  assert.match(
    cookieFlagProblems(
      header('__Host-tf_login=v; Path=/; HttpOnly; Secure; SameSite=Lax'),
      HTTPS,
    ).join(),
    /not a cookie declared/,
  );
  assert.equal(isDeclaredName('ext_anything', DECLARED), true);
  assert.equal(isDeclaredName('ext', DECLARED), false);
});

test('plainFormsOfHostCookies lists the plain names of entries that have a __Host- name, whatever the pair is called', () => {
  assert.deepEqual(PLAIN, ['tf_session', 'identity_session']);
  assert.match(
    cookieFlagProblems(
      header('identity_session=v; Path=/; HttpOnly; Secure; SameSite=Lax'),
      HTTPS,
    ).join(),
    /__Host- form/,
  );
});

test('allCookieProblems lists a repeated problem once; describeCookies shows flags and no value', () => {
  const c = header('tf_login=secretvalue; Path=/');
  assert.equal(allCookieProblems([c, c], HTTP).length, 2); // not HttpOnly, SameSite missing
  assert.ok(!describeCookies([c]).includes('secretvalue'));
  assert.match(
    describeCookies([c]),
    /^tf_login\[httpOnly=false,secure=false,sameSite=missing,path=\/\]$/,
  );
});
