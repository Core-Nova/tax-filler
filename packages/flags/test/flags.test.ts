import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { OpenFeature } from '@openfeature/server-sdk';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FlagRegistry,
  FlagSnapshotStore,
  HttpSnapshotSource,
  InvalidRegistryError,
  REPOSITORY_REGISTRY,
  type EvalContext,
  type FlagDefinition,
  type FlagRule,
  type FlagSnapshot,
  type SnapshotSource,
  bucket,
  clientFlagValues,
  createFlagClient,
  evaluate,
  parseSnapshot,
} from '../src/index.js';

interface Vectors {
  buckets: { flagKey: string; subject: string; bucket: number }[];
  evaluations: {
    name: string;
    definition: {
      key: string;
      type: 'boolean' | 'variant';
      default: boolean | string;
      variants?: string[];
    };
    rule: FlagRule | null;
    context: EvalContext;
    expected: boolean | string;
  }[];
}

const vectors = JSON.parse(
  readFileSync(new URL('../../../flags/test-vectors.json', import.meta.url), 'utf8'),
) as Vectors;

function definition(partial: Partial<FlagDefinition> & { key: string }): FlagDefinition {
  return {
    description: 'd',
    owner: 'o',
    type: 'boolean',
    default: false,
    client: true,
    removeBy: '2030-01-01',
    variants: [],
    ...partial,
  };
}

describe('shared test vectors (the same file libs/flags runs)', () => {
  it('buckets match', () => {
    expect(vectors.buckets.length).toBeGreaterThan(0);
    for (const v of vectors.buckets) expect(bucket(v.flagKey, v.subject)).toBe(v.bucket);
  });

  it('evaluations match', () => {
    expect(vectors.evaluations.length).toBeGreaterThan(0);
    for (const c of vectors.evaluations) {
      const def = definition({ ...c.definition, variants: c.definition.variants ?? [] });
      expect(evaluate(def, c.rule, c.context), c.name).toBe(c.expected);
    }
  });

  it('a 30 percent rollout lands near 30 percent of subjects', () => {
    const rule: FlagRule = {
      everyone: false,
      percentage: 30,
      allowList: [],
      roles: [],
      variant: null,
    };
    const def = definition({ key: 'area.thing' });
    let on = 0;
    for (let i = 1; i <= 2000; i++) {
      if (evaluate(def, rule, { subject: `subject-${i}`, roles: [] }) === true) on++;
    }
    expect(on).toBeGreaterThan(500);
    expect(on).toBeLessThan(700);
  });
});

describe('registry', () => {
  it('reads the repository registry with its flags', () => {
    const registry = FlagRegistry.fromFile(REPOSITORY_REGISTRY);
    const keys = registry.definitions.map((d) => d.key);
    // a sample of long-lived flags (the full list changes with every feature; a fixed list kept going stale)
    expect(keys).toEqual(
      expect.arrayContaining([
        'accountant.network',
        'client.min_version_web',
        'email.reminders',
        'firm.practice',
        'questionnaire.guide',
      ]),
    );
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z]+(\.[a-z0-9_]+)+$/);
    expect(registry.find('questionnaire.guide')?.default).toBe(true);
    expect(registry.find('email.reminders')?.client).toBe(false);
  });

  it('has no flag past its removal date today', () => {
    // test-quality: allow-clock guards the real registry against flags kept past their removal date, which only the real date can show
    expect(FlagRegistry.fromFile(REPOSITORY_REGISTRY).expired(new Date())).toEqual([]);
  });

  it('reports a flag past its removal date and not on the day itself', () => {
    const registry = FlagRegistry.fromFile(REPOSITORY_REGISTRY);
    expect(registry.expired(new Date('2027-03-31T23:00:00Z'))).toEqual([]);
    expect(registry.expired(new Date('2027-04-01T00:00:00Z')).map((d) => d.key)).toEqual([
      'questionnaire.guide',
      'questionnaire.question_urls',
    ]);
  });

  it('refuses a malformed registry and lists every problem', () => {
    const yaml = `
flags:
  Bad: { description: d, owner: o, type: boolean, default: false, client: true, removeBy: '2027-01-01' }
  a.b: { description: d, owner: o, type: number, default: 1, client: true, removeBy: '31.12.2027' }
  a.c: { description: '', owner: o, type: boolean, default: 'yes', client: true, removeBy: '2027-01-01', extra: 1 }
`;
    let error: unknown;
    try {
      FlagRegistry.parse(yaml);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(InvalidRegistryError);
    const message = (error as Error).message;
    expect(message).toContain('Bad: key must be area.behaviour');
    expect(message).toContain('a.b: type must be boolean or variant');
    expect(message).toContain('a.b: removeBy must be a quoted ISO date');
    expect(message).toContain('a.c: description is required');
    expect(message).toContain('a.c: unknown field extra');
    expect(message).toContain('a.c: a boolean flag has a boolean default');
    expect(() => FlagRegistry.parse('nothing: here')).toThrow(InvalidRegistryError);
  });
});

