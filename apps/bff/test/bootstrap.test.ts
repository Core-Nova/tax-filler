// GET /api/v1/bootstrap (GQ06): the entry gates' answers in one call, each part on its own.
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryPortalAccessStore } from '../src/clients/portalAccessStore.js';
import { sessionCookieName } from '../src/config.js';
import type { PortalAccessChanged } from '../src/models/portal.js';
import type { ClientFlags } from '../src/services/flags.js';
import { BootstrapService } from '../src/services/bootstrap.js';
import { FirmAccountService } from '../src/services/firmAccount.js';
import { FirmScreenService } from '../src/services/firmScreens.js';
import { PortalService } from '../src/services/portal.js';
import { RecordProxy } from '../src/services/records.js';
import { MemorySessionStore } from '../src/session.js';
import { CSRF, unusedDocs } from './finishHarness.js';
import {
  FIRM,
  FakeFirmUpstream,
  KEY,
  MEMBER,
  START,
  config,
  firmOidc,
  jwt,
  memberToken,
} from './firmHarness.js';
import { OpenApiContract } from './contract/openapi.js';

const contract = new OpenApiContract('bff.yaml');
const cookie = `${sessionCookieName(config)}=sess-1`;
const contactToken = jwt({ ws: FIRM, ws_roles: ['contact'] });
const CONTACT = '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a';
const IDENTITY_FIRM = {
  id: FIRM,
  name: 'Sample Accounting Ltd',
  defaultLanguage: 'bg',
  timezone: 'Europe/Sofia',
  mailDomain: null,
  version: 1,
};
const FLAGS: ClientFlags = { flags: { 'documents.qr_handoff': true }, revision: 3 };

const access = (): PortalAccessChanged => ({
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f',
  clientId: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
  contactId: CONTACT,
  accountId: MEMBER,
  active: true,
  rights: ['upload'],
  entityIds: [],
});

interface Options {
  token?: string;
  flags?: () => Promise<ClientFlags>;
  signedIn?: boolean;
  withFirm?: boolean;
}

let app: FastifyInstance;
let upstream: FakeFirmUpstream;
let portalAccess: MemoryPortalAccessStore;

async function build(options: Options = {}) {
  const store = new MemorySessionStore(() => START);
  await store.set(
    {
      id: 'sess-1',
      userId: MEMBER,
      roles: ['TAX_USER'],
      accessToken: options.token ?? jwt({}),
      refreshToken: 'r',
      accessExpiresAt: START + 3_600_000,
      csrfToken: CSRF,
      createdAt: START,
      lastSeenAt: START,
    },
    1800,
  );
  upstream = new FakeFirmUpstream();
  portalAccess = new MemoryPortalAccessStore();
  const flags = options.flags ?? (() => Promise.resolve(FLAGS));
  app = await buildApp({
    config,
    store,
    oidc: firmOidc,
    filing: {} as never,
    documents: unusedDocs,
    now: () => START,
    flags: { forSubject: flags } as never,
    firm: {
      records: new RecordProxy(upstream),
      screens: new FirmScreenService(upstream, { timeoutMs: 50 }),
      account: new FirmAccountService(upstream, 50),
      today: () => '2026-12-09',
    },
    portal: new PortalService(upstream, portalAccess, { timeoutMs: 50, now: () => START }),
  });
}

const get = (headers: Record<string, string> = { cookie }) =>
  app.inject({ method: 'GET', url: '/api/v1/bootstrap', headers });

afterEach(async () => {
  await app.close();
});

