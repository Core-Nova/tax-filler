import { beforeEach, describe, expect, it } from 'vitest';
import { CASE, DOC, DocsHarness, base, cookie, headers } from './documentsHarness.js';

function defineAccessAndListTests(h: DocsHarness) {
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
      ['GET', `${base}/documents/${DOC}/text`],
      ['GET', `${base}/proposals/${DOC}`],
      ['POST', `${base}/proposals/${DOC}/confirm`],
      ['POST', `${base}/documents/${DOC}/manual`],
      ['PUT', `${base}/documents/${DOC}/placement`],
    ] as const) {
      const res = await h.app.inject({
        method,
        url,
        ...(method === 'POST' ? { payload: {} } : {}),
      });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
    expect(h.filing.calls).toHaveLength(0);
    expect(h.docs.calls).toHaveLength(0);
  });

  it('changing requests need the CSRF token with a cookie; reads do not', async () => {
    h.filing.by.getCase = { status: 200, body: { taxYear: 2026 } };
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
      ['PUT', `${base}/documents/${DOC}/placement`, { docType: 'other' }],
    ] as const) {
      const body = payload ? { payload } : {};
      const without = await h.app.inject({ method, url, ...body, headers: { cookie } });
      expect(without.statusCode, `${method} ${url}`).toBe(403);
      const withToken = await h.app.inject({ method, url, ...body, headers });
      expect(withToken.statusCode, `${method} ${url}`).toBeLessThan(300);
    }
    const read = await h.app.inject({
      method: 'GET',
      url: `${base}/documents`,
      headers: { cookie },
    });
    expect(read.statusCode).toBe(200);
  });

  it('merges required with uploaded, using the session token', async () => {
    h.filing.by.requiredDocuments = {
      status: 200,
      body: { documents: [{ docType: 'sb_45_1', required: true }] },
    };
    h.docs.by.list = { status: 200, body: { documents: [{ documentId: DOC, status: 'done' }] } };
    const res = await h.app.inject({
      method: 'GET',
      url: `${base}/documents`,
      headers: { cookie },
    });
    expect(res.json()).toEqual({
      required: [{ docType: 'sb_45_1', required: true }],
      documents: [{ documentId: DOC, status: 'done' }],
    });
    expect(h.filing.calls[0]).toMatchObject({ op: 'requiredDocuments', token: 'access-session' });
    expect(h.docs.calls[0]).toMatchObject({ op: 'list', token: 'access-session', args: [CASE] });
  });

  it('answers with partial when one of the two services is down', async () => {
    h.docs.by.list = { status: 200, body: { documents: [{ documentId: DOC, status: 'queued' }] } };
    h.filing.by.requiredDocuments = { status: 503, body: undefined };
    const a = await h.app.inject({ method: 'GET', url: `${base}/documents`, headers: { cookie } });
    expect(a.statusCode).toBe(200);
    expect(a.json()).toEqual({
      required: [],
      documents: [{ documentId: DOC, status: 'queued' }],
      partial: true,
    });

    h.filing.by.requiredDocuments = {
      status: 200,
      body: { documents: [{ docType: 'other', required: false }] },
    };
    h.docs.by.list = 'throw';
    const b = await h.app.inject({ method: 'GET', url: `${base}/documents`, headers: { cookie } });
    expect(b.statusCode).toBe(200);
    expect(b.json()).toEqual({
      required: [{ docType: 'other', required: false }],
      documents: [],
      partial: true,
    });
  });
}

