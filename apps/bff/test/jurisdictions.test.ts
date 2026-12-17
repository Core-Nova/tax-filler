import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { JurisdictionsClient } from '../src/clients/jurisdictions.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { JurisdictionsService } from '../src/services/jurisdictions.js';
import { MemorySessionStore } from '../src/session.js';
import type { FilingClient, UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs } from './finishHarness.js';

const LISTING = {
  jurisdictions: [
    {
      country: 'BG',
      taxYear: 2026,
      packVersion: '2026.0.17',
      status: 'open',
      currency: 'EUR',
      languages: ['bg', 'en'],
    },
    {
      country: 'BG',
      taxYear: 2025,
      packVersion: '2025.1.0',
      status: 'open',
      currency: 'BGN',
      languages: ['bg', 'en'],
    },
  ],
  default: { country: 'BG', taxYear: 2026 },
};

class FakeRegistry implements JurisdictionsClient {
  tokens: string[] = [];
  reply: UpstreamResponse | 'throw' = { status: 200, body: LISTING };
  async list(token: string) {
    this.tokens.push(token);
    if (this.reply === 'throw') throw new Error('connection refused');
    return this.reply;
  }
}

class FakeFiling {
  opened: unknown[] = [];
  reply: UpstreamResponse = { status: 200, body: {} };
  async createCase(_token: string, request: unknown) {
    this.opened.push(request);
    return this.reply;
  }
  async listCases() {
    return this.reply;
  }
  async getCase() {
    return this.reply;
  }
}

const CLOCK = { now: 1_800_000_000_000 };
let app: FastifyInstance;
let registry: FakeRegistry;
let filing: FakeFiling;
let headers: Record<string, string>;

async function build(ttlMs = 30_000) {
  registry = new FakeRegistry();
  filing = new FakeFiling();
  const config = loadConfig({ LOG_LEVEL: 'silent' });
  const store = new MemorySessionStore(() => CLOCK.now);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER'],
      accessToken: 'access-session',
      refreshToken: 'r',
      accessExpiresAt: CLOCK.now + 600_000,
      csrfToken: CSRF,
      createdAt: CLOCK.now,
      lastSeenAt: CLOCK.now,
    },
    1800,
  );
  app = await buildApp({
    config,
    store,
    oidc,
    filing: filing as unknown as FilingClient,
    documents: unusedDocs,
    jurisdictions: new JurisdictionsService(registry, ttlMs, () => CLOCK.now),
    now: () => CLOCK.now,
  });
  headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };
}

const get = () => app.inject({ method: 'GET', url: '/api/v1/jurisdictions', headers });
const open = (payload: unknown) =>
  app.inject({ method: 'POST', url: '/api/v1/cases', headers, payload: payload as object });
const bg = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  taxYear: 2026,
  jurisdiction: { country: 'BG', taxYear: 2026, packVersion: '2026.0.17', currency: 'EUR' },
  ...over,
});

describe('GET /api/v1/jurisdictions', () => {
  beforeEach(() => build());

  it('needs a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/jurisdictions' });
    expect(res.statusCode).toBe(401);
    expect(registry.tokens).toHaveLength(0);
  });

  it("passes the registry on, asked with the caller's own token", async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/jurisdictions', headers });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(LISTING);
    expect(registry.tokens).toEqual(['access-session']);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('keeps the answer for a short time per caller, then asks again', async () => {
    await get();
    await get();
    expect(registry.tokens).toHaveLength(1);
    CLOCK.now += 31_000;
    await get();
    expect(registry.tokens).toHaveLength(2);
  });

  it('remembers nothing when the registry is down, and says to try again', async () => {
    registry.reply = { status: 503, body: { code: 'engine_unavailable' } };
    const res = await app.inject({ method: 'GET', url: '/api/v1/jurisdictions', headers });
    expect(res.statusCode).toBe(503);
    expect(res.json().code).toBe('engine_unavailable');
    registry.reply = { status: 200, body: LISTING };
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/jurisdictions', headers })).statusCode,
    ).toBe(200);
  });

  it('turns an unreachable registry into a 502 without internals', async () => {
    registry.reply = 'throw';
    const res = await app.inject({ method: 'GET', url: '/api/v1/jurisdictions', headers });
    expect(res.statusCode).toBe(502);
    expect(res.json().code).toBe('upstream_error');
  });
});

