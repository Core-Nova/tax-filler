import type { FastifyInstance } from 'fastify';
import {
  FlagRegistry,
  FlagSnapshotStore,
  REPOSITORY_REGISTRY,
  type FlagDefinition,
  type FlagSnapshot,
  createFlagClient,
} from '@taxfiller/flags';
import { OpenFeature } from '@openfeature/server-sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { compareVersions, parseVersion } from '../src/clientVersion.js';
import { loadConfig } from '../src/config.js';
import type { OidcClient } from '../src/oidc.js';
import { MemorySessionStore } from '../src/session.js';
import { ClientFlagService } from '../src/services/flags.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

/** A fixed clock (2026-12-09T09:00:00Z): the result does not depend on the hour the test runs. */
const FIXED_NOW = 1_796_806_800_000;

const registry = FlagRegistry.fromFile(REPOSITORY_REGISTRY);
const minimumOf = (platform: string) =>
  registry.find(`client.min_version_${platform}`) as FlagDefinition;

/** The admin snapshot: every platform requires 0.3.0 unless the test says otherwise. */
function snapshotWith(minimum: string): FlagSnapshot {
  const rule = { everyone: true, percentage: null, allowList: [], roles: [], variant: minimum };
  return {
    environment: 'dev',
    revision: 1,
    flags: ['ios', 'android', 'web'].map((p) => ({ definition: minimumOf(p), rule })),
  };
}

let app: FastifyInstance;
let store: FlagSnapshotStore;
let snapshot: FlagSnapshot | null;
const source = {
  fetch: () => (snapshot ? Promise.resolve(snapshot) : Promise.reject(new Error('admin is down'))),
};

beforeEach(async () => {
  snapshot = snapshotWith('0.3.0');
  store = new FlagSnapshotStore(registry, source, 'dev');
  await store.refresh();
  app = await buildApp({
    config: loadConfig({ LOG_LEVEL: 'silent' }),
    store: new MemorySessionStore(() => FIXED_NOW),
    oidc: {} as OidcClient,
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
    flags: new ClientFlagService(store, await createFlagClient(store, 'bff-version-test')),
  });
});

afterEach(async () => {
  await app.close();
  await OpenFeature.clearProviders();
});

function call(url: string, headers: Record<string, string>) {
  return app.inject({ method: 'GET', url, headers });
}

const ME = '/api/v1/me';

describe('client version check', () => {
  it('answers 426 client_update_required for an older version', async () => {
    const res = await call(ME, { 'x-client-version': '0.2.9', 'x-client-platform': 'ios' });
    expect(res.statusCode).toBe(426);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({
      status: 426,
      code: 'client_update_required',
      type: 'https://taxfiller.example/problems/client_update_required',
    });
    expect(res.json().requestId).toBeTruthy();
  });

  it('compares numbers, not text: 0.10.0 is newer than 0.3.0', async () => {
    const res = await call(ME, { 'x-client-version': '0.10.0', 'x-client-platform': 'android' });
    expect(res.statusCode).toBe(401);
  });

  it('lets the equal version through', async () => {
    const res = await call(ME, { 'x-client-version': '0.3.0', 'x-client-platform': 'web' });
    expect(res.statusCode).toBe(401); // not signed in: the request reached the route
  });

  it('lets a newer version through', async () => {
    const res = await call(ME, { 'x-client-version': '1.0.0', 'x-client-platform': 'ios' });
    expect(res.statusCode).toBe(401);
  });

  it('lets a request without the version header through', async () => {
    expect((await call(ME, {})).statusCode).toBe(401);
    expect((await call(ME, { 'x-client-platform': 'ios' })).statusCode).toBe(401);
  });

  it('lets a request through when the version or platform is not understood', async () => {
    expect(
      (await call(ME, { 'x-client-version': 'old', 'x-client-platform': 'ios' })).statusCode,
    ).toBe(401);
    expect(
      (await call(ME, { 'x-client-version': '0.1.0', 'x-client-platform': 'tv' })).statusCode,
    ).toBe(401);
    expect((await call(ME, { 'x-client-version': '0.1.0' })).statusCode).toBe(401);
  });

  it('uses the minimum of the platform that is named', async () => {
    snapshot = {
      ...snapshotWith('0.3.0'),
      flags: [
        {
          definition: minimumOf('ios'),
          rule: { everyone: true, percentage: null, allowList: [], roles: [], variant: '1.0.0' },
        },
      ],
    };
    await store.refresh();
    const old = { 'x-client-version': '0.5.0' };
    expect((await call(ME, { ...old, 'x-client-platform': 'ios' })).statusCode).toBe(426);
    expect((await call(ME, { ...old, 'x-client-platform': 'android' })).statusCode).toBe(401);
  });

  it('serves everyone while the minimum is the default 0.0.0 (admin-service down, no snapshot)', async () => {
    snapshot = null;
    store = new FlagSnapshotStore(registry, source, 'dev');
    const fresh = await buildApp({
      config: loadConfig({ LOG_LEVEL: 'silent' }),
      store: new MemorySessionStore(() => FIXED_NOW),
      oidc: {} as OidcClient,
      filing: {} as FilingClient,
      documents: {} as DocumentClient,
      flags: new ClientFlagService(store, await createFlagClient(store, 'bff-version-test-2')),
    });
    const res = await fresh.inject({
      method: 'GET',
      url: ME,
      headers: { 'x-client-version': '0.0.1', 'x-client-platform': 'ios' },
    });
    expect(res.statusCode).toBe(401);
    await fresh.close();
  });

  it.each(['/api/v1/health', '/api/v1/flags', '/api/v1/version'])('exempts %s', async (url) => {
    const res = await call(url, { 'x-client-version': '0.0.1', 'x-client-platform': 'ios' });
    expect(res.statusCode).not.toBe(426);
  });

  it('allows the version headers in a preflight from the app origin', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: ME,
      headers: { origin: new URL(loadConfig({ LOG_LEVEL: 'silent' }).APP_URL).origin },
    });
    expect(res.headers['access-control-allow-headers']).toContain('x-client-version');
    expect(res.headers['access-control-allow-headers']).toContain('x-client-platform');
  });
});

describe('version helpers', () => {
  it('parses semantic versions and ignores pre-release parts', () => {
    expect(parseVersion('1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('1.2.3-beta.1+build5')).toEqual([1, 2, 3]);
    expect(parseVersion('1.2')).toBeNull();
    expect(parseVersion('')).toBeNull();
  });

  it('orders by major, then minor, then patch', () => {
    expect(compareVersions([1, 0, 0], [0, 9, 9])).toBeGreaterThan(0);
    expect(compareVersions([0, 2, 0], [0, 10, 0])).toBeLessThan(0);
    expect(compareVersions([0, 1, 1], [0, 1, 1])).toBe(0);
  });
});
