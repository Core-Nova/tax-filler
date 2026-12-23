/**
 * V22 and V23, no tipping-off (ЗМИП чл. 80 [verify]): nothing of a firm's anti-money-laundering work reaches a client
 * through the BFF: not the portal's files (the firm's note, a confidential file, AML evidence), not the portal's event
 * stream, not the client export and not the taxpayer's own export. The taxpayer's "who saw my data" is filtered in
 * audit-service (`TaxpayerView`); document-service leaves confidential files and the note out for a contact itself.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { EXPORT_PARTS as ACCOUNT_EXPORT_PARTS } from '../src/models/account.js';
import { CHAT_EVENT_SUBJECTS, FIRM_EVENT_TYPES, chatEventsOf } from '../src/models/firmEvents.js';
import { RECORD_OWNERS } from '../src/models/records.js';
import { EXPORT_PARTS as CLIENT_EXPORT_PARTS } from '../src/services/clientExport.js';
import { filesForContact } from '../src/services/portalView.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  JOB,
  KEY,
  MEMBER,
  cookie,
  envelope,
  firmApp,
  jwt,
  memberToken,
  page,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp | undefined;
afterEach(async () => ctx?.app.close());

const FILE = '4f5a6b7c-8d9e-4f0a-9b1c-2d3e4f5a6b7c';
const ITEM = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d';

/** A firm file as document-service answers it (document.yaml `FileData`), with the firm's own remark in `note`. */
const firmFile = (over: Record<string, unknown> = {}) =>
  envelope('file', 'received', {
    id: FILE,
    data: {
      clientId: CLIENT,
      year: 2026,
      name: 'statement.pdf',
      source: 'upload',
      contentType: 'application/pdf',
      size: 10,
      shared: true,
      uploadedBy: MEMBER,
      folder: '2026/to_sort',
      note: 'internal remark',
      ...over,
    },
  });

async function portalApp() {
  const app = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }));
  await app.portalAccess.apply({
    eventId: KEY,
    occurredAt: '2026-12-09T09:00:00Z',
    firmId: FIRM,
    portalAccessId: JOB,
    clientId: CLIENT,
    contactId: ITEM,
    accountId: MEMBER,
    active: true,
    rights: ['upload'],
    entityIds: [],
  });
  return app;
}