describe('POST /api/v1/cases with a jurisdiction', () => {
  beforeEach(() => build());
  it('sends nothing when the person names nothing (filing uses the registry default)', async () => {
    await open({});
    expect(filing.opened).toEqual([{}]);
  });

  it('sends the country in capitals and the year as asked', async () => {
    await open({ country: 'bg', taxYear: 2025 });
    expect(filing.opened).toEqual([{ country: 'BG', taxYear: 2025 }]);
  });

  it.each([{ country: 'BGR' }, { country: '12' }, { taxYear: 1999 }, { taxYear: '2026' }])(
    'refuses %j',
    async (payload) => {
      const res = await open(payload);
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('validation_failed');
      expect(filing.opened).toHaveLength(0);
    },
  );

  it.each([
    [400, 'jurisdiction_not_supported'],
    [400, 'tax_year_not_supported'],
    [409, 'jurisdiction_not_open'],
    [503, 'engine_unavailable'],
  ])('keeps status %i and the code %s of filing-service', async (status, code) => {
    filing.reply = { status, body: { code, detail: 'internal text' } };
    const res = await open({ country: 'DE' });
    expect(res.statusCode).toBe(status);
    expect(res.json().code).toBe(code);
    expect(res.body).not.toContain('internal text');
  });

  it('turns any other server error into a generic 502', async () => {
    filing.reply = { status: 500, body: { code: 'boom' } };
    const res = await open({});
    expect(res.statusCode).toBe(502);
    expect(res.json().code).toBe('upstream_error');
  });
});

describe('the jurisdiction of every case', () => {
  beforeEach(() => build());

  it('adds the pack languages to a created, a read and a listed case', async () => {
    filing.reply = { status: 200, body: bg() };
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/cases',
      headers,
      payload: {},
    });
    expect(created.json().jurisdiction).toEqual({
      country: 'BG',
      taxYear: 2026,
      packVersion: '2026.0.17',
      currency: 'EUR',
      languages: ['bg', 'en'],
    });
    const one = await app.inject({
      method: 'GET',
      url: '/api/v1/cases/3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90',
      headers,
    });
    expect(one.json().jurisdiction.languages).toEqual(['bg', 'en']);
    filing.reply = {
      status: 200,
      body: [
        bg(),
        bg({
          id: 'c2',
          taxYear: 2025,
          jurisdiction: { country: 'BG', taxYear: 2025, currency: 'BGN' },
        }),
      ],
    };
    const list = await app.inject({ method: 'GET', url: '/api/v1/cases', headers });
    expect(
      list.json().map((c: { jurisdiction: { languages: string[] } }) => c.jurisdiction.languages),
    ).toEqual([
      ['bg', 'en'],
      ['bg', 'en'],
    ]);
  });

  it('leaves a case as it is when the registry is down or does not list its pack', async () => {
    filing.reply = { status: 200, body: bg() };
    registry.reply = { status: 503, body: { code: 'engine_unavailable' } };
    const down = await app.inject({ method: 'GET', url: '/api/v1/cases', headers });
    expect(down.statusCode).toBe(200);
    expect(down.json().jurisdiction.languages).toBeUndefined();
    registry.reply = { status: 200, body: { jurisdictions: [], default: null } };
    CLOCK.now += 60_000;
    const unlisted = await app.inject({ method: 'GET', url: '/api/v1/cases', headers });
    expect(unlisted.json().jurisdiction.languages).toBeUndefined();
  });

  it('does not ask the registry for a case without a jurisdiction (an older filing-service)', async () => {
    filing.reply = { status: 200, body: [{ id: 'c1', taxYear: 2026 }] };
    await app.inject({ method: 'GET', url: '/api/v1/cases', headers });
    expect(registry.tokens).toHaveLength(0);
  });
});
