import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { JurisdictionsClient } from '../src/clients/jurisdictions.js';
import type { PackUiClient } from '../src/clients/packUi.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { JurisdictionsService } from '../src/services/jurisdictions.js';
import { PackUiService } from '../src/services/packUi.js';
import { MemorySessionStore } from '../src/session.js';
import type { FilingClient, UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs } from './finishHarness.js';

const UI = {
  country: 'BG',
  taxYear: 2026,
  packVersion: '2026.0.18',
  messages: { bg: { 'authority.name': 'НАП' }, en: { 'authority.name': 'NRA' } },
};

class FakeEngine implements PackUiClient {
  calls: { token: string; country: string; year: number }[] = [];
  reply: UpstreamResponse = { status: 200, body: UI };
  async get(token: string, country: string, year: number) {
    this.calls.push({ token, country, year });
    return this.reply;
  }
}

const NOW = 1_800_000_000_000;
let app: FastifyInstance;
let engine: FakeEngine;
let headers: Record<string, string>;

beforeEach(async () => {
  engine = new FakeEngine();
  const config = loadConfig({ LOG_LEVEL: 'silent' });
  const store = new MemorySessionStore(() => NOW);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER'],
      accessToken: 'access-session',
      refreshToken: 'r',
      accessExpiresAt: NOW + 600_000,
      csrfToken: CSRF,
      createdAt: NOW,
      lastSeenAt: NOW,
    },
    1800,
  );
  const registry: JurisdictionsClient = { list: async () => ({ status: 200, body: {} }) };
  app = await buildApp({
    config,
    store,
    oidc,
    filing: {} as unknown as FilingClient,
    documents: unusedDocs,
    jurisdictions: new JurisdictionsService(registry, 0, () => NOW),
    packUi: new PackUiService(engine),
    now: () => NOW,
  });
  headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };
});

const get = (url: string, h?: Record<string, string>) =>
  app.inject({ method: 'GET', url, ...(h ? { headers: h } : {}) });

describe('GET /api/v1/jurisdictions/:country/:year/ui (CY18)', () => {
  it('needs a session', async () => {
    expect((await get('/api/v1/jurisdictions/BG/2026/ui')).statusCode).toBe(401);
    expect(engine.calls).toHaveLength(0);
  });

  it("passes the pack's wording on, asked with the caller's own token", async () => {
    const res = await get('/api/v1/jurisdictions/BG/2026/ui', headers);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(UI);
    expect(engine.calls).toEqual([{ token: 'access-session', country: 'BG', year: 2026 }]);
  });

  it('refuses a country or year that is not one before asking the engine', async () => {
    expect((await get('/api/v1/jurisdictions/bg/2026/ui', headers)).statusCode).toBe(404);
    expect((await get('/api/v1/jurisdictions/BG/20x6/ui', headers)).statusCode).toBe(404);
    expect(engine.calls).toHaveLength(0);
  });

  it('keeps the engine refusal of a country that is not served', async () => {
    engine.reply = { status: 404, body: { code: 'jurisdiction_not_supported' } };
    const res = await get('/api/v1/jurisdictions/DE/2026/ui', headers);
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('jurisdiction_not_supported');
  });
});
