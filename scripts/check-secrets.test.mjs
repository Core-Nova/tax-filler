import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSecrets, findSecretsInDiff, isTestPath } from './check-secrets.mjs';

test('allows development defaults and placeholders', () => {
  const ok = [
    'POSTGRES_SUPERPASS=dev-postgres',
    'REDIS_PASSWORD=dev-redis',
    'password: ${DB_PASSWORD}',
    'apiKey: "<your key>"',
    'const token = null;',
    'secret = "changeme"',
    'POSTGRES_PASSWORD: ${POSTGRES_SUPERPASS:-dev-postgres}',
    "'redis-cli -a ${REDIS_PASSWORD:-dev-redis} --no-auth-warning ping'",
    'password: $NATS_PASSWORD_BFF',
    'password: $NATS_PASSWORD_DOCUMENT_SERVICE',
    'PASS="${SERVICE_DB_PASSWORD:-dev-service}"',
    'val token = newToken()',
    'val token = mailer.tokenFor(email)',
    'const secret = process.env.SESSION_SECRET;',
    "headers: { 'x-csrf-token': body.csrfToken },",
  ].join('\n');
  assert.deepEqual(findSecrets(ok), []);
});

test('flags real-looking secrets', () => {
  assert.equal(findSecrets('password = "Tr0ub4dor&3xyz"').length, 1);
  assert.equal(findSecrets('aws_key = AKIAABCDEFGHIJKLMNOP').length, 1);
  assert.equal(findSecrets('-----BEGIN RSA PRIVATE KEY-----').length, 1);
  assert.equal(findSecrets('STRIPE=sk_live_abcdefghijklmnop1234').length, 1);
  assert.equal(
    findSecrets('auth: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop').length >=
      1,
    true,
  );
});

test('reports the line number', () => {
  const hits = findSecrets('a=1\nb=2\nclient_secret: realSecretValue123');
  assert.equal(hits[0].line, 3);
});

// A one-line `git diff --unified=0` entry for `file` adding `line` at new-file line 5.
function addedIn(file, line) {
  return [
    `diff --git a/${file} b/${file}`,
    'index 1111111..2222222 100644',
    `--- a/${file}`,
    `+++ b/${file}`,
    '@@ -4,0 +5 @@',
    `+${line}`,
  ].join('\n');
}

test('diff check skips the assignment rule in test files', () => {
  const fake = "  token: 'access-for-c1',";
  assert.deepEqual(findSecretsInDiff(addedIn('apps/bff/test/app.test.ts', fake)), []);
  assert.deepEqual(
    findSecretsInDiff(addedIn('apps/bff/test/app.test.ts', "  token: 'access-mobile'")),
    [],
  );
});

test('diff check still flags the assignment rule outside test files', () => {
  const hits = findSecretsInDiff(addedIn('apps/bff/src/app.ts', "  token: 'access-mobile',"));
  assert.equal(hits.length, 1);
  assert.equal(hits[0].rule, 'password or secret assignment');
  assert.equal(hits[0].file, 'apps/bff/src/app.ts');
  assert.equal(hits[0].line, 5);
});

test('diff check flags AWS keys in test files', () => {
  const hits = findSecretsInDiff(
    addedIn('apps/bff/test/app.test.ts', "const key = 'AKIAABCDEFGHIJKLMNOP';"),
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0].rule, 'AWS access key id');
});

test('diff check ignores removed lines and file headers', () => {
  const diff = [
    'diff --git a/src/a.ts b/src/a.ts',
    '--- a/src/a.ts',
    '+++ b/src/a.ts',
    '@@ -1 +1 @@',
    "-token: 'old-secret-value'",
    "+token: 'new-value-here'",
  ].join('\n');
  // the removed line is not checked; the added one is in a source file, so it is flagged
  assert.equal(findSecretsInDiff(diff).length, 1);
});

test('isTestPath recognises the test layouts used in this repo', () => {
  for (const p of [
    'apps/bff/test/app.test.ts',
    'apps/client/src/app.spec.tsx',
    'libs/validation/src/test/kotlin/bg/x/IdentifiersTest.kt',
    'services/doc/tests/test_ocr.py',
    'services/doc/test_ocr.py',
  ]) {
    assert.equal(isTestPath(p), true, p);
  }
  for (const p of ['apps/bff/src/app.ts', 'services/doc/src/contest.py', 'libs/v/src/Main.kt']) {
    assert.equal(isTestPath(p), false, p);
  }
});
