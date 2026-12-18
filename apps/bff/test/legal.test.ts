import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { LegalClient, LegalUpstreamDocument } from '../src/clients/legal.js';
import { loadConfig } from '../src/config.js';
import { LegalService } from '../src/services/legal.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const ETAG = '"terms-bg-2026-12"';
const INDEX = {
  defaultLanguage: 'bg',
  documents: [
    { document: 'terms', version: '2026-12', effective: '2026-12-01', languages: ['bg', 'en'] },
  ],
};

class FakeIdentity implements LegalClient {
  calls: { document: string; lang: string | undefined; ifNoneMatch: string | undefined }[] = [];
  reply: LegalUpstreamDocument | 'throw' = {
    status: 200,
    markdown: '# Общи условия\n\nТекст.',
    etag: ETAG,
    version: '2026-12',
    effective: '2026-12-01',
    language: 'bg',
  };
  async index(): Promise<UpstreamResponse> {
    return { status: 200, body: INDEX };
  }
  async document(document: string, lang: string | undefined, ifNoneMatch: string | undefined) {
    this.calls.push({ document, lang, ifNoneMatch });
    if (this.reply === 'throw') throw new Error('connection refused');
    if (ifNoneMatch && this.reply.etag === ifNoneMatch) return { status: 304, etag: ifNoneMatch };
    return this.reply;
  }
}

let app: FastifyInstance;
let identity: FakeIdentity;

beforeEach(async () => {
  identity = new FakeIdentity();
  app = await buildApp({
    config: loadConfig({ LOG_LEVEL: 'silent' }),
    store: new MemorySessionStore(() => 1_800_000_000_000),
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    legal: new LegalService(identity),
  });
});

const get = (url: string, headers: Record<string, string> = {}) =>
  app.inject({ method: 'GET', url, headers });

describe('GET /api/v1/legal/:document', () => {
  it('needs no session and returns the text with version, date and ETag', async () => {
    const res = await get('/api/v1/legal/terms?lang=bg');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      document: 'terms',
      language: 'bg',
      version: '2026-12',
      effective: '2026-12-01',
      markdown: '# Общи условия\n\nТекст.',
    });
    expect(res.headers.etag).toBe(ETAG);
    expect(res.headers['cache-control']).toContain('max-age=300');
  });

  it('answers 304 to a matching If-None-Match and revalidates upstream with the ETag it knows', async () => {
    await get('/api/v1/legal/terms');
    const res = await get('/api/v1/legal/terms', { 'if-none-match': ETAG });
    expect(res.statusCode).toBe(304);
    expect(identity.calls[1]?.ifNoneMatch).toBe(ETAG);
  });

  it('serves the kept text when identity is down, and 502 when it never answered', async () => {
    expect((await get('/api/v1/legal/privacy')).statusCode).toBe(200);
    identity.reply = 'throw';
    expect((await get('/api/v1/legal/privacy')).statusCode).toBe(200);
    const res = await get('/api/v1/legal/cookies');
    expect(res.statusCode).toBe(502);
    expect(res.json().code).toBe('upstream_error');
  });

  it('refuses an unknown document or language without calling identity', async () => {
    expect((await get('/api/v1/legal/secret')).json().code).toBe('legal_document_not_found');
    const res = await get('/api/v1/legal/terms?lang=fr');
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('legal_language_not_found');
    expect(identity.calls).toHaveLength(0);
  });

  it("relays identity's refusal code", async () => {
    identity.reply = { status: 404, code: 'legal_language_not_found' };
    const res = await get('/api/v1/legal/terms');
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('legal_language_not_found');
  });
});

describe('GET /api/v1/legal', () => {
  it('lists the documents in force without a session', async () => {
    const res = await get('/api/v1/legal');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(INDEX);
  });
});
