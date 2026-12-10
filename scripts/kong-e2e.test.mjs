// Gateway test against a real Kong (E06). Needs the Linux host (see CLAUDE.md, Environment); skipped unless KONG_E2E=1.
//   pnpm gateway:e2e
// Starts stub upstreams and Kong from compose (profile gateway) with a config that holds a freshly generated test
// key, then checks over HTTP: only the public upstreams are reachable, bearer tokens are verified at the edge
// (expired, wrong audience, wrong key, alg=none, tampered are refused), cookie requests pass through, limits apply.
import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_FILE, applyKeys } from './kong-keys.mjs';
import { keepAlive, repoPath, runRepoScript } from './lib/linux-host.mjs';

const enabled = process.env.KONG_E2E === '1';
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '../build/kong-e2e');
const base = `http://localhost:${process.env.KONG_PORT ?? 8000}`;

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
function sign(claims, { key, kid = 'test-1', alg = 'RS256' } = {}) {
  const head = b64({ alg, typ: 'JWT', ...(kid ? { kid } : {}) });
  const body = `${head}.${b64(claims)}`;
  if (alg === 'none') return `${body}.`;
  return `${body}.${createSign('RSA-SHA256').update(body).sign(key).toString('base64url')}`;
}
const now = () => Math.floor(Date.now() / 1000);
const claims = (over = {}) => ({
  iss: 'http://localhost:8081',
  sub: 'user-1',
  aud: 'taxfiller-api',
  iat: now(),
  exp: now() + 600,
  ...over,
});
const get = (p, headers = {}, method = 'GET') =>
  fetch(`${base}${p}`, { method, headers, redirect: 'manual' });

const good = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const hs256 = () =>
  `${b64({ alg: 'HS256', typ: 'JWT', kid: 'test-1' })}.${b64(claims())}.${b64('x')}`;
const tampered = () => {
  const [h, , s] = sign(claims(), { key: good.privateKey }).split('.');
  return `${h}.${b64(claims({ sub: 'someone-else' }))}.${s}`;
};
const refused = {
  expired: () => sign(claims({ exp: now() - 60 }), { key: good.privateKey }),
  'wrong audience': () => sign(claims({ aud: 'taxfiller-admin' }), { key: good.privateKey }),
  'no audience': () => sign(claims({ aud: undefined }), { key: good.privateKey }),
  'signed by another key': () => sign(claims(), { key: other.privateKey }),
  'unknown kid': () => sign(claims(), { key: good.privateKey, kid: 'nope' }),
  'no kid': () => sign(claims(), { key: good.privateKey, kid: null }),
  'alg none': () => sign(claims(), { alg: 'none' }),
  'HS256 with the public key as secret': hs256,
  tampered,
  garbage: () => 'not-a-token',
};

function startGateway() {
  mkdirSync(dir, { recursive: true });
  const jwk = { ...good.publicKey.export({ format: 'jwk' }), kid: 'test-1', use: 'sig' };
  writeFileSync(
    path.join(dir, 'kong.yml'),
    applyKeys(readFileSync(DEFAULT_FILE, 'utf8'), { keys: [jwk] }),
  );
  process.env.KONG_E2E_CONFIG = `${repoPath()}/build/kong-e2e/kong.yml`;
  const status = runRepoScript('vm-kong-e2e.sh', ['up'], {
    stdio: 'inherit',
    env: { ...process.env, WSLENV: `${process.env.WSLENV ?? ''}:KONG_E2E_CONFIG` },
  });
  assert.equal(status, 0, 'vm-kong-e2e.sh up failed');
}

const HIDDEN_PATHS = [
  '/',
  '/v1/cases',
  '/internal',
  '/actuator/health',
  '/actuator/prometheus',
  '/admin',
  '/apiary',
  '/oauth',
  '/webhooks/payments/stripe',
  '/health',
  '/version',
  '/.env',
  '/services/filing-service/v1/cases',
];

describe('gateway', { skip: !enabled && 'set KONG_E2E=1 (pnpm gateway:e2e)' }, () => {
  let stopKeepAlive;

  before(() => {
    stopKeepAlive = keepAlive();
    startGateway();
  });

  after(() => {
    runRepoScript('vm-kong-e2e.sh', ['down']);
    stopKeepAlive?.();
  });

  test('a valid token reaches the BFF with its claims untouched', async () => {
    const token = sign(claims(), { key: good.privateKey });
    const res = await get('/api/v1/me', bearer(token));
    assert.equal(res.status, 200);
    const seen = await res.json();
    assert.equal(seen.port, 8080);
    assert.equal(seen.headers.authorization, `Bearer ${token}`);
    assert.ok(res.headers.get('x-request-id'));
  });

  test('an audience list that includes taxfiller-api is accepted', async () => {
    const token = sign(claims({ aud: ['other', 'taxfiller-api'] }), { key: good.privateKey });
    assert.equal((await get('/api/v1/me', bearer(token))).status, 200);
  });

  describe('bearer tokens that are refused with 401 and never reach the upstream', () => {
    for (const [name, make] of Object.entries(refused)) {
      test(name, async () => {
        const res = await get('/api/v1/me', bearer(make()));
        assert.equal(res.status, 401);
        assert.equal(
          (await res.text()).includes('"port"'),
          false,
          'the stub must not have answered',
        );
      });
    }
  });

  test('a token in the query string is not accepted', async () => {
    const token = sign(claims(), { key: good.privateKey });
    const res = await get(`/api/v1/me?jwt=${token}`);
    const seen = await res.json();
    assert.equal(
      seen.headers.authorization,
      undefined,
      'passes as a cookie request, nothing verified',
    );
  });

  test('cookie requests pass through to the BFF without a token check', async () => {
    const res = await get('/api/v1/me', { cookie: 'tf_session=abc' });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).port, 8080);
  });

  test('identity endpoints are public and reach identity-service', async () => {
    for (const p of [
      '/.well-known/openid-configuration',
      '/oauth2/jwks',
      '/userinfo',
      '/connect/x',
    ]) {
      const res = await get(p);
      assert.equal(res.status, 200, p);
      assert.equal((await res.json()).port, 8081, p);
    }
  });

  test('nothing else is reachable: other paths answer 404 from the gateway', async () => {
    const paths = HIDDEN_PATHS;
    for (const p of paths) {
      const res = await get(p, bearer(sign(claims(), { key: good.privateKey })));
      assert.equal(res.status, 404, p);
      assert.equal((await res.text()).includes('"port"'), false, p);
    }
  });

  test('the admin and status listeners are not published', async () => {
    for (const port of [8001, 8100]) {
      await assert.rejects(
        fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(2000) }),
        Error,
        String(port),
      );
    }
  });

  test('the login route allows 5 requests a minute, then 429 with Retry-After', async () => {
    const codes = [];
    let last;
    for (let i = 0; i < 7; i++) {
      last = await get('/login');
      codes.push(last.status);
    }
    assert.deepEqual(codes.slice(0, 5), [200, 200, 200, 200, 200]);
    assert.deepEqual(codes.slice(5), [429, 429]);
    assert.ok(Number(last.headers.get('retry-after')) > 0, 'Retry-After');
  });

  test('the /api limit applies: 300 a minute per route, then 429 (a minute boundary may reset it once)', async () => {
    let first429 = -1;
    for (let i = 0; i < 620 && first429 < 0; i++) {
      const res = await get('/api/v1/me', { cookie: 'tf_session=abc' });
      await res.arrayBuffer();
      if (res.status === 429) first429 = i;
    }
    assert.ok(first429 > 0 && first429 <= 600, `first 429 at request ${first429}`);
  });
});
