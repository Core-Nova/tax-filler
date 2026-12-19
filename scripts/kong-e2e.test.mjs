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
// test-quality: allow-clock token expiry times (iat, exp) are real seconds that the live gateway checks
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
  '/v1/internal/accounts/0b9d6c0e-1111-4222-8333-444455556666/contact-points',
  '/actuator/health',
  '/actuator/prometheus',
  '/metrics', // BFF and document-service API metrics (OP01), scraped inside the cluster only
  '/admin',
  '/apiary',
  '/oauth',
  '/webhooks/payments', // no provider
  '/webhooks/unknown/x',
  '/webhooks/mail/abc/extra',
  '/webhooks/mail/delivery-events', // AX08: the delivery report has its own route
  '/webhooks/mail-delivery/x',
  '/webhooks/esign/not-a-uuid',
  '/webhooks/text-events/x', // AF21: only the exact path is routed
  '/webhooks/email-events',
  '/v1/webhooks/text-events', // the service path itself is not routed, only the rewrite
  '/health',
  '/version',
  '/.env',
  '/services/filing-service/v1/cases',
];

const as = (sub) => bearer(sign(claims({ sub }), { key: good.privateKey }));
const post = (p, headers, n) =>
  fetch(`${base}${p}`, { method: 'POST', headers, body: 'x'.repeat(n) });
const preflight = (origin) =>
  get(
    '/api/v1/cases',
    {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type,traceparent',
    },
    'OPTIONS',
  );