function defineUploadTests(h: DocsHarness) {
  it('fails when both are down and never softens a not-found', async () => {
    h.filing.by.requiredDocuments = 'throw';
    h.docs.by.list = { status: 500, body: undefined };
    const both = await h.app.inject({
      method: 'GET',
      url: `${base}/documents`,
      headers: { cookie },
    });
    expect(both.statusCode).toBe(502);
    expect(both.json().code).toBe('upstream_error');

    h.filing.by.requiredDocuments = { status: 404, body: { code: 'case_not_found' } };
    h.docs.by.list = { status: 200, body: { documents: [] } };
    const stranger = await h.app.inject({
      method: 'GET',
      url: `${base}/documents`,
      headers: { cookie },
    });
    expect(stranger.statusCode).toBe(404);
    expect(stranger.json().code).toBe('case_not_found');
  });

  it('creates an upload with the tax year of the case and the hint renamed', async () => {
    h.filing.by.getCase = { status: 200, body: { id: CASE, taxYear: 2026, version: 3 } };
    h.docs.by.create = {
      status: 201,
      body: { documentId: DOC, uploadUrl: 'http://s3.test/x', method: 'PUT', headers: {} },
    };
    const res = await h.app.inject({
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
    expect(h.docs.calls.at(-1)).toMatchObject({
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
    h.filing.by.getCase = { status: 404, body: { code: 'case_not_found' } };
    const res = await h.app.inject({
      method: 'POST',
      url: `${base}/documents`,
      headers,
      payload: { contentType: 'application/pdf', size: 10, filename: 'a.pdf' },
    });
    expect(res.statusCode).toBe(404);
    expect(h.docs.calls).toHaveLength(0);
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
      const res = await h.app.inject({
        method: 'POST',
        url: `${base}/documents`,
        headers,
        payload,
      });
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
    }
    const badCase = await h.app.inject({
      method: 'POST',
      url: '/api/v1/cases/not-a-uuid/documents',
      headers,
      payload: good,
    });
    expect(badCase.statusCode).toBe(404);
    expect(h.filing.calls).toHaveLength(0);
    expect(h.docs.calls).toHaveLength(0);
  });

  it('refuses a file past the upload limit with 413 before calling anything (P08)', async () => {
    const payload = {
      contentType: 'application/pdf',
      size: 20 * 1024 * 1024 + 1,
      filename: 'a.pdf',
    };
    const res = await h.app.inject({ method: 'POST', url: `${base}/documents`, headers, payload });
    expect(res.statusCode).toBe(413);
    expect(res.json().code).toBe('file_too_large');
    expect(h.filing.calls).toHaveLength(0);
    expect(h.docs.calls).toHaveLength(0);
  });
}

function defineRelayAndPageTests(h: DocsHarness) {
  it('relays client errors with their code and hides server errors', async () => {
    h.docs.by.complete = { status: 409, body: { code: 'upload_missing' } };
    const missing = await h.app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/complete`,
      headers,
    });
    expect(missing.statusCode).toBe(409);
    expect(missing.json().code).toBe('upload_missing');

    h.docs.by.complete = { status: 422, body: { code: 'unsupported_file_type' } };
    const bad = await h.app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/complete`,
      headers,
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().code).toBe('unsupported_file_type');

    h.docs.by.get = { status: 500, body: { detail: 'stack trace' } };
    const boom = await h.app.inject({ method: 'GET', url: `${base}/documents/${DOC}`, headers });
    expect(boom.statusCode).toBe(502);
    expect(boom.json().code).toBe('upstream_error');
    expect(JSON.stringify(boom.json())).not.toContain('stack trace');

    h.docs.by.get = 'throw';
    const down = await h.app.inject({ method: 'GET', url: `${base}/documents/${DOC}`, headers });
    expect(down.statusCode).toBe(502);

    h.docs.by.remove = { status: 401, body: { code: 'invalid_token' } };
    const unauth = await h.app.inject({
      method: 'DELETE',
      url: `${base}/documents/${DOC}`,
      headers,
    });
    expect(unauth.statusCode).toBe(502);
  });

  it('validates ids, page files and document types', async () => {
    const badDoc = await h.app.inject({ method: 'GET', url: `${base}/documents/nope`, headers });
    expect(badDoc.statusCode).toBe(404);
    const badPage = await h.app.inject({
      method: 'GET',
      url: `${base}/documents/${DOC}/pages/x.png`,
      headers,
    });
    expect(badPage.statusCode).toBe(404);
    const badType = await h.app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/manual`,
      headers,
      payload: { docType: 'Bad Type!', fields: {} },
    });
    expect(badType.statusCode).toBe(400);
    expect(h.docs.calls).toHaveLength(0);
    expect(h.filing.calls).toHaveLength(0);
  });

  it('streams the page image with a short private cache; errors stay no-store', async () => {
    const res = await h.app.inject({
      method: 'GET',
      url: `${base}/documents/${DOC}/pages/2.png`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toBe('private, max-age=300');
    expect(res.rawPayload.equals(Buffer.from([1, 2, 3]))).toBe(true);
    expect(h.docs.calls.at(-1)).toMatchObject({ op: 'pageImage', args: [DOC, 2] });

    h.docs.image = { status: 404, body: { code: 'page_not_found' } };
    const missing = await h.app.inject({
      method: 'GET',
      url: `${base}/documents/${DOC}/pages/9.png`,
      headers: { cookie },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().code).toBe('page_not_found');
    expect(missing.headers['cache-control']).toBe('no-store');
  });

  it('passes proposals, confirm (with If-Match) and manual entry to filing-service', async () => {
    h.filing.by.proposal = { status: 200, body: { docType: 'sb_45_1', fields: [] } };
    const p = await h.app.inject({ method: 'GET', url: `${base}/proposals/${DOC}`, headers });
    expect(p.json()).toEqual({ docType: 'sb_45_1', fields: [] });
    expect(h.filing.calls.at(-1)).toMatchObject({ op: 'proposal', args: [CASE, DOC] });

    await h.app.inject({
      method: 'POST',
      url: `${base}/proposals/${DOC}/confirm`,
      headers: { ...headers, 'if-match': '"7"' },
      payload: { fields: { gross: '1200.50', employer: 'ACME' } },
    });
    expect(h.filing.calls.at(-1)).toMatchObject({
      op: 'confirm',
      args: [CASE, DOC, { gross: '1200.50', employer: 'ACME' }, '"7"'],
    });

    await h.app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/manual`,
      headers,
      payload: { docType: 'other', fields: { note: 'x' } },
    });
    expect(h.filing.calls.at(-1)).toMatchObject({
      op: 'manual',
      args: [CASE, DOC, { docType: 'other', fields: { note: 'x' } }],
    });
  });
}

