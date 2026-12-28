// The container stack (docker-compose.apps.yml) is generated from the cluster manifests: up to date, complete, local only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FILE, render, stackDocument } from './compose-gen.mjs';
import { containerEnv, containerHost, runOverride } from './lib/compose-apps.mjs';

const doc = stackDocument();
const text = render();

const secret = (key) => ({ valueFrom: { secretKeyRef: { key } } });

test('the committed file is what the generator writes (pnpm stack:gen)', () => {
  assert.equal(readFileSync(FILE, 'utf8').replaceAll('\r\n', '\n'), text);
});

test('no container points at the cluster or at its own localhost', () => {
  for (const [name, { environment = {} }] of Object.entries(doc.services)) {
    for (const [key, value] of Object.entries(environment)) {
      assert.doesNotMatch(value, /taxfiller\.localhost|\.svc\b|\$\(/, `${name} ${key}`);
      if (key !== 'S3_PUBLIC_ENDPOINT') assert.doesNotMatch(value, /localhost/, `${name} ${key}`);
    }
  }
});

test('every address in a container names a container and its port', () => {
  const stores = { postgres: 5432, redis: 6379, nats: 4222, s3: 8333, mailpit: 1025, clamav: 3310 };
  for (const [name, { environment = {} }] of Object.entries(doc.services)) {
    for (const url of Object.values(environment)
      .join(' ')
      .match(/\/\/[a-z0-9-]+:\d+/g) ?? []) {
      const [, host, port] = /\/\/(.+):(\d+)/.exec(url);
      if (host === 'localhost') continue;
      const listens = stores[host] ?? doc.services[host]?.ports?.[0].split(':').pop();
      assert.equal(Number(port), Number(listens), `${name}: ${url}`);
    }
  }
});

test('ports are published on this computer only, each once', () => {
  const ports = Object.values(doc.services).flatMap((s) => s.ports ?? []);
  assert.ok(ports.every((p) => p.startsWith('127.0.0.1:')));
  assert.equal(new Set(ports).size, ports.length);
});

test('containers run as in the cluster: read-only, no capabilities, a memory limit, a health check', () => {
  for (const [name, s] of Object.entries(doc.services)) {
    assert.equal(s.read_only, true, name);
    assert.deepEqual(s.cap_drop, ['ALL'], name);
    assert.match(s.mem_limit, /^\d+[mg]$/, name);
    if (s.ports) assert.ok(s.healthcheck, name);
  }
});

test('containerEnv: hosts, development secrets, expansion; optional and unknown Secrets are left to the service', () => {
  assert.equal(containerHost('http://seaweedfs.taxfiller-data.svc:8333'), 'http://s3:8333');
  const env = containerEnv(
    'billing-service',
    { A_URL: 'http://b.taxfiller.svc:1', COOKIE_SECURE: 'true' },
    [
      { name: 'P', ...secret('REDIS_PASSWORD') },
      { name: 'R', value: 'redis://:$(P)@redis.taxfiller-data.svc:6379' },
      { name: 'N', ...secret('NATS_PASSWORD_TAX_ENGINE') },
      { name: 'K', ...secret('FILING_FIELD_KEYS') },
    ],
  );
  assert.deepEqual(env, {
    A_URL: 'http://b:1',
    P: '${REDIS_PASSWORD:-dev-redis}',
    R: 'redis://:${REDIS_PASSWORD:-dev-redis}@redis:6379',
    N: 'dev-nats-tax-engine',
  });
});

test('runOverride: nothing by default, flags of the shell, everything on with e2e, container addresses kept', () => {
  assert.deepEqual(runOverride(doc), { services: {} });
  assert.deepEqual(runOverride(doc, { user: '501:20' }).services, {
    'identity-service': { user: '501:20' },
  });
  const shell = { PRACTICE_FLAGS_ENABLED: 'firm.practice', ENGINE_FLAGS_ENABLED: 'x' };
  const set = runOverride(doc, { shell }).services;
  assert.deepEqual(set['practice-service'].environment, {
    PRACTICE_FLAGS_ENABLED: 'firm.practice',
  });
  assert.deepEqual(set['tax-engine'].environment, { ENGINE_FLAGS_ENABLED: 'x' });
  const all = runOverride(doc, { e2e: true }).services;
  assert.match(all['document-service'].environment.DOCUMENT_FLAGS_ENABLED, /firm\.files/);
  assert.equal(
    all['document-worker-bg'].environment.DOCUMENT_FLAGS_ENABLED,
    all['document-service'].environment.DOCUMENT_FLAGS_ENABLED,
  );
  assert.equal(all['admin-service'].environment.ADMIN_DEV_FLAGS_ON, 'client');
  assert.equal(all['work-service'].environment.WORK_TOKEN_URL, undefined);
  assert.equal(all['practice-service'].environment.PRACTICE_TOKEN_URI, undefined);
});