describe('portal files never carry the firm note', () => {
  it('the documents page drops `note` and keeps every other field', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['document GET /v1/files'] = {
      status: 200,
      body: page([firmFile(), firmFile({ note: undefined })]),
    };
    const res = await ctx.app.inject({ url: '/api/portal/v1/documents', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const items = res.json<{ items: { data: Record<string, unknown> }[] }>().items;
    expect(items).toHaveLength(2);
    for (const item of items) expect(item.data).not.toHaveProperty('note');
    expect(items[0]?.data).toMatchObject({ clientId: CLIENT, name: 'statement.pdf', shared: true });
    expect(res.body).not.toContain('internal remark');
  });

  it('the completed upload drops `note` too', async () => {
    ctx = await portalApp();
    const own = {
      source: 'portal',
      clientId: CLIENT,
      requestId: JOB,
      requestItemId: ITEM,
      uploadedBy: MEMBER,
    };
    ctx.upstream.answers[`document GET /v1/files/${FILE}`] = { status: 200, body: firmFile(own) };
    ctx.upstream.answers[`document POST /v1/files/${FILE}/complete`] = {
      status: 200,
      body: firmFile(own),
    };
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/requests/${JOB}/items/${ITEM}/upload/complete`,
      headers: { cookie, 'x-csrf-token': CSRF },
      payload: { fileId: FILE },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json<{ data: Record<string, unknown> }>().data;
    expect(data).not.toHaveProperty('note');
    expect(data.uploadedBy).toBe(MEMBER);
  });

  it('a confidential file and the confidentiality fields never reach the contact (V23)', async () => {
    ctx = await portalApp();
    const secret = {
      ...firmFile({ confidential: true, confidentialReason: 'aml_evidence' }),
      id: ITEM,
    };
    ctx.upstream.answers['document GET /v1/files'] = {
      status: 200,
      body: page([firmFile({ confidential: false, sorting: { reason: 'ambiguous' } }), secret]),
    };
    const res = await ctx.app.inject({ url: '/api/portal/v1/documents', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const items = res.json<{ items: { id: string; data: Record<string, unknown> }[] }>().items;
    expect(items.map((i) => i.id)).toEqual([FILE]);
    for (const key of ['note', 'confidential', 'confidentialReason', 'sorting']) {
      expect(items[0]?.data).not.toHaveProperty(key);
    }
    expect(res.body).not.toContain('aml_evidence');
  });

  it('leaves bodies that are not records as they came', () => {
    expect(filesForContact(undefined)).toBeUndefined();
    expect(filesForContact({ items: ['x'] })).toEqual({ items: ['x'] });
    expect(filesForContact({ id: FILE, data: { name: 'a' } })).toEqual({
      id: FILE,
      data: { name: 'a' },
    });
  });
});

describe('no AML event, record or export part reaches a client', () => {
  const complianceSubjects = Object.keys(FIRM_EVENT_TYPES).filter((s) =>
    s.startsWith('compliance.'),
  );
  const complianceTypes = Object.entries(RECORD_OWNERS)
    .filter(([, service]) => service === 'compliance')
    .map(([type]) => type);

  it('the portal stream reads chat subjects only, and no compliance event becomes a portal event', () => {
    expect(complianceSubjects.length).toBeGreaterThan(0);
    expect(CHAT_EVENT_SUBJECTS.filter((s) => s.startsWith('compliance.'))).toEqual([]);
    for (const subject of complianceSubjects) {
      const payload = { firmId: FIRM, clientId: CLIENT, amlFileId: FILE, threadId: FILE };
      expect(chatEventsOf(subject, payload, 0)).toEqual([]);
    }
  });

  it("the client export never collects the compliance service's records", () => {
    expect(complianceTypes).toContain('aml-files');
    for (const part of Object.values(CLIENT_EXPORT_PARTS)) {
      expect(part.service).not.toBe('compliance');
      for (const type of complianceTypes) expect(part.types).not.toContain(type);
    }
  });

  it("the taxpayer's own export has no compliance or audit part", () => {
    expect(ACCOUNT_EXPORT_PARTS).not.toContain('compliance');
    expect(ACCOUNT_EXPORT_PARTS).not.toContain('audit');
  });
});

const AML_WRITE = { cookie, 'x-csrf-token': CSRF, 'idempotency-key': KEY };

/** POST of an AML document reference through the firm app (If-Match `"2"` unless `ifMatch` is false). */
async function attach(app: FirmApp, payload: object, ifMatch = true) {
  const headers = ifMatch ? { ...AML_WRITE, 'if-match': '"2"' } : AML_WRITE;
  return app.app.inject({
    method: 'POST',
    url: `/api/firm/v1/aml-files/${JOB}/documents`,
    headers,
    payload,
  });
}

describe('AML evidence is confidential before it is referenced (V23)', () => {
  it('marks the firm file aml_evidence in document-service, then adds the reference in compliance-service', async () => {
    ctx = await firmApp();
    const res = await attach(ctx, { documentId: FILE, kind: 'funds_evidence' });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen.map((s) => [s.service, s.call.method, s.call.path, s.token])).toEqual([
      ['document', 'POST', `/v1/files/${FILE}/confidential`, memberToken],
      ['compliance', 'POST', `/v1/aml-files/${JOB}/documents`, memberToken],
    ]);
    expect(ctx.upstream.seen[0]?.call.body).toEqual({ reason: 'aml_evidence' });
    expect(ctx.upstream.seen[1]?.call).toMatchObject({
      body: { documentId: FILE, kind: 'funds_evidence' },
      headers: { 'if-match': '"2"', 'idempotency-key': KEY },
    });
  });

  it("passes an identity document's expiry day on, and refuses one that is not a day (AF33)", async () => {
    ctx = await firmApp();
    const bad = await attach(ctx, { documentId: FILE, kind: 'id_card', expiresOn: '31.12.2031' });
    expect(bad.statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
    const res = await attach(ctx, { documentId: FILE, kind: 'id_card', expiresOn: '2031-12-31' });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[1]?.call.body).toEqual({
      documentId: FILE,
      kind: 'id_card',
      expiresOn: '2031-12-31',
    });
  });

  it('adds no reference when the file cannot be marked', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document POST /v1/files/${FILE}/confidential`] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const res = await attach(ctx, { documentId: FILE, kind: 'id_card' });
    expect(res.statusCode).toBe(404);
    expect(res.json<{ code: string }>().code).toBe('not_found');
    expect(ctx.upstream.seen.map((s) => s.service)).toEqual(['document']);
  });

  it('refuses a body that is not a reference, or a call without If-Match, before any service call', async () => {
    ctx = await firmApp();
    expect((await attach(ctx, { documentId: 'nope', kind: 'id_card' })).statusCode).toBe(400);
    expect((await attach(ctx, { documentId: FILE, kind: 'selfie' })).statusCode).toBe(400);
    expect((await attach(ctx, { documentId: FILE, kind: 'id_card' }, false)).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('removing the reference leaves the file confidential (only compliance-service is called)', async () => {
    ctx = await firmApp();
    const res = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/firm/v1/aml-files/${JOB}/documents/${FILE}`,
      headers: { cookie, 'x-csrf-token': CSRF, 'if-match': '"3"' },
    });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen.map((s) => [s.service, s.call.method, s.call.path])).toEqual([
      ['compliance', 'DELETE', `/v1/aml-files/${JOB}/documents/${FILE}`],
    ]);
  });

  it('the firm marks and unmarks a file itself; unmarking needs If-Match', async () => {
    ctx = await firmApp();
    const url = `/api/firm/v1/files/${FILE}/confidential`;
    const base = { cookie, 'x-csrf-token': CSRF };
    const marked = await ctx.app.inject({ method: 'POST', url, headers: base, payload: {} });
    expect(marked.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({
      method: 'POST',
      path: `/v1/files/${FILE}/confidential`,
      body: {},
      headers: {},
    });
    const bad = await ctx.app.inject({
      method: 'POST',
      url,
      headers: base,
      payload: { reason: 'x' },
    });
    expect(bad.statusCode).toBe(400);
    expect((await ctx.app.inject({ method: 'DELETE', url, headers: base })).statusCode).toBe(400);
    const lifted = await ctx.app.inject({
      method: 'DELETE',
      url,
      headers: { ...base, 'if-match': '"4"' },
    });
    expect(lifted.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'DELETE',
      headers: { 'if-match': '"4"' },
    });
  });
});

describe('the client export collects no firm file itself (V23)', () => {
  it('no part reads document-service: the files come from its build, which leaves confidential ones out', () => {
    for (const part of Object.values(CLIENT_EXPORT_PARTS)) {
      expect(part.service).not.toBe('document');
      expect(part.types).not.toContain('files');
    }
  });
});