const place = (h: DocsHarness, url: string, payload: object) =>
  h.app.inject({ method: 'PUT', url, headers, payload });

function definePlacementTests(h: DocsHarness) {
  it('keeps a document on its tile or moves it: passes the chosen type to filing-service (TX21)', async () => {
    const url = `${base}/documents/${DOC}/placement`;
    const answer = { documentId: DOC, docType: 'sb_45_1', readType: 'invoice' };
    h.filing.by.placeDocument = { status: 200, body: answer };
    const ok = await place(h, url, { docType: 'sb_45_1' });
    expect([ok.statusCode, ok.json()]).toEqual([200, answer]);
    expect(h.filing.calls.at(-1)).toMatchObject({
      op: 'placeDocument',
      args: [CASE, DOC, 'sb_45_1'],
    });
    for (const bad of [{}, { docType: 'Not a key' }, { docType: 'other', more: 1 }]) {
      expect((await place(h, url, bad)).statusCode).toBe(400);
    }
    const nowhere = await place(h, `${base}/documents/x/placement`, { docType: 'other' });
    expect(nowhere.statusCode).toBe(404);
    const refused = { type: 'x', title: 'x', status: 409, code: 'proposal_already_confirmed' };
    h.filing.by.placeDocument = { status: 409, body: refused };
    const stored = await place(h, url, { docType: 'other' });
    expect(stored.json()).toMatchObject({ code: 'proposal_already_confirmed' });
  });
}

