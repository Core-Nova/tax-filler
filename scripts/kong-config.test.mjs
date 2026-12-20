// Offline checks of the gateway configuration (E06): deploy/k8s/base/apps/kong/kong.yml, the key block
// written by scripts/kong-keys.mjs and the compose entry. Runs in `pnpm gateway:check` and `pnpm lint`.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { DEFAULT_FILE, applyKeys, rsaKeys } from './kong-keys.mjs';

const text = readFileSync(DEFAULT_FILE, 'utf8');
const config = parse(text);
const compose = parse(readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8'));
const routes = config.services.flatMap((s) => s.routes.map((r) => ({ ...r, service: s.name })));
const plugin = (route, name) => route.plugins?.find((p) => p.name === name);
const limit = (n) =>
  plugin(
    routes.find((r) => r.name === n),
    'rate-limiting',
  ).config.minute;
const cfg = (name, route) =>
  plugin(
    routes.find((r) => r.name === route),
    name,
  ).config;
const WEBHOOKS = [
  'webhook-mail',
  'webhook-mail-delivery',
  'webhook-payments',
  'webhook-esign',
  'webhook-text-events',
];
const EVENTS = ['bff-events-bearer', 'bff-events'];
const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = (kid) => ({ ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' });

test('uses the declarative format and no database', () => {
  assert.equal(config._format_version, '3.0');
});

test('the upstreams are the bff, identity-service and the three services that take a provider webhook, on cluster hosts', () => {
  const urls = config.services.map((s) => s.url).sort();
  assert.deepEqual(urls, [
    'http://bff.taxfiller.svc:8080',
    'http://bff.taxfiller.svc:8080', // the event stream: a service of its own (read timeout)
    'http://billing-service.taxfiller.svc:8096',
    'http://conversation-service.taxfiller.svc:8093',
    'http://identity-service.taxfiller.svc:8081',
    'http://notification-service.taxfiller.svc:8086', // the one-click unsubscribe link (U11) and STOP texts (AF21)
    'http://practice-service.taxfiller.svc:8091',
  ]);
});

test('the public paths are exactly the known ones, each matched on a path boundary', () => {
  const paths = routes.flatMap((r) => r.paths).sort();
  assert.deepEqual(paths, [
    '~/(oauth2|logout|userinfo|connect)(/|$)',
    '~/\\.well-known(/|$)',
    '~/api(/|$)',
    '~/api(/|$)',
    '~/api/(firm|portal)/v1/events$',
    '~/api/(firm|portal)/v1/events$',
    '~/login(/|$)',
    '~/v1/email/unsubscribe/(?<token>[A-Za-z0-9_.-]{1,512})$',
    '~/webhooks/esign/(?<proposal>[0-9a-fA-F-]{36})$',
    '~/webhooks/mail-delivery$',
    '~/webhooks/mail/(?<token>[A-Za-z0-9_-]{1,128})$',
    '~/webhooks/mail/delivery-events$',
    '~/webhooks/payments/(?<provider>[a-z][a-z0-9-]{1,30})$',
    '~/webhooks/text-events$',
  ]);
  for (const r of routes) assert.equal(r.strip_path, false, r.name);
  const re = new RegExp('^' + routes.find((r) => r.name === 'bff-api').paths[0].slice(1));
  assert.ok(re.test('/api') && re.test('/api/v1/me'));
  assert.ok(!re.test('/apiary') && !re.test('/x/api'));
});

test('bearer requests to /api are verified at the edge, cookie requests pass through to the BFF', () => {
  const bearer = routes.find((r) => r.name === 'bff-api-bearer');
  const cookie = routes.find((r) => r.name === 'bff-api');
  assert.ok(bearer && cookie);
  assert.match('Bearer abc', new RegExp(bearer.headers.authorization[0].slice(2), 'i'));
  assert.doesNotMatch('Basic abc', new RegExp(bearer.headers.authorization[0].slice(2), 'i'));
  assert.equal(cookie.headers, undefined, 'the cookie route matches by path only');
  assert.equal(plugin(cookie, 'jwt'), undefined);
  const jwt = plugin(bearer, 'jwt').config;
  assert.equal(jwt.key_claim_name, 'kid');
  assert.ok(jwt.claims_to_verify.includes('exp'));
  assert.deepEqual(jwt.cookie_names, []);
  assert.deepEqual(jwt.uri_param_names, [], 'tokens in the query string are not accepted');
  const lua = plugin(bearer, 'post-function').config.access.join('\n');
  assert.match(lua, /'taxfiller-api'/);
});

test('every /api route and the login route are rate limited through redis, with the password from the vault', () => {
  for (const name of ['bff-api', 'bff-api-bearer', 'identity-login', ...WEBHOOKS, ...EVENTS]) {
    const rl = plugin(
      routes.find((r) => r.name === name),
      'rate-limiting',
    ).config;
    assert.equal(rl.policy, 'redis', name);
    assert.equal(rl.redis.password, '{vault://env/redis-password}', name);
  }
  assert.equal(limit('identity-login'), 5);
  assert.equal(limit('bff-api'), limit('bff-api-bearer'));
});

test('kong.yml holds no private key or secret value', () => {
  assert.doesNotMatch(text, /PRIVATE KEY/);
  assert.doesNotMatch(text, /client_secret|password:\s*[^'{\s]/i);
});

test('key block: empty by default or public RS256 keys only, matched by kid', () => {
  const secrets = config.consumers[0].jwt_secrets;
  for (const s of secrets) {
    assert.equal(s.algorithm, 'RS256');
    assert.match(s.rsa_public_key, /BEGIN PUBLIC KEY/);
  }
});

test('applyKeys writes one jwt_secret per RSA kid and replaces earlier ones', () => {
  const ec = { kty: 'EC', kid: 'ec1', crv: 'P-256', x: 'a', y: 'b' };
  const first = applyKeys(text, {
    keys: [jwk('k1'), jwk('k2'), ec, { ...jwk('x'), kid: undefined }],
  });
  const secrets = parse(first).consumers[0].jwt_secrets;
  assert.deepEqual(
    secrets.map((s) => s.key),
    ['k1', 'k2'],
  );
  assert.equal(secrets[0].rsa_public_key.trim(), rsaKeys({ keys: [jwk('k1')] })[0].pem);
  const second = parse(applyKeys(first, { keys: [jwk('k3')] })).consumers[0].jwt_secrets;
  assert.deepEqual(
    second.map((s) => s.key),
    ['k3'],
  );
  assert.equal(parse(applyKeys(first, { keys: [] })).consumers[0].jwt_secrets.length, 0);
  assert.throws(() => applyKeys('services: []', { keys: [] }), /markers/);
});

test('compose: kong is optional (profile), DB-less, mounts the same kong.yml and has a health check', () => {
  const kong = compose.services.kong;
  assert.deepEqual(kong.profiles, ['gateway']);
  assert.equal(kong.environment.KONG_DATABASE, 'off');
  assert.ok(kong.volumes.some((v) => v.includes('deploy/k8s/base/apps/kong/kong.yml')));
  assert.deepEqual(kong.healthcheck.test.slice(0, 2), ['CMD', 'kong']);
  assert.equal(kong.environment.KONG_ADMIN_LISTEN, 'off');
});

const globalPlugin = (name) => config.plugins.find((p) => p.name === name);
const headersOf = (p) => Object.fromEntries(p.config.add.headers.map((h) => h.split(/:(.*)/s)));

test('E01: the identity surface is exactly the OIDC paths; no /auth route and no internal endpoint is routed', () => {
  const identity = routes.filter((r) => r.service === 'identity');
  assert.deepEqual(identity.map((r) => r.name).sort(), ['identity-login', 'identity-oidc']);
  const joined = identity.flatMap((r) => r.paths).join(' ');
  for (const internal of ['authz', 'admin', 'users', 'actuator', 'delegations']) {
    assert.ok(!joined.includes(internal), internal);
  }
  assert.ok(!routes.some((r) => r.paths.some((p) => /\/auth(\b|\()/.test(p))), 'no /auth route');
});

function routeOf(path) {
  return routes.find((r) =>
    r.paths.some((p) => new RegExp(p.startsWith('~') ? `^${p.slice(1)}` : `^${p}`).test(path)),
  );
}

test('GS14: the Google sign-in paths reach identity (start on the OIDC route, callback and pages on the login route)', () => {
  for (const [path, name] of [
    ['/oauth2/authorization/google', 'identity-oidc'],
    ['/login/oauth2/code/google', 'identity-login'],
    ['/login/google/terms', 'identity-login'],
    ['/login/google/link', 'identity-login'],
  ]) {
    const hit = routeOf(path);
    assert.equal(hit?.service, 'identity', path);
    assert.equal(hit?.name, name, path);
  }
});

test('the service-only endpoints of identity match no route of any upstream', () => {
  const id = '0b9d6c0e-1111-4222-8333-444455556666';
  for (const path of [
    `/v1/internal/accounts/${id}/contact-points`,
    `/internal/accounts/${id}/contact-points`,
    '/v1/internal',
  ]) {
    const hit = routes.find((r) =>
      r.paths.some((p) => new RegExp(p.startsWith('~') ? `^${p.slice(1)}` : `^${p}`).test(path)),
    );
    assert.equal(hit?.name, undefined, path);
  }
  // only the webhook routes rewrite a path, and none onto an internal one
  assert.doesNotMatch(JSON.stringify(config), /v1\/internal/);
});

test('E03: scopes: bearer by token subject, cookie by IP, login by IP (hour and minute) and closed when Redis is down', () => {
  assert.equal(cfg('rate-limiting', 'bff-api-bearer').limit_by, 'header');
  assert.equal(cfg('rate-limiting', 'bff-api-bearer').header_name, 'X-Tf-Rate-Subject');
  assert.equal(cfg('rate-limiting', 'bff-api').limit_by, 'ip');
  assert.equal(cfg('rate-limiting', 'identity-login').limit_by, 'ip');
  assert.equal(cfg('rate-limiting', 'identity-login').hour, 20);
  assert.equal(cfg('rate-limiting', 'identity-login').fault_tolerant, false, 'login fails closed');
  assert.equal(
    cfg('rate-limiting', 'bff-api-bearer').fault_tolerant,
    true,
    'authenticated traffic fails open',
  );
  assert.equal(cfg('rate-limiting', 'bff-api').fault_tolerant, true);
});

test('E03: the subject header is set before jwt (priority) and removed before the upstream', () => {
  const bearer = routes.find((r) => r.name === 'bff-api-bearer');
  const pre = plugin(bearer, 'pre-function').config.access.join('\n');
  assert.match(pre, /set_header\('X-Tf-Rate-Subject', sub\)/);
  assert.match(pre, /claims\.sub/);
  assert.match(
    plugin(bearer, 'post-function').config.access.join('\n'),
    /clear_header\('X-Tf-Rate-Subject'\)/,
  );
});

test('E04: security headers on everything, a JSON-only CSP on /api', () => {
  const all = headersOf(globalPlugin('response-transformer'));
  assert.equal(all['X-Content-Type-Options'], 'nosniff');
  assert.equal(all['X-Frame-Options'], 'DENY');
  assert.equal(all['Referrer-Policy'], 'no-referrer');
  for (const n of ['bff-api', 'bff-api-bearer']) {
    const h = headersOf(
      plugin(
        routes.find((r) => r.name === n),
        'response-transformer',
      ),
    );
    assert.deepEqual(
      Object.keys(all).every((k) => h[k] === all[k]),
      true,
      `${n} repeats the global headers (a route plugin replaces the global one)`,
    );
    assert.match(h['Content-Security-Policy'], /default-src 'none'.*frame-ancestors 'none'/);
  }
});

test('E04: request id kept or generated; trace context is not touched by any plugin', () => {
  const cid = globalPlugin('correlation-id').config;
  assert.equal(cid.header_name, 'X-Request-Id');
  assert.equal(cid.echo_downstream, true);
  const names = JSON.stringify(config.plugins) + JSON.stringify(routes);
  assert.doesNotMatch(names, /remove[^]*traceparent/i);
  assert.ok(
    !routes.some((r) => plugin(r, 'request-transformer') && !WEBHOOKS.includes(r.name)),
    'no request rewriting except the webhook paths',
  );
});

test('E04: body limits on every route (1 MB for /api, 64 KB for identity) and CORS for one origin on /api only', () => {
  for (const n of ['bff-api', 'bff-api-bearer']) {
    assert.equal(cfg('request-size-limiting', n).allowed_payload_size, 1);
    assert.equal(cfg('request-size-limiting', n).size_unit, 'megabytes');
  }
  for (const n of ['identity-login', 'identity-oidc']) {
    assert.equal(cfg('request-size-limiting', n).allowed_payload_size, 64);
    assert.equal(cfg('request-size-limiting', n).size_unit, 'kilobytes');
  }
  for (const r of routes) {
    const cors = plugin(r, 'cors');
    assert.equal(Boolean(cors), r.service.startsWith('bff'), r.name);
    if (cors) {
      assert.equal(cors.config.origins.length, 1, 'one web origin');
      assert.ok(!cors.config.origins.some((o) => o.includes('*')));
      assert.match(cors.config.origins[0], /^https:\/\//);
      assert.equal(cors.config.credentials, true);
      assert.ok(cors.config.headers.includes('traceparent'));
    }
  }
});

test('AX13-C: the event stream is not buffered, has an hour of read timeout and wins over the /api routes', () => {
  const svc = config.services.find((s) => s.name === 'bff-events');
  assert.ok(svc.read_timeout >= 3600000, 'longer than the 25 s heartbeat by far');
  assert.deepEqual(svc.routes.map((r) => r.name).sort(), [...EVENTS].sort());
  const api = routes.find((r) => r.name === 'bff-api');
  for (const r of svc.routes) {
    assert.equal(r.response_buffering, false, r.name);
    assert.ok(r.regex_priority > (api.regex_priority ?? 0), r.name);
    assert.deepEqual(r.paths, ['~/api/(firm|portal)/v1/events$']);
    // the same checks as /api: bearer verified at the edge, cookie passes through, same limits and CORS
    const twin = routes.find(
      (t) => t.name === (r.name === 'bff-events' ? 'bff-api' : 'bff-api-bearer'),
    );
    assert.deepEqual(
      r.plugins.map((p) => p.name),
      twin.plugins.map((p) => p.name),
      r.name,
    );
    assert.deepEqual(r.headers, twin.headers);
  }
  const re = new RegExp(svc.routes[0].paths[0].slice(1));
  assert.ok(re.test('/api/firm/v1/events') && !re.test('/api/firm/v1/events/x'));
  // AF15: the portal's chat stream goes the same way
  assert.ok(re.test('/api/portal/v1/events') && !re.test('/api/portal/v1/events/x'));
  assert.ok(!re.test('/api/other/v1/events'));
});

test('AX13-C: provider webhooks: POST only, no token, no CORS, signed by the provider and checked by the service', () => {
  const targets = {
    'webhook-mail': ['/webhooks/mail/abc123', '/v1/inbound/$(uri_captures.token)', 1, 'megabytes'],
    'webhook-mail-delivery': [
      '/webhooks/mail-delivery',
      '/v1/inbound/delivery-events',
      64,
      'kilobytes',
    ],
    'webhook-payments': [
      '/webhooks/payments/fake-pay',
      '/v1/webhooks/payments/$(uri_captures.provider)',
      64,
      'kilobytes',
    ],
    'webhook-esign': [
      '/webhooks/esign/0b9d6c0e-1111-4222-8333-444455556666',
      '/v1/proposals/$(uri_captures.proposal)/sign-callback',
      64,
      'kilobytes',
    ],
    'webhook-text-events': ['/webhooks/text-events', '/v1/webhooks/text-events', 64, 'kilobytes'],
  };
  for (const [name, [sample, uri, size, unit]] of Object.entries(targets)) {
    const r = routes.find((x) => x.name === name);
    assert.deepEqual(r.methods, ['POST'], name);
    assert.equal(r.strip_path, false);
    assert.ok(new RegExp('^' + r.paths[0].slice(1)).test(sample), name);
    assert.ok(!new RegExp('^' + r.paths[0].slice(1)).test(sample + '/x'), name);
    assert.ok(
      !new RegExp('^' + r.paths[0].slice(1)).test(sample.replace('/webhooks', '/x/webhooks')),
      name,
    );
    assert.equal(cfg('request-transformer', name).replace.uri, uri);
    assert.equal(cfg('request-size-limiting', name).allowed_payload_size, size);
    assert.equal(cfg('request-size-limiting', name).size_unit, unit);
    assert.equal(plugin(r, 'jwt'), undefined, 'the provider has no token');
    assert.equal(plugin(r, 'cors'), undefined);
    assert.equal(cfg('rate-limiting', name).limit_by, 'ip');
    assert.equal(cfg('rate-limiting', name).fault_tolerant, true);
  }
});

// Which route Kong 3.8 picks (router_flavor traditional_compatible): of the routes whose path regex and method match, the
// one with more match fields (methods, headers) first, then the higher regex_priority. Enough for these routes.
const matchFields = (r) => (r.methods ? 1 : 0) + (r.headers ? 1 : 0);

function kongRouteOf(path, method = 'POST') {
  return routes
    .filter((r) => !r.methods || r.methods.includes(method))
    .filter((r) => r.paths.some((p) => new RegExp(`^${p.replace(/^~/, '')}`).test(path)))
    .sort(
      (a, b) =>
        matchFields(b) - matchFields(a) || (b.regex_priority ?? 0) - (a.regex_priority ?? 0),
    )[0];
}

test('AX08: the delivery endpoint is reachable only through its own route, the token route keeps inbound and raw', () => {
  assert.equal(kongRouteOf('/webhooks/mail-delivery')?.name, 'webhook-mail-delivery');
  assert.equal(kongRouteOf('/webhooks/mail/raw')?.name, 'webhook-mail');
  assert.equal(kongRouteOf('/webhooks/mail/abc123')?.name, 'webhook-mail');
  assert.equal(kongRouteOf('/webhooks/mail/delivery-eventsx')?.name, 'webhook-mail');
  assert.equal(kongRouteOf('/webhooks/mail/xdelivery-events')?.name, 'webhook-mail');
  assert.equal(kongRouteOf('/webhooks/mail/delivery-events/x'), undefined);
  assert.equal(kongRouteOf('/v1/inbound/delivery-events'), undefined);
  const r = routes.find((x) => x.name === 'webhook-mail-delivery');
  assert.equal(plugin(r, 'jwt'), undefined, 'the service verifies the signature');
  assert.equal(plugin(r, 'cors'), undefined);
});

test('OP16: /webhooks/mail/delivery-events answers 404 at the edge and never reaches conversation-service', () => {
  const blocked = routes.find((x) => x.name === 'deny-webhook-mail-delivery-events');
  const token = routes.find((x) => x.name === 'webhook-mail');
  assert.equal(kongRouteOf('/webhooks/mail/delivery-events')?.name, blocked.name);
  assert.deepEqual(blocked.methods, token.methods, 'same match fields, so regex_priority decides');
  assert.ok(blocked.regex_priority > (token.regex_priority ?? 0));
  assert.deepEqual(
    blocked.plugins.map((p) => p.name),
    ['request-termination'],
    'terminated before any upstream call or rewrite',
  );
  assert.equal(cfg('request-termination', blocked.name).status_code, 404);
  assert.equal(kongRouteOf('/webhooks/mail/delivery-events', 'GET'), undefined);
});

// Kong 3.8 evaluates route regexes with the Rust regex crate (no look-around); one such path refuses the whole file
// (finding 1 of the December 2026 chaos drills). scripts/kong-config-parse.test.mjs loads the file in a real Kong.
const LOOK_AROUND = /\(\?<?[=!]/;

test('OP16: no route path or header regex uses look-ahead or look-behind, in the base file and every overlay', () => {
  const files = [
    'base/apps/kong/kong.yml',
    ...['dev', 'staging', 'prod'].map((e) => `overlays/${e}/apps/kong.yml`),
  ];
  for (const f of files) {
    const doc = parse(readFileSync(new URL(`../deploy/k8s/${f}`, import.meta.url), 'utf8'));
    for (const r of doc.services.flatMap((s) => s.routes)) {
      const regexes = [...r.paths, ...Object.values(r.headers ?? {}).flat()];
      for (const re of regexes) assert.doesNotMatch(re, LOOK_AROUND, `${f}: ${r.name}`);
    }
  }
  assert.match('(?!x)', LOOK_AROUND);
  assert.match('(?<=x)', LOOK_AROUND);
  assert.doesNotMatch('(?<token>x)', LOOK_AROUND);
});

test('U11: the one-click unsubscribe link: GET and POST, no token, no rewrite, no CORS, limited per IP', () => {
  const r = routes.find((x) => x.name === 'email-unsubscribe');
  assert.deepEqual(r.methods, ['GET', 'POST']);
  assert.equal(r.service, 'notification');
  const re = new RegExp('^' + r.paths[0].slice(1));
  const token = 'YWNjb3VudHxyZW1pbmRlcnN8MTc.c2lnbmF0dXJl-_';
  assert.ok(re.test(`/v1/email/unsubscribe/${token}`));
  assert.ok(!re.test(`/v1/email/unsubscribe/${token}/x`) && !re.test('/v1/email/unsubscribe/'));
  assert.ok(!re.test('/v1/email-preferences') && !re.test(`/x/v1/email/unsubscribe/${token}`));
  assert.equal(plugin(r, 'jwt'), undefined, 'the signed link is the proof');
  assert.equal(plugin(r, 'cors'), undefined);
  assert.equal(plugin(r, 'request-transformer'), undefined);
  assert.equal(cfg('request-size-limiting', r.name).allowed_payload_size, 4);
  assert.equal(cfg('rate-limiting', r.name).limit_by, 'ip');
  assert.equal(cfg('rate-limiting', r.name).fault_tolerant, true);
});

test('AF21: notification-service is reached at two paths only: the unsubscribe link and the STOP texts webhook', () => {
  const notification = routes.filter((r) => r.service === 'notification');
  assert.deepEqual(notification.map((r) => r.name).sort(), [
    'email-unsubscribe',
    'webhook-text-events',
  ]);
  const r = routes.find((x) => x.name === 'webhook-text-events');
  assert.deepEqual(r.paths, ['~/webhooks/text-events$']);
  assert.equal(r.preserve_host, true);
  // the signature is the only proof: no token, session, CSRF or cookie handling at the edge
  assert.deepEqual(r.plugins.map((p) => p.name).sort(), [
    'rate-limiting',
    'request-size-limiting',
    'request-transformer',
  ]);
  for (const path of [
    '/webhooks/email-events',
    '/v1/webhooks/email-events',
    '/v1/webhooks/text-events',
    '/webhooks/text-events/',
    '/webhooks/text-eventsx',
  ]) {
    assert.notEqual(routeOf(path)?.service, 'notification', path);
  }
  assert.equal(routeOf('/webhooks/text-events')?.name, 'webhook-text-events');
});

const shape = (r) => [r.paths, r.methods, r.plugins.map((p) => p.name), r.strip_path];

// local-vm mounts the base file itself; the other overlays get a copy with their own namespaces (k8s:gen).
test('the generated overlays carry the STOP texts webhook with the same path, method and plugins', () => {
  const base = routes.find((x) => x.name === 'webhook-text-events');
  for (const env of ['dev', 'staging', 'prod']) {
    const file = new URL(`../deploy/k8s/overlays/${env}/apps/kong.yml`, import.meta.url);
    const overlay = parse(readFileSync(file, 'utf8'));
    const svc = overlay.services.find((s) => s.name === 'notification');
    const r = svc?.routes.find((x) => x.name === 'webhook-text-events');
    assert.ok(r, `${env}: no webhook-text-events route`);
    assert.deepEqual(shape(r), shape(base), env);
    assert.equal(
      r.plugins.find((p) => p.name === 'request-transformer').config.replace.uri,
      '/v1/webhooks/text-events',
    );
    assert.match(
      svc.url,
      new RegExp(`^http://notification-service\\.taxfiller-${env}\\.svc:8086$`),
    );
  }
});

test('the generated overlays carry their own web origin', () => {
  for (const [env, host] of [
    ['dev', 'dev.taxfiller.localhost'],
    ['staging', 'staging.taxfiller.localhost'],
    ['prod', 'prod.taxfiller.localhost'],
  ]) {
    const file = new URL(`../deploy/k8s/overlays/${env}/apps/kong.yml`, import.meta.url);
    const overlay = parse(readFileSync(file, 'utf8'));
    const cors = overlay.services
      .flatMap((s) => s.routes)
      .map((r) => r.plugins.find((p) => p.name === 'cors'))
      .filter(Boolean);
    assert.equal(
      cors.length,
      4,
      'the four bff routes: /api and the event stream, bearer and cookie',
    );
    for (const c of cors) assert.deepEqual(c.config.origins, [`https://${host}`], env);
  }
});
