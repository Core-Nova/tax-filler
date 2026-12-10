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
const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = (kid) => ({ ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' });

test('uses the declarative format and no database', () => {
  assert.equal(config._format_version, '3.0');
});

test('only the bff and identity-service are upstreams, and only on the cluster hosts', () => {
  const urls = config.services.map((s) => s.url).sort();
  assert.deepEqual(urls, [
    'http://bff.taxfiller.svc:8080',
    'http://identity-service.taxfiller.svc:8081',
  ]);
});

test('the public paths are exactly the known ones, each matched on a path boundary', () => {
  const paths = routes.flatMap((r) => r.paths).sort();
  assert.deepEqual(paths, [
    '~/(oauth2|logout|userinfo|connect)(/|$)',
    '~/\\.well-known(/|$)',
    '~/api(/|$)',
    '~/api(/|$)',
    '~/login(/|$)',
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
  for (const name of ['bff-api', 'bff-api-bearer', 'identity-login']) {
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