const registry = FlagRegistry.fromFile(REPOSITORY_REGISTRY);
const qr = registry.find('documents.qr_handoff') as FlagDefinition;
const network = registry.find('accountant.network') as FlagDefinition;
const DOWN = () => Promise.reject(new Error('admin-service is down'));
let next: () => Promise<FlagSnapshot> = DOWN;
const source: SnapshotSource = { fetch: () => next() };

function rule(partial: Partial<FlagRule>): FlagRule {
  return { everyone: false, percentage: null, allowList: [], roles: [], variant: null, ...partial };
}

function snapshotOf(revision: number, ...flags: FlagSnapshot['flags']): FlagSnapshot {
  return { environment: 'dev', revision, flags };
}

function serve(snapshot: FlagSnapshot) {
  next = () => Promise.resolve(snapshot);
}

afterEach(async () => {
  next = DOWN;
  await OpenFeature.clearProviders();
});

describe('snapshot store and provider', () => {
  it('uses the registry defaults while admin-service is down', async () => {
    const store = new FlagSnapshotStore(registry, source, 'dev');
    expect(await store.refresh()).toBe(false);
    expect(store.current().revision).toBe(FlagSnapshotStore.NO_REVISION);
    const client = await createFlagClient(store);
    expect(await client.getBooleanValue('questionnaire.guide', false)).toBe(true);
    expect(await client.getBooleanValue('documents.qr_handoff', true)).toBe(false);
  });

  it('uses a fetched snapshot and keeps it when a later fetch fails', async () => {
    const store = new FlagSnapshotStore(registry, source, 'dev');
    serve(snapshotOf(7, { definition: qr, rule: rule({ allowList: ['user-1'] }) }));
    expect(await store.refresh()).toBe(true);
    const client = await createFlagClient(store);
    const key = 'documents.qr_handoff';
    expect(await client.getBooleanValue(key, false, { targetingKey: 'user-1' })).toBe(true);
    expect(await client.getBooleanValue(key, false, { targetingKey: 'user-2' })).toBe(false);
    next = DOWN;
    expect(await store.refresh()).toBe(false);
    expect(store.current().revision).toBe(7);
    expect(await client.getBooleanValue(key, false, { targetingKey: 'user-1' })).toBe(true);
  });

  it('keeps the default of a registry flag the snapshot lacks', async () => {
    const store = new FlagSnapshotStore(registry, source, 'dev');
    serve(snapshotOf(1, { definition: qr, rule: null }));
    await store.refresh();
    const client = await createFlagClient(store);
    expect(await client.getBooleanValue('questionnaire.guide', false)).toBe(true);
  });

  it('takes roles from the evaluation context', async () => {
    const store = new FlagSnapshotStore(registry, source, 'dev');
    serve(snapshotOf(2, { definition: network, rule: rule({ roles: ['ADMIN'] }) }));
    await store.refresh();
    const client = await createFlagClient(store);
    const key = 'accountant.network';
    const admin = { targetingKey: 'u', roles: ['TAX_USER', 'ADMIN'] };
    expect(await client.getBooleanValue(key, false, admin)).toBe(true);
    expect(await client.getBooleanValue(key, false, { targetingKey: 'u' })).toBe(false);
    expect(await client.getBooleanValue(key, false)).toBe(false);
  });

  it('returns the callers default with an error for an unknown flag or a wrong type', async () => {
    const client = await createFlagClient(new FlagSnapshotStore(registry, source, 'dev'));
    const missing = await client.getBooleanDetails('no.such_flag', true);
    expect(missing.value).toBe(true);
    expect(missing.errorCode).toBe('FLAG_NOT_FOUND');
    const mismatch = await client.getStringDetails('questionnaire.guide', 'x');
    expect(mismatch.value).toBe('x');
    expect(mismatch.errorCode).toBe('TYPE_MISMATCH');
  });

  it('gives only client flags to clientFlagValues, evaluated for the subject', async () => {
    const store = new FlagSnapshotStore(registry, source, 'dev');
    serve(snapshotOf(3, { definition: qr, rule: rule({ allowList: ['user-1'] }) }));
    await store.refresh();
    const client = await createFlagClient(store);
    const anonymous = await clientFlagValues(store, client, { subject: null, roles: [] });
    expect(Object.keys(anonymous).sort()).toEqual([
      'account.consent_gate',
      'accountant.client_approval_link',
      'accountant.network',
      'accountant.workspace_clients',
      'bff.graphql',
      'cookies.consent_banner',
      'documents.camera_edge_detection',
      'documents.camera_scanner',
      'documents.qr_handoff',
      'firm.bank_import',
      'firm.bookkeeping_bridges',
      'firm.workspace_frame',
      'identity.phone_number',
      'notifications.account_events',
      'notifications.push',
      'ops.product_analytics',
      'portal.entity_switcher',
      'questionnaire.desktop_block_page',
      'questionnaire.guide',
      'questionnaire.question_urls',
      'support.help_center',
    ]);
    expect(anonymous['email.reminders']).toBeUndefined();
    expect(anonymous['documents.qr_handoff']).toBe(false);
    const user = await clientFlagValues(store, client, { subject: 'user-1', roles: [] });
    expect(user['documents.qr_handoff']).toBe(true);
  });
});

