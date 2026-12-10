import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { codeCookies, compare, inject, readRegistry, render, table } from './legal-cookies.mjs';

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'legal-cookies-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
}

const CONFIG = `export function sessionCookieName(config: Config): string {
  return config.COOKIE_SECURE ? '__Host-tf_session' : 'tf_session';
}
`;
const APP = `const LOGIN_COOKIE = 'tf_login';
const cookieName = sessionCookieName(config);
reply.setCookie(LOGIN_COOKIE, state, {});
reply.setCookie(cookieName, id, cookieOptions);
`;
const YML = `server:
  servlet:
    session:
      cookie:
        # comment
        name: \${IDENTITY_COOKIE_NAME:identity_session}
`;
const FILES = {
  'apps/bff/src/config.ts': CONFIG,
  'apps/bff/src/app.ts': APP,
  'services/identity-service/src/main/resources/application.yml': YML,
};
const entry = (id, names) => ({
  id,
  names,
  category: 'essential',
  purpose: { bg: 'б', en: 'e' },
  lifetime: { bg: 'б', en: 'e' },
  path: '/',
  httpOnly: true,
  secure: 'tls',
  sameSite: 'Lax',
});

test('reads the names of every setCookie call and the identity session cookie', () => {
  const root = repo(FILES);
  try {
    const { cookies, problems } = codeCookies(root);
    assert.deepEqual(problems, []);
    assert.deepEqual(cookies.map((c) => c.name).sort(), [
      '__Host-tf_session',
      'identity_session',
      'tf_login',
      'tf_session',
    ]);
  } finally {
    rmSync(root, { recursive: true });
  }
});

test('a cookie set in code and missing from the registry fails', () => {
  const root = repo(FILES);
  try {
    const registry = [entry('a', ['__Host-tf_session', 'tf_session']), entry('b', ['tf_login'])];
    const { problems } = compare(registry, codeCookies(root));
    assert.equal(problems.length, 1);
    assert.match(problems[0], /identity_session .* missing/);
  } finally {
    rmSync(root, { recursive: true });
  }
});

test('a complete registry passes; an entry no code sets only warns', () => {
  const root = repo(FILES);
  try {
    const registry = [
      entry('a', ['__Host-tf_session', 'tf_session']),
      entry('b', ['tf_login']),
      entry('c', ['identity_session', '__Host-identity']),
      entry('d', ['gone']),
    ];
    const { problems, warnings } = compare(registry, codeCookies(root));
    assert.deepEqual(problems, []);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /^d:/);
  } finally {
    rmSync(root, { recursive: true });
  }
});

test('a setCookie call with a name it cannot resolve, and cookie code in Kotlin, are problems', () => {
  const root = repo({
    ...FILES,
    'apps/bff/src/extra.ts': 'reply.setCookie(someName(), 1);\n',
    'services/identity-service/src/main/kotlin/A.kt': 'response.addCookie(c)\n',
  });
  try {
    const { problems } = codeCookies(root);
    assert.equal(problems.length, 2);
    assert.match(problems.join('\n'), /cannot be resolved/);
    assert.match(problems.join('\n'), /sets a cookie in code/);
  } finally {
    rmSync(root, { recursive: true });
  }
});

test('the repository registry covers the cookies the real code sets', () => {
  const { problems } = compare(readRegistry(), codeCookies());
  assert.deepEqual(problems, []);
});

test('table pads columns and escapes pipes; inject replaces only the generated block', () => {
  assert.equal(
    table(['a', 'bb'], [['x|y', 'z']]),
    '| a    | bb  |\n| ---- | --- |\n| x\\|y | z   |',
  );
  const block = render([entry('a', ['n'])], 'en');
  const text = 'before\n<!-- cookies:start old -->\nold\n<!-- cookies:end -->\nafter\n';
  const out = inject(text, block);
  assert.ok(out.startsWith('before\n') && out.endsWith('\nafter\n'));
  assert.ok(out.includes('`n`') && !out.includes('old'));
  assert.equal(inject('no markers', block), null);
});
