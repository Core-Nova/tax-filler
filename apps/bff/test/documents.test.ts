import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { OidcClient } from '../src/oidc.js';
import { MemorySessionStore } from '../src/session.js';
import type {
  BinaryResponse,
  CreateDocumentRequest,
  DocumentClient,
  FilingClient,
  UpstreamResponse,
} from '../src/upstream.js';

type Call = { op: string; token: string; args: unknown[] };
type Answers = Record<string, UpstreamResponse | 'throw'>;

/** Records calls and answers per operation; 'throw' simulates a service that is down. */
class Fake {
  calls: Call[] = [];
  by: Answers = {};
  protected pick(op: string, token: string, ...args: unknown[]) {
    this.calls.push({ op, token, args });
    const r = this.by[op];
    if (r === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(r ?? { status: 200, body: { ok: true } });
  }
}

class FakeFiling extends Fake implements FilingClient {
  createCase(token: string, request: unknown) {
    return this.pick('createCase', token, request);
  }
  listCases(token: string) {
    return this.pick('listCases', token);
  }
  interview(token: string, id: string, at?: string) {
    return this.pick('interview', token, id, at);
  }
  answer(
    token: string,
    id: string,
    key: string,
    value: unknown,
    o: { ifMatch: string | undefined },
  ) {
    return this.pick('answer', token, id, key, value, o.ifMatch);
  }
  getCase(token: string, id: string) {
    return this.pick('getCase', token, id);
  }
  requiredDocuments(token: string, id: string) {
    return this.pick('requiredDocuments', token, id);
  }
  caseDocuments(token: string, id: string) {
    return this.pick('caseDocuments', token, id);
  }
  proposal(token: string, id: string, doc: string) {
    return this.pick('proposal', token, id, doc);
  }
  confirm(
    token: string,
    id: string,
    doc: string,
    fields: Record<string, unknown>,
    ifMatch: string | undefined,
  ) {
    return this.pick('confirm', token, id, doc, fields, ifMatch);
  }
  manual(token: string, id: string, doc: string, body: unknown) {
    return this.pick('manual', token, id, doc, body);
  }
  documentFields(token: string, id: string, docType: string) {
    return this.pick('documentFields', token, id, docType);
  }
  documentValues(token: string, id: string, doc: string) {
    return this.pick('documentValues', token, id, doc);
  }
  removeDocument(token: string, id: string, doc: string, ifMatch: string | undefined) {
    return this.pick('removeDocument', token, id, doc, ifMatch);
  }
}

class FakeDocuments extends Fake implements DocumentClient {
  image: BinaryResponse = { status: 200, contentType: 'image/png', body: Buffer.from([1, 2, 3]) };
  list(token: string, caseId: string) {
    return this.pick('list', token, caseId);
  }
  create(token: string, body: CreateDocumentRequest) {
    return this.pick('create', token, body);
  }
  complete(token: string, id: string) {
    return this.pick('complete', token, id);
  }
  get(token: string, id: string) {
    return this.pick('get', token, id);
  }
  remove(token: string, id: string) {
    return this.pick('remove', token, id);
  }
  async pageImage(token: string, id: string, page: number) {
    this.calls.push({ op: 'pageImage', token, args: [id, page] });
    return this.image;
  }
}

const oidc: OidcClient = {
  authorizeUrl: () => '',
  exchangeCode: async () => {
    throw new Error('unused');
  },
  refresh: async () => {
    throw new Error('unused');
  },
  verifyAccessToken: async (token) => {
    if (!token.startsWith('access-')) throw new Error('bad token');
    return { userId: 'user-1', roles: ['TAX_USER'] };
  },
  register: async () => ({ status: 202, body: {} }),
  verifyEmail: async () => ({ status: 204, body: undefined }),
  requestPasswordReset: async () => ({ status: 202, body: {} }),
  confirmPasswordReset: async () => ({ status: 204, body: undefined }),
};

const CASE = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
const DOC = '8b1d2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';
const base = `/api/v1/cases/${CASE}`;
const CSRF = 'csrf-token-for-tests';

describe('documents routes', () => {
  let app: FastifyInstance;
  let filing: FakeFiling;
  let docs: FakeDocuments;
  let cookie: string;
  let headers: Record<string, string>;

  beforeEach(async () => {
    const config = loadConfig({ LOG_LEVEL: 'silent' });
    const clock = 1_800_000_000_000;
    const store = new MemorySessionStore(() => clock);
    await store.set(
      {
        id: 'sess-1',
        userId: 'user-1',
        roles: ['TAX_USER'],
        accessToken: 'access-session',
        refreshToken: 'r',
        accessExpiresAt: clock + 600_000,
        csrfToken: CSRF,
        createdAt: clock,
        lastSeenAt: clock,
      },
      1800,
    );
    filing = new FakeFiling();
    docs = new FakeDocuments();
    app = await buildApp({ config, store, oidc, filing, documents: docs, now: () => clock });
    cookie = `${sessionCookieName(config)}=sess-1`;
    headers = { cookie, 'x-csrf-token': CSRF };
  });

  it('needs a session on every route', async () => {
    for (const [method, url] of [
      ['GET', base],
      ['GET', `${base}/documents`],
      ['GET', `${base}/documents/required`],
      ['POST', `${base}/documents`],
      ['POST', `${base}/documents/${DOC}/complete`],
      ['GET', `${base}/documents/${DOC}`],
      ['DELETE', `${base}/documents/${DOC}`],
      ['GET', `${base}/documents/${DOC}/pages/0.png`],
      ['GET', `${base}/proposals/${DOC}`],
      ['POST', `${base}/proposals/${DOC}/confirm`],
      ['POST', `${base}/documents/${DOC}/manual`],
    ] as const) {
      const res = await app.inject({ method, url, ...(method === 'POST' ? { payload: {} } : {}) });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
    expect(filing.calls).toHaveLength(0);
    expect(docs.calls).toHaveLength(0);
  });

  it('changing requests need the CSRF token with a cookie; reads do not', async () => {
    filing.by.getCase = { status: 200, body: { taxYear: 2026 } };
    for (const [method, url, payload] of [
      [
        'POST',
        `${base}/documents`,
        { contentType: 'application/pdf', size: 10, filename: 'a.pdf' },
      ],
      ['POST', `${base}/documents/${DOC}/complete`, undefined],
      ['DELETE', `${base}/documents/${DOC}`, undefined],
      ['POST', `${base}/proposals/${DOC}/confirm`, { fields: {} }],
      ['POST', `${base}/documents/${DOC}/manual`, { docType: 'other', fields: {} }],
    ] as const) {
      const body = payload ? { payload } : {};
      const without = await app.inject({ method, url, ...body, headers: { cookie } });
      expect(without.statusCode, `${method} ${url}`).toBe(403);
      const withToken = await app.inject({ method, url, ...body, headers });
      expect(withToken.statusCode, `${method} ${url}`).toBeLessThan(300);
    }
    const read = await app.inject({ method: 'GET', url: `${base}/documents`, headers: { cookie } });
    expect(read.statusCode).toBe(200);
  });

  it('merges required with uploaded, using the session token', async () => {
    filing.by.requiredDocuments = {
      status: 200,
      body: { documents: [{ docType: 'sb_45_1', required: true }] },
    };
    docs.by.list = { status: 200, body: { documents: [{ documentId: DOC, status: 'done' }] } };
    const res = await app.inject({ method: 'GET', url: `${base}/documents`, headers: { cookie } });
    expect(res.json()).toEqual({
      required: [{ docType: 'sb_45_1', required: true }],
      documents: [{ documentId: DOC, status: 'done' }],
    });
    expect(filing.calls[0]).toMatchObject({ op: 'requiredDocuments', token: 'access-session' });
    expect(docs.calls[0]).toMatchObject({ op: 'list', token: 'access-session', args: [CASE] });
  });

  it('answers with partial when one of the two services is down', async () => {
    docs.by.list = { status: 200, body: { documents: [{ documentId: DOC, status: 'queued' }] } };
    filing.by.requiredDocuments = { status: 503, body: undefined };
    const a = await app.inject({ method: 'GET', url: `${base}/documents`, headers: { cookie } });
    expect(a.statusCode).toBe(200);
    expect(a.json()).toEqual({
      required: [],
      documents: [{ documentId: DOC, status: 'queued' }],
      partial: true,
    });

    filing.by.requiredDocuments = {
      status: 200,
      body: { documents: [{ docType: 'other', required: false }] },
    };
    docs.by.list = 'throw';
    const b = await app.inject({ method: 'GET', url: `${base}/documents`, headers: { cookie } });
    expect(b.statusCode).toBe(200);
    expect(b.json()).toEqual({
      required: [{ docType: 'other', required: false }],
      documents: [],
      partial: true,
    });
  });

  it('fails when both are down and never softens a not-found', async () => {
    filing.by.requiredDocuments = 'throw';
    docs.by.list = { status: 500, body: undefined };
    const both = await app.inject({ method: 'GET', url: `${base}/documents`, headers: { cookie } });
    expect(both.statusCode).toBe(502);
    expect(both.json().code).toBe('upstream_error');

    filing.by.requiredDocuments = { status: 404, body: { code: 'case_not_found' } };
    docs.by.list = { status: 200, body: { documents: [] } };
    const stranger = await app.inject({
      method: 'GET',
      url: `${base}/documents`,
      headers: { cookie },
    });
    expect(stranger.statusCode).toBe(404);
    expect(stranger.json().code).toBe('case_not_found');
  });

  it('creates an upload with the tax year of the case and the hint renamed', async () => {
    filing.by.getCase = { status: 200, body: { id: CASE, taxYear: 2026, version: 3 } };
    docs.by.create = {
      status: 201,
      body: { documentId: DOC, uploadUrl: 'http://s3.test/x', method: 'PUT', headers: {} },
    };
    const res = await app.inject({
      method: 'POST',
      url: `${base}/documents`,
      headers,
      payload: {
        docTypeHint: 'sb_45_1',
        contentType: 'image/jpeg',
        size: 1234,
        filename: 'scan.jpg',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().documentId).toBe(DOC);
    expect(docs.calls.at(-1)).toMatchObject({
      op: 'create',
      args: [
        {
          caseId: CASE,
          taxYear: 2026,
          typeHint: 'sb_45_1',
          contentType: 'image/jpeg',
          size: 1234,
          filename: 'scan.jpg',
        },
      ],
    });
  });

  it('does not create an upload when the case cannot be read', async () => {
    filing.by.getCase = { status: 404, body: { code: 'case_not_found' } };
    const res = await app.inject({
      method: 'POST',
      url: `${base}/documents`,
      headers,
      payload: { contentType: 'application/pdf', size: 10, filename: 'a.pdf' },
    });
    expect(res.statusCode).toBe(404);
    expect(docs.calls).toHaveLength(0);
  });

  it('rejects bad upload requests before calling anything', async () => {
    const good = { contentType: 'application/pdf', size: 10, filename: 'a.pdf' };
    for (const payload of [
      { ...good, contentType: 'text/html' },
      { ...good, size: 0 },
      { ...good, filename: '' },
      { ...good, docTypeHint: '../etc' },
      { ...good, docTypeHint: 'UPPER' },
    ]) {
      const res = await app.inject({ method: 'POST', url: `${base}/documents`, headers, payload });
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
    }
    const badCase = await app.inject({
      method: 'POST',
      url: '/api/v1/cases/not-a-uuid/documents',
      headers,
      payload: good,
    });
    expect(badCase.statusCode).toBe(404);
    expect(filing.calls).toHaveLength(0);
    expect(docs.calls).toHaveLength(0);
  });

  it('refuses a file past the upload limit with 413 before calling anything (P08)', async () => {
    const payload = {
      contentType: 'application/pdf',
      size: 20 * 1024 * 1024 + 1,
      filename: 'a.pdf',
    };
    const res = await app.inject({ method: 'POST', url: `${base}/documents`, headers, payload });
    expect(res.statusCode).toBe(413);
    expect(res.json().code).toBe('file_too_large');
    expect(filing.calls).toHaveLength(0);
    expect(docs.calls).toHaveLength(0);
  });

  it('relays client errors with their code and hides server errors', async () => {
    docs.by.complete = { status: 409, body: { code: 'upload_missing' } };
    const missing = await app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/complete`,
      headers,
    });
    expect(missing.statusCode).toBe(409);
    expect(missing.json().code).toBe('upload_missing');

    docs.by.complete = { status: 422, body: { code: 'unsupported_file_type' } };
    const bad = await app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/complete`,
      headers,
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().code).toBe('unsupported_file_type');

    docs.by.get = { status: 500, body: { detail: 'stack trace' } };
    const boom = await app.inject({ method: 'GET', url: `${base}/documents/${DOC}`, headers });
    expect(boom.statusCode).toBe(502);
    expect(boom.json().code).toBe('upstream_error');
    expect(JSON.stringify(boom.json())).not.toContain('stack trace');

    docs.by.get = 'throw';
    const down = await app.inject({ method: 'GET', url: `${base}/documents/${DOC}`, headers });
    expect(down.statusCode).toBe(502);

    docs.by.remove = { status: 401, body: { code: 'invalid_token' } };
    const unauth = await app.inject({ method: 'DELETE', url: `${base}/documents/${DOC}`, headers });
    expect(unauth.statusCode).toBe(502);
  });

  it('validates ids, page files and document types', async () => {
    const badDoc = await app.inject({ method: 'GET', url: `${base}/documents/nope`, headers });
    expect(badDoc.statusCode).toBe(404);
    const badPage = await app.inject({
      method: 'GET',
      url: `${base}/documents/${DOC}/pages/x.png`,
      headers,
    });
    expect(badPage.statusCode).toBe(404);
    const badType = await app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/manual`,
      headers,
      payload: { docType: 'Bad Type!', fields: {} },
    });
    expect(badType.statusCode).toBe(400);
    expect(docs.calls).toHaveLength(0);
    expect(filing.calls).toHaveLength(0);
  });

  it('streams the page image with a short private cache; errors stay no-store', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${base}/documents/${DOC}/pages/2.png`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toBe('private, max-age=300');
    expect(res.rawPayload.equals(Buffer.from([1, 2, 3]))).toBe(true);
    expect(docs.calls.at(-1)).toMatchObject({ op: 'pageImage', args: [DOC, 2] });

    docs.image = { status: 404, body: { code: 'page_not_found' } };
    const missing = await app.inject({
      method: 'GET',
      url: `${base}/documents/${DOC}/pages/9.png`,
      headers: { cookie },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().code).toBe('page_not_found');
    expect(missing.headers['cache-control']).toBe('no-store');
  });

  it('passes proposals, confirm (with If-Match) and manual entry to filing-service', async () => {
    filing.by.proposal = { status: 200, body: { docType: 'sb_45_1', fields: [] } };
    const p = await app.inject({ method: 'GET', url: `${base}/proposals/${DOC}`, headers });
    expect(p.json()).toEqual({ docType: 'sb_45_1', fields: [] });
    expect(filing.calls.at(-1)).toMatchObject({ op: 'proposal', args: [CASE, DOC] });

    await app.inject({
      method: 'POST',
      url: `${base}/proposals/${DOC}/confirm`,
      headers: { ...headers, 'if-match': '"7"' },
      payload: { fields: { gross: '1200.50', employer: 'ACME' } },
    });
    expect(filing.calls.at(-1)).toMatchObject({
      op: 'confirm',
      args: [CASE, DOC, { gross: '1200.50', employer: 'ACME' }, '"7"'],
    });

    await app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/manual`,
      headers,
      payload: { docType: 'other', fields: { note: 'x' } },
    });
    expect(filing.calls.at(-1)).toMatchObject({
      op: 'manual',
      args: [CASE, DOC, { docType: 'other', fields: { note: 'x' } }],
    });
  });

  it('passes field definitions and stored values of one document through (J08)', async () => {
    filing.by.documentFields = {
      status: 200,
      body: { docType: 'donation', fields: [{ key: 'recipient_class', type: 'choice' }] },
    };
    const f = await app.inject({
      method: 'GET',
      url: `${base}/documents/fields/donation`,
      headers,
    });
    expect(f.statusCode).toBe(200);
    expect(f.json().fields[0].type).toBe('choice');
    expect(filing.calls.at(-1)).toMatchObject({ op: 'documentFields', args: [CASE, 'donation'] });

    filing.by.documentValues = {
      status: 200,
      body: { documentId: DOC, docType: 'donation', source: 'TYPED', values: { amount: '10.00' } },
    };
    const v = await app.inject({ method: 'GET', url: `${base}/documents/${DOC}/values`, headers });
    expect(v.statusCode).toBe(200);
    expect(v.headers['cache-control']).toBe('no-store');
    expect(v.json().values).toEqual({ amount: '10.00' });
    expect(filing.calls.at(-1)).toMatchObject({ op: 'documentValues', args: [CASE, DOC] });

    const bad = await app.inject({
      method: 'GET',
      url: `${base}/documents/fields/BAD-TYPE`,
      headers,
    });
    expect(bad.statusCode).toBe(404);
    filing.by.documentValues = { status: 404, body: { code: 'document_not_found' } };
    const none = await app.inject({
      method: 'GET',
      url: `${base}/documents/${DOC}/values`,
      headers,
    });
    expect(none.statusCode).toBe(404);
    expect(none.json().code).toBe('document_not_found');
  });

  it('removes a document in filing-service first, then in document-service (J08)', async () => {
    filing.by.removeDocument = { status: 200, body: { id: CASE, version: 9 } };
    docs.by.remove = { status: 404, body: { code: 'document_not_found' } };
    const typed = await app.inject({
      method: 'DELETE',
      url: `${base}/documents/${DOC}`,
      headers: { ...headers, 'if-match': '"8"' },
    });
    // a typed document never reached document-service: its 404 is fine
    expect(typed.statusCode).toBe(200);
    expect(typed.json().version).toBe(9);
    expect(filing.calls.at(-1)).toMatchObject({ op: 'removeDocument', args: [CASE, DOC, '"8"'] });

    // a scan nobody confirmed: filing-service does not know it, document-service removes it
    filing.by.removeDocument = { status: 404, body: { code: 'document_not_found' } };
    docs.by.remove = { status: 204, body: undefined };
    const scan = await app.inject({ method: 'DELETE', url: `${base}/documents/${DOC}`, headers });
    expect(scan.statusCode).toBe(204);

    // a stale version stops everything: document-service is not touched
    filing.by.removeDocument = { status: 409, body: { code: 'case_changed' } };
    const before = docs.calls.length;
    const stale = await app.inject({ method: 'DELETE', url: `${base}/documents/${DOC}`, headers });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe('case_changed');
    expect(docs.calls.length).toBe(before);

    // filing removed it but document-service failed: the user can try again (filing then says 404)
    filing.by.removeDocument = { status: 200, body: { id: CASE, version: 10 } };
    docs.by.remove = { status: 500, body: undefined };
    const half = await app.inject({ method: 'DELETE', url: `${base}/documents/${DOC}`, headers });
    expect(half.statusCode).toBe(502);
  });

  it('maps a confirm conflict to 409 with its code and a bad body to 400', async () => {
    filing.by.confirm = { status: 409, body: { code: 'case_changed' } };
    const conflict = await app.inject({
      method: 'POST',
      url: `${base}/proposals/${DOC}/confirm`,
      headers,
      payload: { fields: {} },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().code).toBe('case_changed');
    const bad = await app.inject({
      method: 'POST',
      url: `${base}/proposals/${DOC}/confirm`,
      headers,
      payload: { fields: 'x' },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('works with a bearer token and no CSRF, passing that token on', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/complete`,
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(res.statusCode).toBe(200);
    expect(docs.calls[0]).toMatchObject({ op: 'complete', token: 'access-mobile' });
  });
});

describe('documents list merged with filing-service state (L21, L22)', () => {
  const D2 = '9c2e3d4f-5a61-4b7c-9d8e-0f1a2b3c4d5e';
  const D3 = 'a03f4e5a-6b72-4c8d-8e9f-1a2b3c4d5e6f';
  let app: FastifyInstance;
  let filing: FakeFiling;
  let docs: FakeDocuments;
  let cookie: string;

  async function setup(proposalTimeoutMs = 2000) {
    const config = loadConfig({ LOG_LEVEL: 'silent' });
    const clock = 1_800_000_000_000;
    const store = new MemorySessionStore(() => clock);
    await store.set(
      {
        id: 'sess-1',
        userId: 'user-1',
        roles: ['TAX_USER'],
        accessToken: 'access-session',
        refreshToken: 'r',
        accessExpiresAt: clock + 600_000,
        csrfToken: CSRF,
        createdAt: clock,
        lastSeenAt: clock,
      },
      1800,
    );
    filing = new FakeFiling();
    docs = new FakeDocuments();
    app = await buildApp({
      config,
      store,
      oidc,
      filing,
      documents: docs,
      now: () => clock,
      proposalTimeoutMs,
    });
    cookie = `${sessionCookieName(config)}=sess-1`;
  }
  const list = () => app.inject({ method: 'GET', url: `${base}/documents`, headers: { cookie } });

  it('merges status, source and warnings from one filing-service call', async () => {
    await setup();
    docs.by.list = {
      status: 200,
      body: {
        documents: [
          { documentId: DOC, status: 'done' },
          { documentId: D2, status: 'done' },
          { documentId: D3, status: 'failed' },
          { documentId: 'queued-one', status: 'queued' },
        ],
      },
    };
    const warning = { code: 'year_mismatch', documentYear: 2022, caseYear: 2026 };
    filing.by.caseDocuments = {
      status: 200,
      body: {
        documents: [
          {
            documentId: DOC,
            docType: 'sb_45_1',
            source: 'SCANNED',
            status: 'confirmed',
            warnings: [],
          },
          {
            documentId: D2,
            docType: 'sb_45_1',
            source: 'SCANNED',
            status: 'proposed',
            warnings: [warning],
          },
          { documentId: D3, docType: 'other', source: 'TYPED', status: 'confirmed', warnings: [] },
        ],
      },
    };
    const out = (await list()).json().documents;
    expect(out[0]).toEqual({
      documentId: DOC,
      status: 'done',
      source: 'SCANNED',
      proposalStatus: 'confirmed',
      confirmed: true,
    });
    expect(out[1]).toEqual({
      documentId: D2,
      status: 'done',
      source: 'SCANNED',
      proposalStatus: 'proposed',
      warnings: [warning],
    });
    expect(out[2]).toEqual({
      documentId: D3,
      status: 'failed',
      source: 'TYPED',
      proposalStatus: 'confirmed',
      typed: true,
    });
    expect(out[3]).toEqual({ documentId: 'queued-one', status: 'queued' });
    const asked = filing.calls.filter((c) => c.op === 'caseDocuments');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ token: 'access-session', args: [CASE] });
    expect(filing.calls.some((c) => c.op === 'proposal')).toBe(false);
  });

  it('adds typed-by-hand documents that document-service never saw', async () => {
    await setup();
    docs.by.list = { status: 200, body: { documents: [{ documentId: DOC, status: 'done' }] } };
    filing.by.caseDocuments = {
      status: 200,
      body: {
        documents: [
          {
            documentId: DOC,
            docType: 'sb_45_1',
            source: 'SCANNED',
            status: 'proposed',
            warnings: [],
          },
          {
            documentId: D2,
            docType: 'nra_income_statement',
            source: 'TYPED',
            status: 'confirmed',
            warnings: [],
            at: '2026-11-16T10:00:00Z',
          },
        ],
      },
    };
    const out = (await list()).json().documents;
    expect(out).toHaveLength(2);
    expect(out[1]).toEqual({
      documentId: D2,
      status: 'done',
      docType: 'nra_income_statement',
      source: 'TYPED',
      typed: true,
      createdAt: '2026-11-16T10:00:00Z',
      updatedAt: '2026-11-16T10:00:00Z',
    });
  });

  it('passes the short label from filing-service (J08 tiles "Employer 1: <name>")', async () => {
    await setup();
    docs.by.list = { status: 200, body: { documents: [{ documentId: DOC, status: 'done' }] } };
    filing.by.caseDocuments = {
      status: 200,
      body: {
        documents: [
          {
            documentId: DOC,
            docType: 'sb_45_1',
            source: 'SCANNED',
            status: 'confirmed',
            warnings: [],
            label: 'Employer A',
          },
          {
            documentId: D2,
            docType: 'sb_45_1',
            source: 'TYPED',
            status: 'confirmed',
            warnings: [],
            label: 'Employer B',
          },
          {
            documentId: D3,
            docType: 'other',
            source: 'TYPED',
            status: 'confirmed',
            warnings: [],
            label: null,
          },
        ],
      },
    };
    const out = (await list()).json().documents;
    expect(out[0].label).toBe('Employer A');
    expect(out[1].label).toBe('Employer B');
    expect(out[2]).not.toHaveProperty('label');
  });

  it('does not invent entries for scanned documents document-service no longer lists', async () => {
    await setup();
    docs.by.list = { status: 200, body: { documents: [] } };
    filing.by.caseDocuments = {
      status: 200,
      body: {
        documents: [{ documentId: D2, source: 'SCANNED', status: 'confirmed', warnings: [] }],
      },
    };
    expect((await list()).json().documents).toEqual([]);
  });

  it('shows document-service as it is when filing-service fails, times out, throws or sends junk', async () => {
    const stored = { documents: [{ documentId: DOC, status: 'done' }] };
    const cases: [string, (f: FakeFiling) => void][] = [
      ['503', (f) => (f.by.caseDocuments = { status: 503, body: undefined })],
      ['throws', (f) => (f.by.caseDocuments = 'throw')],
      ['junk', (f) => (f.by.caseDocuments = { status: 200, body: { documents: 'x' } })],
      ['timeout', (f) => (f.caseDocuments = () => new Promise(() => undefined))],
    ];
    for (const [, arrange] of cases) {
      await setup(30);
      docs.by.list = { status: 200, body: stored };
      arrange(filing);
      const res = await list();
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ required: [], documents: stored.documents });
      await app.close();
    }
  });
});
