// TP04h: route smoke test for the gateway, offline. Walks every route of kong.yml against the contracts and the
// service folders, with no stack running. Part of `pnpm gateway:check` (and so of `pnpm lint`).
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { DEFAULT_FILE } from './kong-keys.mjs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const config = parse(readFileSync(DEFAULT_FILE, 'utf8'));
const routes = config.services.flatMap((s) => s.routes.map((r) => ({ ...r, service: s })));
const plugin = (route, name) => route.plugins?.find((p) => p.name === name);

const contracts = Object.fromEntries(
  readdirSync(new URL('contracts/openapi/', root))
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => [f.replace('.yaml', ''), parse(read(`contracts/openapi/${f}`))]),
);
const operations = (name) =>
  Object.entries(contracts[name].paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([m]) => ['get', 'post', 'put', 'patch', 'delete'].includes(m))
      .map(([method, op]) => ({ path, method, op })),
  );
const sample = (path) => path.replace(/\{[^}]+\}/g, '0a1b2c3d-0000-4000-8000-000000000000');
const regexOf = (route) => route.paths.map((p) => new RegExp('^' + p.slice(1)));
const matches = (route, path) => regexOf(route).some((re) => re.test(path));
const hostOf = (service) => new URL(service.url).hostname.split('.')[0];
// An upstream host is the name of its folder: services/<host>, or apps/bff for the BFF.
const folderOf = (host) => (host === 'bff' ? 'apps/bff' : `services/${host}`);
const OIDC_PUBLIC = /^\/(login|oauth2|logout|userinfo|\.well-known|connect)(\/|$)/;
const BFF_CONTRACTS = ['bff', 'bff-firm'];
const bffOperations = BFF_CONTRACTS.flatMap(operations);

test('every upstream is a service or app that exists in the repository and has a contract or is the BFF', () => {
  for (const s of config.services) {
    const host = hostOf(s);
    assert.ok(existsSync(new URL(folderOf(host), root)), `${s.name}: no folder ${folderOf(host)}`);
    assert.match(s.url, /^http:\/\/[a-z-]+\.taxfiller\.svc:\d+$/, s.name);
    if (host !== 'bff') {
      const contract = host.replace('-service', '');
      assert.ok(contracts[contract], `${s.name}: no contracts/openapi/${contract}.yaml`);
    }
  }
});

test('every /api contract path (BFF, firm, portal, admin) is reached by a route that goes to the BFF', () => {
  const bffRoutes = routes.filter(
    (r) => hostOf(r.service) === 'bff' && r.name.startsWith('bff-api'),
  );
  assert.equal(bffRoutes.length, 2, 'bearer and cookie');
  assert.ok(bffOperations.length > 150, 'the contracts were read');
  assert.ok(!routes.some((r) => matches(r, '/version')), '/version is a 404 at the edge');
  for (const { path } of bffOperations) {
    if (path === '/version') continue; // the BFF's build info: not routed at the edge, checked below
    assert.ok(path.startsWith('/api/'), `${path} is not under /api`);
    for (const r of bffRoutes)
      assert.ok(matches(r, sample(path)), `${r.name} does not match ${path}`);
  }
});

test('no contract path of another service is reachable at the edge, apart from the routed webhook targets', () => {
  const edge = routes.filter((r) => !r.name.startsWith('bff-'));
  for (const name of Object.keys(contracts).filter((n) => !BFF_CONTRACTS.includes(n))) {
    for (const { path } of operations(name)) {
      if (name === 'identity' && OIDC_PUBLIC.test(path)) continue; // the public OIDC and login pages, routed on purpose
      if (name === 'notification' && path === '/v1/email/unsubscribe/{token}') continue; // the signed one-click link (U11), routed on purpose
      for (const r of edge) {
        assert.ok(!matches(r, sample(path)), `${name} ${path} is open through ${r.name}`);
      }
    }
  }
});

test('the identity routes carry the OIDC endpoints that the contract lists and the login pages', () => {
  const oidc = routes.find((r) => r.name === 'identity-oidc');
  for (const p of [
    '/oauth2/authorize',
    '/oauth2/token',
    '/oauth2/jwks',
    '/userinfo',
    '/.well-known/openid-configuration',
  ]) {
    assert.ok(matches(oidc, p), p);
  }
  for (const p of [
    '/authz/check',
    '/users/me',
    '/admin/users',
    '/delegations',
    '/auth/login',
    '/v1/internal/x',
  ]) {
    assert.ok(!routes.some((r) => matches(r, p)), `${p} must be a 404 at the edge`);
  }
  assert.ok(
    matches(
      routes.find((r) => r.name === 'identity-login'),
      '/login',
    ),
  );
});

