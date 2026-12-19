import type { FastifyInstance } from 'fastify';
import {
  FlagRegistry,
  FlagSnapshotStore,
  REPOSITORY_REGISTRY,
  type FlagDefinition,
  type FlagRule,
  type FlagSnapshot,
  createFlagClient,
} from '@taxfiller/flags';
import { OpenFeature } from '@openfeature/server-sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import type { Identity, OidcClient } from '../src/oidc.js';
import { MemorySessionStore } from '../src/session.js';
import { ClientFlagService } from '../src/services/flags.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

/** A fixed clock (2026-12-09T09:00:00Z): the result does not depend on the hour the test runs. */
const FIXED_NOW = 1_796_806_800_000;

/** Accepts `Bearer ok:<user>` and `Bearer ok:<user>:<ROLE>`; nothing else of the OIDC client is used. */
const oidc = {
  verifyAccessToken: (token: string): Promise<Identity> => {
    const [prefix, user, role] = token.split(':');
    if (prefix !== 'ok' || !user) return Promise.reject(new Error('bad token'));
    return Promise.resolve({ userId: user, roles: [role ?? 'TAX_USER'] });
  },
} as unknown as OidcClient;

const registry = FlagRegistry.fromFile(REPOSITORY_REGISTRY);
const qr = registry.find('documents.qr_handoff') as FlagDefinition;
const network = registry.find('accountant.network') as FlagDefinition;

/** What the fake admin-service answers; null means it is down. */
let snapshot: FlagSnapshot | null = null;
const source = {
  fetch: () => (snapshot ? Promise.resolve(snapshot) : Promise.reject(new Error('admin is down'))),
};
let app: FastifyInstance;
let store: FlagSnapshotStore;

function rule(partial: Partial<FlagRule>): FlagRule {
  return { everyone: false, percentage: null, allowList: [], roles: [], variant: null, ...partial };
}

function snapshotOf(
  revision: number,
  definition: FlagDefinition,
  flagRule: FlagRule,
): FlagSnapshot {
  return { environment: 'dev', revision, flags: [{ definition, rule: flagRule }] };
}

function get(headers: Record<string, string> = {}) {
  return app.inject({ method: 'GET', url: '/api/v1/flags', headers });
}

function bearer(who: string) {
  return { authorization: `Bearer ok:${who}` };
}

async function buildWith(flags?: ClientFlagService) {
  return buildApp({
    config: loadConfig({ LOG_LEVEL: 'silent' }),
    store: new MemorySessionStore(() => FIXED_NOW),
    oidc,
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
    ...(flags ? { flags } : {}),
  });
}

beforeEach(async () => {
  snapshot = null;
  store = new FlagSnapshotStore(registry, source, 'dev');
  app = await buildWith(new ClientFlagService(store, await createFlagClient(store, 'bff-test')));
});

afterEach(async () => {
  await app.close();
  await OpenFeature.clearProviders();
});

describe('GET /api/v1/flags without admin-service', () => {
  it('gives an anonymous caller the registry defaults of the client flags only', async () => {
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({
      flags: {
        'questionnaire.guide': true,
        'questionnaire.question_urls': true,
        'questionnaire.desktop_block_page': true,
        'documents.qr_handoff': false,
        'documents.camera_scanner': false,
        'documents.camera_edge_detection': false,
        'notifications.account_events': false,
        'notifications.push': false,
        'cookies.consent_banner': false,
        'security.biometric_unlock': false,
        'security.screen_privacy': true,
        'account.consent_gate': false,
        'accountant.network': false,
        'accountant.workspace_clients': false,
        'accountant.client_approval_link': false,
        'bff.graphql': false,
        'portal.entity_switcher': false,
        'firm.workspace_frame': false,
        'firm.bank_import': false,
        'billing.statement_matching': false,
        'firm.bookkeeping_bridges': false,
        'support.help_center': false,
        'identity.phone_number': false,
        'ops.product_analytics': false,
      },
      revision: -1,
    });
    expect(res.json().flags['email.reminders']).toBeUndefined();
  });

  it('rejects an invalid bearer token like every other route', async () => {
    expect((await get({ authorization: 'Bearer nonsense' })).statusCode).toBe(401);
  });

  it('does not exist when no flag service is configured', async () => {
    const bare = await buildWith();
    const res = await bare.inject({ method: 'GET', url: '/api/v1/flags' });
    expect(res.statusCode).toBe(404);
    await bare.close();
  });

  it('keeps serving the last snapshot when admin-service goes down', async () => {
    snapshot = snapshotOf(8, qr, rule({ everyone: true }));
    await store.refresh();
    snapshot = null;
    expect(await store.refresh()).toBe(false);
    const res = await get();
    expect(res.json().flags['documents.qr_handoff']).toBe(true);
    expect(res.json().revision).toBe(8);
  });
});

describe('GET /api/v1/flags with targeting', () => {
  it('an allow-listed user gets the flag, another user and an anonymous caller do not', async () => {
    snapshot = snapshotOf(5, qr, rule({ allowList: ['user-1'] }));
    await store.refresh();
    const one = await get(bearer('user-1'));
    expect(one.json().flags['documents.qr_handoff']).toBe(true);
    expect(one.json().revision).toBe(5);
    expect((await get(bearer('user-2'))).json().flags['documents.qr_handoff']).toBe(false);
    expect((await get()).json().flags['documents.qr_handoff']).toBe(false);
  });

  it('uses the roles of the signed-in user', async () => {
    snapshot = snapshotOf(6, network, rule({ roles: ['ACCOUNTANT'] }));
    await store.refresh();
    const accountant = await get(bearer('acc-1:ACCOUNTANT'));
    expect(accountant.json().flags['accountant.network']).toBe(true);
    expect((await get(bearer('user-1'))).json().flags['accountant.network']).toBe(false);
  });

  it('serves everyone-values to an anonymous caller too', async () => {
    snapshot = snapshotOf(7, qr, rule({ everyone: true }));
    await store.refresh();
    expect((await get()).json().flags['documents.qr_handoff']).toBe(true);
  });
});

describe('server-side boolean flags (OP01)', () => {
  const reporting = registry.find('ops.error_reporting') as FlagDefinition;

  it('ops.error_reporting is registered, server side and off by default', async () => {
    expect(reporting).toMatchObject({ type: 'boolean', default: false, client: false });
    const flags = new ClientFlagService(store, await createFlagClient(store, 'bff-test'));
    expect(await flags.enabled('ops.error_reporting')).toBe(false);
    expect((await get()).json().flags['ops.error_reporting']).toBeUndefined();
  });

  it('follows an everyone override and is false for unknown or variant flags', async () => {
    snapshot = snapshotOf(8, reporting, rule({ everyone: true }));
    await store.refresh();
    const flags = new ClientFlagService(store, await createFlagClient(store, 'bff-test'));
    expect(await flags.enabled('ops.error_reporting')).toBe(true);
    expect(await flags.enabled('no.such_flag')).toBe(false);
    expect(await flags.enabled('client.min_version_web')).toBe(false);
  });
});