const wireFlag = {
  key: 'area.thing',
  description: 'd',
  owner: 'o',
  type: 'boolean',
  default: false,
  client: true,
  removeBy: '2027-01-01',
  variants: [],
  rule: { everyone: false, percentage: 25, allowList: ['u1'], roles: ['ADMIN'], variant: null },
};
const wireVariant = { ...wireFlag, key: 'area.mode', type: 'variant', default: 'a', rule: null };

function serveHttp(respond: () => number) {
  const calls: { auth: string | undefined }[] = [];
  const server = createServer((req, res) => {
    calls.push({ auth: req.headers.authorization });
    res.statusCode = respond();
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ environment: 'dev', revision: 9, flags: [] }));
  });
  return new Promise<{ url: string; calls: typeof calls; close: () => Promise<unknown> }>(
    (resolve) =>
      server.listen(0, '127.0.0.1', () =>
        resolve({
          url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
          calls,
          close: () => new Promise((done) => server.close(done)),
        }),
      ),
  );
}

describe('snapshot wire format and http source', () => {
  it('parses what admin-service sends', () => {
    const parsed = parseSnapshot({
      environment: 'dev',
      revision: 4,
      flags: [wireFlag, wireVariant],
    });
    expect(parsed.revision).toBe(4);
    expect(parsed.flags[0]?.rule).toEqual(
      rule({ percentage: 25, allowList: ['u1'], roles: ['ADMIN'] }),
    );
    expect(parsed.flags[1]?.definition.default).toBe('a');
    expect(parsed.flags[1]?.rule).toBeNull();
  });

  it('the http source sends the bearer token and fails on a non-200 answer', async () => {
    let status = 200;
    const server = await serveHttp(() => status);
    try {
      const http = new HttpSnapshotSource(server.url, () => 'service-token');
      expect((await http.fetch()).revision).toBe(9);
      expect(server.calls[0]?.auth).toBe('Bearer service-token');
      status = 403;
      await expect(http.fetch()).rejects.toThrow('403');
      expect(await new FlagSnapshotStore(registry, http, 'dev').refresh()).toBe(false);
    } finally {
      await server.close();
    }
  });
});