function defineProposalAndRemoveTests(h: DocsHarness) {
  it('passes field definitions and stored values of one document through (J08)', async () => {
    h.filing.by.documentFields = {
      status: 200,
      body: { docType: 'donation', fields: [{ key: 'recipient_class', type: 'choice' }] },
    };
    const f = await h.app.inject({
      method: 'GET',
      url: `${base}/documents/fields/donation`,
      headers,
    });
    expect(f.statusCode).toBe(200);
    expect(f.json().fields[0].type).toBe('choice');
    expect(h.filing.calls.at(-1)).toMatchObject({ op: 'documentFields', args: [CASE, 'donation'] });

    h.filing.by.documentValues = {
      status: 200,
      body: { documentId: DOC, docType: 'donation', source: 'TYPED', values: { amount: '10.00' } },
    };
    const v = await h.app.inject({
      method: 'GET',
      url: `${base}/documents/${DOC}/values`,
      headers,
    });
    expect(v.statusCode).toBe(200);
    expect(v.headers['cache-control']).toBe('no-store');
    expect(v.json().values).toEqual({ amount: '10.00' });
    expect(h.filing.calls.at(-1)).toMatchObject({ op: 'documentValues', args: [CASE, DOC] });

    const bad = await h.app.inject({
      method: 'GET',
      url: `${base}/documents/fields/BAD-TYPE`,
      headers,
    });
    expect(bad.statusCode).toBe(404);
    h.filing.by.documentValues = { status: 404, body: { code: 'document_not_found' } };
    const none = await h.app.inject({
      method: 'GET',
      url: `${base}/documents/${DOC}/values`,
      headers,
    });
    expect(none.statusCode).toBe(404);
    expect(none.json().code).toBe('document_not_found');
  });

  it('removes a document in filing-service first, then in document-service (J08)', async () => {
    h.filing.by.removeDocument = { status: 200, body: { id: CASE, version: 9 } };
    h.docs.by.remove = { status: 404, body: { code: 'document_not_found' } };
    const typed = await h.app.inject({
      method: 'DELETE',
      url: `${base}/documents/${DOC}`,
      headers: { ...headers, 'if-match': '"8"' },
    });
    // a typed document never reached document-service: its 404 is fine
    expect(typed.statusCode).toBe(200);
    expect(typed.json().version).toBe(9);
    expect(h.filing.calls.at(-1)).toMatchObject({ op: 'removeDocument', args: [CASE, DOC, '"8"'] });

    // a scan nobody confirmed: filing-service does not know it, document-service removes it
    h.filing.by.removeDocument = { status: 404, body: { code: 'document_not_found' } };
    h.docs.by.remove = { status: 204, body: undefined };
    const scan = await h.app.inject({ method: 'DELETE', url: `${base}/documents/${DOC}`, headers });
    expect(scan.statusCode).toBe(204);

    // a stale version stops everything: document-service is not touched
    h.filing.by.removeDocument = { status: 409, body: { code: 'case_changed' } };
    const before = h.docs.calls.length;
    const stale = await h.app.inject({
      method: 'DELETE',
      url: `${base}/documents/${DOC}`,
      headers,
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe('case_changed');
    expect(h.docs.calls.length).toBe(before);

    // filing removed it but document-service failed: the user can try again (filing then says 404)
    h.filing.by.removeDocument = { status: 200, body: { id: CASE, version: 10 } };
    h.docs.by.remove = { status: 500, body: undefined };
    const half = await h.app.inject({ method: 'DELETE', url: `${base}/documents/${DOC}`, headers });
    expect(half.statusCode).toBe(502);
  });

  it('maps a confirm conflict to 409 with its code and a bad body to 400', async () => {
    h.filing.by.confirm = { status: 409, body: { code: 'case_changed' } };
    const conflict = await h.app.inject({
      method: 'POST',
      url: `${base}/proposals/${DOC}/confirm`,
      headers,
      payload: { fields: {} },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().code).toBe('case_changed');
    const bad = await h.app.inject({
      method: 'POST',
      url: `${base}/proposals/${DOC}/confirm`,
      headers,
      payload: { fields: 'x' },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('works with a bearer token and no CSRF, passing that token on', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: `${base}/documents/${DOC}/complete`,
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(res.statusCode).toBe(200);
    expect(h.docs.calls[0]).toMatchObject({ op: 'complete', token: 'access-mobile' });
  });
}

function defineRecognisedTextTests(h: DocsHarness) {
  it('relays the recognised text without caching it, and its 404 (K27)', async () => {
    const url = `${base}/documents/${DOC}/text`;
    const text = { documentId: DOC, version: 1, source: 'ocr', lines: [], found: [] };
    h.docs.by.text = { status: 200, body: text };
    const ok = await h.app.inject({ method: 'GET', url, headers });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.json()).toEqual(text);
    h.docs.by.text = { status: 404, body: { code: 'text_not_found' } };
    const none = await h.app.inject({ method: 'GET', url, headers });
    expect(none.statusCode).toBe(404);
    expect(none.json()).toMatchObject({ code: 'text_not_found' });
  });

  it('a scan of no known kind that was typed has the kind the person chose', async () => {
    h.docs.by.list = {
      status: 200,
      body: { documents: [{ documentId: DOC, status: 'unknown', docType: 'unknown' }] },
    };
    h.filing.by.caseDocuments = {
      status: 200,
      body: {
        documents: [
          {
            documentId: DOC,
            docType: 'donation',
            source: 'TYPED',
            status: 'confirmed',
            warnings: [],
          },
        ],
      },
    };
    const r = await h.app.inject({ method: 'GET', url: `${base}/documents`, headers });
    expect(r.json()).toMatchObject({ documents: [{ docType: 'donation', typed: true }] });
  });
}

describe('documents routes', () => {
  const h = new DocsHarness();

  beforeEach(async () => {
    await h.setup();
  });

  defineAccessAndListTests(h);
  defineUploadTests(h);
  defineRelayAndPageTests(h);
  definePlacementTests(h);
  defineProposalAndRemoveTests(h);
  defineRecognisedTextTests(h);
});