describe('GET /api/v1/bootstrap', () => {
  it('answers 401 without a session', async () => {
    await build();
    const res = await get({});
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('unauthenticated');
    contract.check('get', '/api/v1/bootstrap', res);
  });

  it('a taxpayer gets me and the flags, and none for firm and portal', async () => {
    await build();
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json();
    expect(body.me.status).toBe('ok');
    expect(body.me.value).toMatchObject({ id: MEMBER, via: 'cookie', tier: 'personal' });
    expect(body.me.value.csrfToken).toBe(CSRF);
    expect(body.flags).toEqual({ status: 'ok', value: FLAGS });
    expect(body.firm).toEqual({ status: 'none' });
    expect(body.portal).toEqual({ status: 'none' });
    // the same person as the separate endpoint says
    const me = await app.inject({ method: 'GET', url: '/api/v1/me', headers: { cookie } });
    expect(body.me.value).toEqual(me.json());
    contract.check('get', '/api/v1/bootstrap', res);
    expect(upstream.seen).toEqual([]);
  });

  it('a firm member gets the firm part, equal to GET /api/firm/v1/me', async () => {
    await build({ token: memberToken });
    upstream.answers['identity GET /v1/firms/current'] = {
      status: 200,
      body: IDENTITY_FIRM,
    };
    const res = await get();
    const body = res.json();
    expect(body.firm.status).toBe('ok');
    expect(body.firm.value).toMatchObject({
      memberId: MEMBER,
      firmId: FIRM,
      roles: ['accountant'],
    });
    const separate = await app.inject({
      method: 'GET',
      url: '/api/firm/v1/me',
      headers: { cookie },
    });
    expect(body.firm.value).toEqual(separate.json());
    expect(body.portal).toEqual({ status: 'none' });
    contract.check('get', '/api/v1/bootstrap', res);
  });

  it('a firm refusal (identity 403) is none, not an error', async () => {
    await build({ token: memberToken });
    upstream.answers['identity GET /v1/firms/current'] = {
      status: 403,
      body: { type: 'x', title: 'Forbidden', status: 403, code: 'member_inactive' },
    };
    expect((await get()).json().firm).toEqual({ status: 'none' });
  });

  it('a portal contact gets the contact id', async () => {
    await build({ token: contactToken });
    await portalAccess.apply(access());
    const res = await get();
    expect(res.json().portal).toEqual({ status: 'ok', value: { contactId: CONTACT } });
    expect(res.json().firm).toEqual({ status: 'none' });
    contract.check('get', '/api/v1/bootstrap', res);
  });

  it('a contact token without an active access is none', async () => {
    await build({ token: contactToken });
    expect((await get()).json().portal).toEqual({ status: 'none' });
  });
});

describe('GET /api/v1/bootstrap: a part that fails', () => {
  it('a failing flag service makes only flags unavailable', async () => {
    await build({ token: memberToken, flags: () => Promise.reject(new Error('admin down')) });
    const res = await get();
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.flags).toEqual({ status: 'unavailable', code: 'upstream_error' });
    expect(body.me.status).toBe('ok');
    expect(body.firm.status).toBe('ok');
    contract.check('get', '/api/v1/bootstrap', res);
  });

  it('a slow flag service is upstream_timeout', async () => {
    const timeout = Object.assign(new Error('aborted'), { name: 'TimeoutError' });
    await build({ flags: () => Promise.reject(timeout) });
    expect((await get()).json().flags).toEqual({ status: 'unavailable', code: 'upstream_timeout' });
  });

  it('identity not answering leaves the firm member in, with partial, as /firm/v1/me does', async () => {
    await build({ token: memberToken });
    upstream.answers['identity GET /v1/firms/current'] = 'throw';
    const res = await get();
    expect(res.json().firm.status).toBe('ok');
    expect(res.json().firm.value.partial).toEqual(['firm']);
    expect(res.json().me.status).toBe('ok');
  });

  it('a failing portal store makes only the portal part unavailable', async () => {
    await build({ token: contactToken });
    portalAccess.accessesOf = () => Promise.reject(new Error('store down'));
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json().portal).toEqual({ status: 'unavailable', code: 'upstream_error' });
    expect(res.json().flags.status).toBe('ok');
    contract.check('get', '/api/v1/bootstrap', res);
  });

  it('a failing acting lookup makes only me unavailable', async () => {
    await build();
    const acting = { current: () => Promise.reject(new Error('delegation down')) };
    const service = new BootstrapService({
      maxSessionMs: 1000,
      acting,
      flags: { forSubject: () => Promise.resolve(FLAGS) },
    });
    const answer = await service.bootstrap({
      userId: MEMBER,
      roles: [],
      via: 'cookie',
      token: jwt({}),
      session: { id: 's' } as never,
    });
    expect(answer.me).toEqual({ status: 'unavailable', code: 'upstream_error' });
    expect(answer.flags.status).toBe('ok');
    expect(answer.firm).toEqual({ status: 'none' });
  });

  it('a firm read that throws is only the firm part unavailable', async () => {
    await build();
    const service = new BootstrapService({
      maxSessionMs: 1000,
      firm: { me: () => Promise.reject(new Error('boom')) },
    });
    const answer = await service.bootstrap({
      userId: MEMBER,
      roles: [],
      via: 'bearer',
      token: memberToken,
    });
    expect(answer.firm).toEqual({ status: 'unavailable', code: 'upstream_error' });
    expect(answer.me.status).toBe('ok');
    expect(answer.flags).toEqual({ status: 'unavailable', code: 'not_available' });
  });
});