function edgeTests() {
  test('E04: security headers on every proxied response, a JSON-only CSP on /api only', async () => {
    const api = await get('/api/v1/me', { cookie: 'tf_session=abc' });
    const bearerRes = await get('/api/v1/me', bearer(sign(claims(), { key: good.privateKey })));
    const idp = await get('/oauth2/jwks');
    for (const res of [api, bearerRes, idp]) {
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    }
    for (const res of [api, bearerRes]) {
      assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
    }
    assert.equal(
      idp.headers.get('content-security-policy'),
      null,
      'identity pages keep their own CSP',
    );
    assert.equal(
      api.headers.get('strict-transport-security'),
      null,
      'HSTS is ingress-nginx, not Kong',
    );
  });

  test('E04: X-Request-Id is kept when sent and generated when not; traceparent and tracestate pass through', async () => {
    const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
    const res = await get('/api/v1/me', {
      cookie: 'tf_session=abc',
      'x-request-id': 'req-123',
      traceparent,
      tracestate: 'vendor=1',
    });
    const seen = await res.json();
    assert.equal(res.headers.get('x-request-id'), 'req-123');
    assert.equal(seen.headers['x-request-id'], 'req-123');
    assert.equal(seen.headers.traceparent, traceparent);
    assert.equal(seen.headers.tracestate, 'vendor=1');
    const fresh = await get('/api/v1/me', { cookie: 'tf_session=abc' });
    assert.match(fresh.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
  });

  test('E04: body size: 1 MB on /api, 64 KB on identity routes, 413 before the upstream', async () => {
    const token = bearer(sign(claims(), { key: good.privateKey }));
    for (const headers of [{ cookie: 'tf_session=abc' }, token]) {
      const over = await post('/api/v1/cases', headers, 1024 * 1024 + 10);
      assert.equal(over.status, 413);
      assert.equal((await over.text()).includes('"port"'), false);
      assert.equal((await post('/api/v1/cases', headers, 200 * 1024)).status, 200);
    }
    assert.equal((await post('/oauth2/token', {}, 65 * 1024)).status, 413);
    assert.equal((await post('/oauth2/token', {}, 2 * 1024)).status, 200);
  });

  test('E04: CORS allows the one web origin only; preflight is answered by the gateway', async () => {
    const origin = 'https://taxfiller.localhost';
    const ok = await preflight(origin);
    assert.ok([200, 204].includes(ok.status), String(ok.status));
    assert.equal(ok.headers.get('access-control-allow-origin'), origin);
    assert.equal(ok.headers.get('access-control-allow-credentials'), 'true');
    assert.match(ok.headers.get('access-control-allow-headers'), /traceparent/i);
    assert.equal((await ok.text()).includes('"port"'), false, 'not forwarded to the BFF');
    const evil = await preflight('https://evil.example');
    // Kong answers a single configured origin with that origin, whoever asks; the browser then refuses the mismatch
    assert.notEqual(evil.headers.get('access-control-allow-origin'), 'https://evil.example');
    assert.notEqual(evil.headers.get('access-control-allow-origin'), '*');
    const simple = await get('/api/v1/me', { cookie: 'tf_session=abc', origin });
    assert.equal(simple.headers.get('access-control-allow-origin'), origin);
    assert.match(simple.headers.get('access-control-expose-headers'), /X-Request-Id/i);
    const other = await get('/api/v1/me', {
      cookie: 'tf_session=abc',
      origin: 'https://evil.example',
    });
    assert.notEqual(other.headers.get('access-control-allow-origin'), 'https://evil.example');
    const idp = await get('/oauth2/jwks', { origin });
    assert.equal(idp.headers.get('access-control-allow-origin'), null, 'identity has no CORS');
  });

  test('E01: /auth and internal identity endpoints are not routed', async () => {
    for (const p of ['/auth', '/auth/login', '/authz/check', '/users/me', '/delegations']) {
      assert.equal((await get(p)).status, 404, p);
    }
  });
}

function subjectLimitTest() {
  test('E03: bearer limits are per token subject: one user at 429 does not block another, a forged header changes nothing', async () => {
    const forged = { ...as('scope-a'), 'x-tf-rate-subject': 'scope-b' };
    const first = await get('/api/v1/me', forged);
    assert.equal(first.status, 200);
    assert.equal(
      (await first.json()).headers['x-tf-rate-subject'],
      undefined,
      'internal header not forwarded',
    );
    let first429 = -1;
    let last;
    for (let i = 0; i < 620 && first429 < 0; i++) {
      last = await get('/api/v1/me', as('scope-a'));
      await last.arrayBuffer();
      if (last.status === 429) first429 = i;
    }
    assert.ok(first429 > 0 && first429 <= 600, `scope-a first 429 at request ${first429}`);
    assert.ok(Number(last.headers.get('retry-after')) > 0, 'Retry-After');
    assert.equal(
      (await get('/api/v1/me', as('scope-b'))).status,
      200,
      'another subject is unaffected',
    );
    assert.equal(
      (await get('/api/v1/me', { cookie: 'tf_session=abc' })).status,
      429,
      'cookie scope is the IP, already limited above',
    );
  });
}

const hook = (p, body = '{}') => fetch(`${base}${p}`, { method: 'POST', body });

function webhookAndStreamTests() {
  test('AX13-C: provider webhooks reach their service on the service path, with no token and no CORS', async () => {
    const proposal = '0b9d6c0e-1111-4222-8333-444455556666';
    const cases = [
      ['/webhooks/mail/tok_abc-1', 8093, '/v1/inbound/tok_abc-1'],
      ['/webhooks/mail-delivery', 8093, '/v1/inbound/delivery-events'],
      ['/webhooks/payments/fake-pay', 8096, '/v1/webhooks/payments/fake-pay'],
      [`/webhooks/esign/${proposal}`, 8091, `/v1/proposals/${proposal}/sign-callback`],
    ];
    for (const [p, port, upstream] of cases) {
      const res = await fetch(`${base}${p}`, {
        method: 'POST',
        headers: {
          'x-signature': 'abc',
          'x-timestamp': '2026-01-01T00:00:00Z',
          origin: 'https://evil.example',
        },
        body: '{}',
      });
      assert.equal(res.status, 200, p);
      const seen = await res.json();
      assert.equal(seen.port, port, p);
      assert.equal(seen.path, upstream, p);
      assert.equal(seen.headers['x-signature'], 'abc', 'the provider headers pass through');
      assert.equal(res.headers.get('access-control-allow-origin'), null, p);
    }
  });

  test('AX13-C: webhooks are POST only and have their own size limits', async () => {
    for (const p of ['/webhooks/mail/tok', '/webhooks/payments/fake-pay']) {
      assert.equal((await get(p)).status, 404, `GET ${p}`);
    }
    assert.equal((await hook('/webhooks/payments/fake-pay', 'x'.repeat(65 * 1024))).status, 413);
    assert.equal((await hook('/webhooks/mail/tok', 'x'.repeat(900 * 1024))).status, 200);
    assert.equal((await hook('/webhooks/mail/tok', 'x'.repeat(1024 * 1024 + 10))).status, 413);
    assert.equal((await hook('/webhooks/mail-delivery', 'x'.repeat(65 * 1024))).status, 413);
  });

  test('AX13-C: the event stream is not buffered: the first frame arrives while the upstream still streams', async () => {
    const token = bearer(sign(claims({ sub: 'sse-user' }), { key: good.privateKey }));
    for (const headers of [token, { cookie: 'tf_session=abc' }]) {
      // test-quality: allow-clock measures real time until the first streamed frame arrives
      const started = Date.now();
      const res = await get('/api/firm/v1/events', { ...headers, accept: 'text/event-stream' });
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /text\/event-stream/);
      const reader = res.body.getReader();
      const first = await reader.read();
      assert.match(new TextDecoder().decode(first.value), /^: hb/);
      const second = await reader.read();
      assert.match(new TextDecoder().decode(second.value), /^: hb/);
      // test-quality: allow-clock asserts on real elapsed time: frames must arrive before the stream ends
      assert.ok(Date.now() - started < 5000, 'frames arrive one by one, not after the stream ends');
      await reader.cancel();
    }
    const refused = await get(
      '/api/firm/v1/events',
      bearer(sign(claims({ aud: 'x' }), { key: good.privateKey })),
    );
    assert.equal(refused.status, 401, 'a bearer token is verified on the stream route too');
  });
}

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

  edgeTests();
  webhookAndStreamTests();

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

  subjectLimitTest();
});