test('every webhook route rewrites onto a POST path of its service contract', () => {
  const webhooks = routes.filter((r) => r.name.startsWith('webhook-'));
  assert.equal(webhooks.length, 5);
  for (const r of webhooks) {
    assert.deepEqual(r.methods, ['POST'], r.name);
    const uri = plugin(r, 'request-transformer').config.replace.uri.replace(
      /\$\(uri_captures\.\w+\)/g,
      '{x}',
    );
    const contract = hostOf(r.service).replace('-service', '');
    const target = operations(contract).find((o) => o.path.replace(/\{[^}]+\}/g, '{x}') === uri);
    assert.ok(target, `${r.name}: ${uri} is not in contracts/openapi/${contract}.yaml`);
    assert.equal(target.method, 'post', r.name);
    assert.ok(plugin(r, 'request-size-limiting'), `${r.name}: no size limit`);
  }
});

test('the event stream paths are a GET in the firm contract', () => {
  const op = operations('bff-firm').find((o) => o.path === '/api/firm/v1/events');
  assert.equal(op?.method, 'get');
  for (const r of routes.filter((x) => x.name.startsWith('bff-events'))) {
    assert.ok(matches(r, '/api/firm/v1/events'), r.name);
    assert.ok(!matches(r, '/api/firm/v1/events/x'), r.name);
  }
  // AF15: the portal's chat stream
  const portal = operations('bff-firm').find((o) => o.path === '/api/portal/v1/events');
  assert.equal(portal?.method, 'get');
  for (const r of routes.filter((x) => x.name.startsWith('bff-events'))) {
    assert.ok(matches(r, '/api/portal/v1/events'), r.name);
  }
});

const answersItself = (r) => r.plugins?.every((p) => p.name === 'request-termination');

test('every route is rate limited and carries the security headers; /api routes also answer CORS', () => {
  for (const r of routes.filter((x) => x.name !== 'identity-oidc' && !answersItself(x))) {
    // The public OIDC endpoints have no limit at the edge (README, "What the configuration does"); a route that only
    // answers itself (request-termination, OP16) reaches no upstream, like a path with no route.
    assert.ok(plugin(r, 'rate-limiting'), `${r.name}: no rate limit`);
  }
  const all = [...(config.plugins ?? []), ...routes.flatMap((r) => r.plugins ?? [])];
  assert.ok(
    all.some((p) => p.name === 'response-transformer'),
    'security headers',
  );
  for (const r of routes.filter((x) => x.name.startsWith('bff-'))) {
    assert.ok(plugin(r, 'cors'), `${r.name}: no CORS`);
  }
  for (const r of routes.filter((x) => !x.name.startsWith('bff-'))) {
    assert.equal(plugin(r, 'cors'), undefined, `${r.name}: CORS only on /api`);
  }
});

test('no route is without a check: bearer routes verify the token, the rest are on the public list', () => {
  const bearer = routes.filter((r) => plugin(r, 'jwt'));
  const cookie = routes.filter((r) => hostOf(r.service) === 'bff' && !plugin(r, 'jwt'));
  // Every BFF path is served twice: a bearer route (token checked here) and a cookie route (session checked by the BFF).
  assert.ok(
    bearer.length >= 2 &&
      bearer.every((r) => hostOf(r.service) === 'bff' && r.name.endsWith('-bearer')),
  );
  assert.deepEqual(
    cookie.map((r) => r.name).sort(),
    bearer.map((r) => r.name.replace(/-bearer$/, '')).sort(),
    'each bearer route has its cookie twin',
  );
  for (const r of bearer) {
    const twin = cookie.find((c) => c.name === r.name.replace(/-bearer$/, ''));
    assert.deepEqual(twin.paths, r.paths, `${r.name}: same paths as its twin`);
  }
  const publicOps = bffOperations.filter(
    ({ op }) => Array.isArray(op.security) && op.security.length === 0,
  );
  assert.ok(publicOps.length > 0, 'the contract marks its public operations');
  for (const { path, op } of bffOperations) {
    assert.ok(
      op.security !== undefined || contracts.bff.security || contracts['bff-firm'].security,
      `${path}: no security statement`,
    );
  }
  // Everything else without a token is public by design: OIDC, login, the five signed webhooks (STOP texts: AF21) and the signed unsubscribe link (U11).
  const publicRoutes = routes
    .filter((r) => hostOf(r.service) !== 'bff')
    .map((r) => r.name)
    .sort();
  assert.deepEqual(publicRoutes, [
    'deny-webhook-mail-delivery-events', // OP16: answers 404 itself, reaches no service
    'email-unsubscribe',
    'identity-login',
    'identity-oidc',
    'webhook-esign',
    'webhook-mail',
    'webhook-mail-delivery',
    'webhook-payments',
    'webhook-text-events',
  ]);
});
