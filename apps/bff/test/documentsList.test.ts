import { describe, expect, it } from 'vitest';
import type { FakeFiling } from './documentsHarness.js';
import { CASE, DOC, DocsHarness, base, cookie } from './documentsHarness.js';

const D2 = '9c2e3d4f-5a61-4b7c-9d8e-0f1a2b3c4d5e';
const D3 = 'a03f4e5a-6b72-4c8d-8e9f-1a2b3c4d5e6f';

function listDocs(h: DocsHarness) {
  return h.app.inject({ method: 'GET', url: `${base}/documents`, headers: { cookie } });
}

function defineMergeTests(h: DocsHarness) {
  it('merges status, source and warnings from one filing-service call', async () => {
    await h.setup(2000);
    h.docs.by.list = {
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
    h.filing.by.caseDocuments = {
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
    const out = (await listDocs(h)).json().documents;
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
      docType: 'other',
      source: 'TYPED',
      proposalStatus: 'confirmed',
      typed: true,
    });
    expect(out[3]).toEqual({ documentId: 'queued-one', status: 'queued' });
    const asked = h.filing.calls.filter((c) => c.op === 'caseDocuments');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ token: 'access-session', args: [CASE] });
    expect(h.filing.calls.some((c) => c.op === 'proposal')).toBe(false);
  });
}

/** The one document of the list, read as an invoice, as filing-service says `more` about it. */
async function listedAs(h: DocsHarness, more: object): Promise<unknown> {
  await h.setup(2000);
  h.docs.by.list = {
    status: 200,
    body: { documents: [{ documentId: DOC, status: 'done', docType: 'invoice' }] },
  };
  const entry = { documentId: DOC, docType: 'invoice', source: 'SCANNED', status: 'proposed' };
  h.filing.by.caseDocuments = {
    status: 200,
    body: { documents: [{ ...entry, warnings: [], ...more }] },
  };
  return (await listDocs(h)).json<{ documents: unknown[] }>().documents[0];
}

function definePlacementTests(h: DocsHarness) {
  it('says where the person keeps a document and that it is outside the return (TX21)', async () => {
    const placed = await listedAs(h, { placedType: 'sb_45_1' });
    expect(placed).toMatchObject({ docType: 'invoice', placedType: 'sb_45_1' });
    expect(placed).not.toHaveProperty('outsideReturn');
    expect(await listedAs(h, { outsideReturn: true })).toMatchObject({ outsideReturn: true });
  });

  it('gives a document typed over the type its values are of, not the one read (TX21)', async () => {
    const more = { source: 'TYPED', status: 'confirmed', docType: 'sb_45_1' };
    expect(await listedAs(h, more)).toMatchObject({ docType: 'sb_45_1', typed: true });
  });
}

function defineTypedAndLabelTests(h: DocsHarness) {
  it('adds typed-by-hand documents that document-service never saw', async () => {
    await h.setup(2000);
    h.docs.by.list = { status: 200, body: { documents: [{ documentId: DOC, status: 'done' }] } };
    h.filing.by.caseDocuments = {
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
    const out = (await listDocs(h)).json().documents;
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
    await h.setup(2000);
    h.docs.by.list = { status: 200, body: { documents: [{ documentId: DOC, status: 'done' }] } };
    h.filing.by.caseDocuments = {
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
    const out = (await listDocs(h)).json().documents;
    expect(out[0].label).toBe('Employer A');
    expect(out[1].label).toBe('Employer B');
    expect(out[2]).not.toHaveProperty('label');
  });
}

function defineRobustnessTests(h: DocsHarness) {
  it('does not invent entries for scanned documents document-service no longer lists', async () => {
    await h.setup(2000);
    h.docs.by.list = { status: 200, body: { documents: [] } };
    h.filing.by.caseDocuments = {
      status: 200,
      body: {
        documents: [{ documentId: D2, source: 'SCANNED', status: 'confirmed', warnings: [] }],
      },
    };
    expect((await listDocs(h)).json().documents).toEqual([]);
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
      await h.setup(30);
      h.docs.by.list = { status: 200, body: stored };
      arrange(h.filing);
      const res = await listDocs(h);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ required: [], documents: stored.documents });
      await h.app.close();
    }
  });
}

describe('documents list merged with filing-service state (L21, L22)', () => {
  const h = new DocsHarness();

  defineMergeTests(h);
  definePlacementTests(h);
  defineTypedAndLabelTests(h);
  defineRobustnessTests(h);
});
