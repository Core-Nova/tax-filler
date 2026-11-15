import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSecrets } from './check-secrets.mjs';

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
