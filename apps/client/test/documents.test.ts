import { describe, expect, it } from 'vitest';
import {
  allFilled,
  fieldsToConfirm,
  bboxToPixels,
  buildConfirmPayload,
  buildManualPayload,
  buildTiles,
  fileProblem,
  initialInputs,
  isUncertain,
  newDocumentId,
  pageOf,
  parseDateText,
  shouldPoll,
  stateWords,
  tileAction,
  tileStateOf,
  canConfirm,
  fill,
  isSlow,
  pageAlt,
  trackFirstSeen,
  yearMismatch,
} from '../src/documents/logic';
import type { DocItem, ProposalField, RequiredDoc } from '../src/documents/types';

const doc = (over: Partial<DocItem>): DocItem => ({
  documentId: 'd1',
  status: 'queued',
  ...over,
});

const req = (docType: string, over: Partial<RequiredDoc> = {}): RequiredDoc => ({
  docType,
  required: true,
  count: 1,
  title: { bg: docType, en: docType },
  ...over,
});

const state = (status: string) => tileStateOf(doc({ status }));

describe('tile state from document status', () => {
  it('maps every service status to a tile state', () => {
    expect(state('awaiting_upload')).toBe('uploading');
    expect(state('uploaded')).toBe('uploading');
    expect(state('queued')).toBe('reading');
    expect(state('reading')).toBe('reading');
    expect(state('done')).toBe('check');
    expect(state('needs_review')).toBe('check');
    expect(state('failed')).toBe('failed');
    expect(state('unknown')).toBe('failed');
    expect(state('rejected')).toBe('failed');
    expect(state('something_from_the_future')).toBe('failed');
  });

  it('shows done only after the values were confirmed, and typed by hand when flagged', () => {
    expect(tileStateOf(doc({ status: 'done', confirmed: true }))).toBe('done');
    expect(tileStateOf(doc({ status: 'failed', typed: true }))).toBe('manual');
    // the tile never depends on anything but the server's answer
    expect(tileStateOf(doc({ status: 'failed' }))).toBe('failed');
    expect(tileStateOf(doc({ status: 'done' }))).toBe('check');
  });

  it('writes the percentage only while uploading', () => {
    expect(stateWords({ state: 'uploading', percent: 41.6 }, 'uploading')).toBe('uploading 42%');
    expect(stateWords({ state: 'uploading' }, 'uploading')).toBe('uploading');
    expect(stateWords({ state: 'reading', percent: 10 }, 'reading')).toBe('reading');
  });

  it('only needed, failed and check tiles can be tapped', () => {
    expect(tileAction('needed')).toBe('capture');
    expect(tileAction('failed')).toBe('capture');
    expect(tileAction('check')).toBe('check');
    expect(tileAction('optional')).toBe('capture');
    expect(tileAction('slow')).toBe('retry');
    for (const s of ['uploading', 'reading', 'done', 'manual'] as const) {
      expect(tileAction(s)).toBe('none');
    }
  });
});

describe('polling decision', () => {
  it('polls while something is queued, reading or just uploaded', () => {
    expect(shouldPoll([{ status: 'done' }, { status: 'queued' }])).toBe(true);
    expect(shouldPoll([{ status: 'reading' }])).toBe(true);
    expect(shouldPoll([{ status: 'uploaded' }])).toBe(true);
  });
  it('stops when nothing is in progress', () => {
    expect(shouldPoll([])).toBe(false);
    expect(shouldPoll([{ status: 'done' }, { status: 'needs_review' }, { status: 'failed' }])).toBe(
      false,
    );
  });
});

describe('building the tile list', () => {
  const required = [
    req('smetka', { required: false }),
    req('sb_45_1', { count: 2 }),
    req('parent_declaration'),
    req('other', { required: false }),
  ];

  it('puts required first, then optional, with a tile per needed copy', () => {
    const tiles = buildTiles(required, []);
    expect(tiles.map((t) => [t.docType, t.section, t.state])).toEqual([
      ['sb_45_1', 'required', 'needed'],
      ['sb_45_1', 'required', 'needed'],
      ['parent_declaration', 'required', 'needed'],
      ['smetka', 'optional', 'optional'],
    ]);
    expect(tiles[0]?.slot).toEqual({ index: 1, of: 2 });
    expect(tiles[2]?.slot).toBeUndefined();
  });

  it('fills slots oldest first, by type or by the hint before the type is known', () => {
    const tiles = buildTiles(required, [
      doc({ documentId: 'b', docType: 'sb_45_1', status: 'done', createdAt: '2026-02-01' }),
      doc({
        documentId: 'a',
        docType: null,
        typeHint: 'sb_45_1',
        status: 'queued',
        createdAt: '2026-01-01',
      }),
    ]);
    const sb = tiles.filter((t) => t.docType === 'sb_45_1');
    expect(sb.map((t) => [t.doc?.documentId, t.state])).toEqual([
      ['a', 'reading'],
      ['b', 'check'],
    ]);
  });

  it('lists documents of other types under "extra", including the catch-all type', () => {
    const tiles = buildTiles(required, [
      doc({ documentId: 'x', docType: 'other', status: 'done' }),
      doc({ documentId: 'y', docType: 'bank_letter', status: 'failed' }),
    ]);
    const extra = tiles.filter((t) => t.section === 'extra');
    expect(extra.map((t) => [t.doc?.documentId, t.docType, t.state])).toEqual([
      ['x', 'other', 'check'],
      ['y', 'bank_letter', 'failed'],
    ]);
  });

  it('adds a slot when more documents were uploaded than the count', () => {
    const tiles = buildTiles(
      [req('sb_45_1')],
      [
        doc({ documentId: 'a', docType: 'sb_45_1', status: 'done', createdAt: '1' }),
        doc({ documentId: 'b', docType: 'sb_45_1', status: 'done', createdAt: '2' }),
      ],
    );
    expect(tiles).toHaveLength(2);
  });

  it('builds typed and done tiles from the server list alone, as after a reload', () => {
    const tiles = buildTiles(required, [
      doc({
        documentId: 't1',
        docType: 'smetka',
        status: 'done',
        typed: true,
        source: 'TYPED',
        createdAt: '2026-03-01',
      }),
      doc({
        documentId: 't2',
        docType: 'other',
        status: 'done',
        typed: true,
        source: 'TYPED',
        createdAt: '2026-03-02',
      }),
      doc({ documentId: 's1', docType: 'sb_45_1', status: 'done', confirmed: true }),
    ]);
    expect(tiles.find((t) => t.docType === 'smetka')?.state).toBe('manual');
    expect(tiles.find((t) => t.key === 't2')).toMatchObject({ section: 'extra', state: 'manual' });
    expect(tiles.find((t) => t.doc?.documentId === 's1')?.state).toBe('done');
  });

  it('shows an upload on its way before the server knows it', () => {
    const tiles = buildTiles(required, [], {
      uploading: { parent_declaration: 40, other: 10 },
    });
    expect(tiles.find((t) => t.docType === 'parent_declaration')).toMatchObject({
      state: 'uploading',
      percent: 40,
    });
    expect(tiles.find((t) => t.docType === 'smetka')?.state).not.toBe('manual');
    expect(tiles.find((t) => t.section === 'extra')).toMatchObject({
      docType: 'other',
      state: 'uploading',
      percent: 10,
    });
  });
});

describe('file check before upload', () => {
  it('accepts PDF, JPEG and PNG up to 20 MB', () => {
    for (const type of ['application/pdf', 'image/jpeg', 'image/png']) {
      expect(fileProblem({ type, size: 1000 })).toBeNull();
    }
    expect(fileProblem({ type: 'image/png', size: 20 * 1024 * 1024 })).toBeNull();
  });
  it('names the problem otherwise', () => {
    expect(fileProblem({ type: 'text/html', size: 10 })).toBe('unsupported_content_type');
    expect(fileProblem({ type: 'image/png', size: 0 })).toBe('unreadable_file');
    expect(fileProblem({ type: 'image/png', size: 20 * 1024 * 1024 + 1 })).toBe('file_too_large');
  });
});

describe('box to pixel math', () => {
  it('scales a relative box to the shown image', () => {
    const box = bboxToPixels([0.1, 0.2, 0.5, 0.3], 400, 800)!;
    expect(box.left).toBeCloseTo(40);
    expect(box.top).toBeCloseTo(160);
    expect(box.width).toBeCloseTo(160);
    expect(box.height).toBeCloseTo(80);
  });
  it('clamps to the page and tolerates swapped corners', () => {
    expect(bboxToPixels([1.2, -0.1, 0.5, 0.25], 100, 100)).toEqual({
      left: 50,
      top: 0,
      width: 50,
      height: 25,
    });
  });
  it('gives null for anything unusable', () => {
    expect(bboxToPixels(null, 100, 100)).toBeNull();
    expect(bboxToPixels([0, 0, 1], 100, 100)).toBeNull();
    expect(bboxToPixels([0.1, 0.1, 0.1, 0.5], 100, 100)).toBeNull();
    expect(bboxToPixels([0, 0, 1, 1], 0, 100)).toBeNull();
    expect(bboxToPixels([0, 0, Number.NaN, 1], 100, 100)).toBeNull();
  });
  it('uses page 0 when the field has no valid page', () => {
    expect(pageOf({ page: 2 })).toBe(2);
    expect(pageOf({ page: null })).toBe(0);
    expect(pageOf({ page: -1 })).toBe(0);
    expect(pageOf(undefined)).toBe(0);
  });
});

describe('optional proposed fields', () => {
  const fields: ProposalField[] = [
    { key: 'income', type: 'money', value: '100', confidence: 1, required: true },
    { key: 'relief_a', type: 'money', value: null, confidence: 0, required: false },
    { key: 'income_code', type: 'text', value: null, confidence: 0, required: false },
  ];
  const inputs = initialInputs(fields, 'en');
  it('lets Confirm through with optional fields empty, and not with a required one empty', () => {
    expect(canConfirm({ fields }, inputs, false)).toBe(true);
    expect(canConfirm({ fields }, { ...inputs, income: '' }, false)).toBe(false);
  });
  it('leaves empty optional fields out of the confirm payload', () => {
    const sent = fieldsToConfirm(fields, inputs);
    expect(sent.map((f) => f.key)).toEqual(['income']);
    expect(buildConfirmPayload(sent, inputs)).toEqual({ ok: { fields: { income: '100.00' } } });
    expect(fieldsToConfirm(fields, { ...inputs, income_code: '101' }).map((f) => f.key)).toEqual([
      'income',
      'income_code',
    ]);
  });
});

describe('check values: inputs and the confirm payload', () => {
  const fields: ProposalField[] = [
    {
      key: 'gross',
      type: 'money',
      value: '12345.50',
      confidence: 0.98,
      page: 0,
      bbox: [0, 0, 1, 1],
    },
    { key: 'tax', type: 'money', value: '1234.00', confidence: 0.6, page: 0, bbox: [0, 0, 1, 1] },
    { key: 'employer', type: 'text', value: 'ACME EOOD', confidence: 0.95 },
    { key: 'issued', type: 'date', value: '2027-01-15', confidence: 0.99 },
    { key: 'missing', type: 'text', value: null, confidence: 0.99 },
  ];

  it('treats a field under 0.9 confidence or without a value as uncertain', () => {
    expect(isUncertain({ confidence: 0.9, value: 'x' })).toBe(false);
    expect(isUncertain({ confidence: 0.89, value: 'x' })).toBe(true);
    expect(isUncertain({ confidence: 1, value: null })).toBe(true);
  });

  it('starts uncertain fields empty and writes the rest in the user language', () => {
    expect(initialInputs(fields, 'bg')).toEqual({
      gross: '12 345,50',
      tax: '',
      employer: 'ACME EOOD',
      issued: '2027-01-15',
      missing: '',
    });
    expect(initialInputs(fields, 'en').gross).toBe('12,345.50');
  });

  it('enables "Looks right" only when every field has a value', () => {
    const inputs = initialInputs(fields, 'bg');
    expect(allFilled(fields, inputs)).toBe(false);
    expect(allFilled(fields, { ...inputs, tax: '1 234,00', missing: 'x' })).toBe(true);
    expect(allFilled(fields, { ...inputs, tax: '  ', missing: 'x' })).toBe(false);
    expect(allFilled([], {})).toBe(false);
  });

  it('builds the payload with the same money parsing as the interview', () => {
    const res = buildConfirmPayload(fields, {
      gross: '12 345,50',
      tax: '1234.5',
      employer: '  ACME EOOD ',
      issued: '15.01.2027',
      missing: 'n/a',
    });
    expect(res).toEqual({
      ok: {
        fields: {
          gross: '12345.50',
          tax: '1234.50',
          employer: 'ACME EOOD',
          issued: '2027-01-15',
          missing: 'n/a',
        },
      },
    });
  });

  it('returns an error code per bad field instead of a payload', () => {
    const res = buildConfirmPayload(fields, {
      gross: 'abc',
      tax: '1,234.567',
      employer: '',
      issued: '31.02.2027',
      missing: 'x',
    });
    expect(res).toEqual({
      errors: {
        gross: 'not_a_number',
        tax: 'too_many_decimals',
        employer: 'required',
        issued: 'not_a_date',
      },
    });
  });

  it('sends only filled fields for a document typed by hand', () => {
    const labelled: ProposalField[] = [
      { key: 'gross', type: 'money', value: null, confidence: 0 },
      { key: 'note', type: 'text', value: null, confidence: 0 },
    ];
    expect(buildManualPayload('sb_45_1', labelled, { gross: '100', note: '' })).toEqual({
      ok: { docType: 'sb_45_1', fields: { gross: '100.00' } },
    });
    expect(buildManualPayload('sb_45_1', labelled, { gross: '', note: ' ' })).toEqual({
      errors: { gross: 'required', note: 'required' },
    });
  });
});

describe('small helpers', () => {
  it('reads dates written the usual ways and refuses impossible ones', () => {
    expect(parseDateText('2027-1-5')).toBe('2027-01-05');
    expect(parseDateText('5/1/2027')).toBe('2027-01-05');
    expect(parseDateText('29.02.2028')).toBe('2028-02-29');
    expect(parseDateText('29.02.2027')).toBeNull();
    expect(parseDateText('soon')).toBeNull();
  });

  it('makes a v4 uuid for a document typed by hand', () => {
    expect(newDocumentId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe('L16: optional tiles', () => {
  it('shows optional (not needed) before anything is added', () => {
    const tiles = buildTiles([req('smetka', { required: false }), req('sb_45_1')], []);
    expect(tiles.map((t) => [t.docType, t.state])).toEqual([
      ['sb_45_1', 'needed'],
      ['smetka', 'optional'],
    ]);
  });
});

describe('L17: checkbox fields', () => {
  const fields: ProposalField[] = [
    { key: 'done', type: 'checkbox', value: true, confidence: 0.95 },
    { key: 'unsure', type: 'checkbox', value: false, confidence: 0.5 },
    { key: 'text', type: 'text', value: 'x', confidence: 0.99 },
  ];
  it('pre-selects confident ones and leaves low confidence empty', () => {
    expect(initialInputs(fields, 'bg')).toEqual({ done: 'true', unsure: '', text: 'x' });
    expect(
      initialInputs([{ key: 'a', type: 'checkbox', value: 'false', confidence: 1 }], 'en'),
    ).toEqual({ a: 'false' });
  });
  it('is not filled until answered, then sends real booleans', () => {
    const inputs = initialInputs(fields, 'bg');
    expect(allFilled(fields, inputs)).toBe(false);
    const answered = { ...inputs, unsure: 'false' };
    expect(allFilled(fields, answered)).toBe(true);
    expect(buildConfirmPayload(fields, answered)).toEqual({
      ok: { fields: { done: true, unsure: false, text: 'x' } },
    });
    expect(buildConfirmPayload(fields, inputs)).toEqual({ errors: { unsure: 'required' } });
  });
});

describe('L19: page image alt', () => {
  it('names the document and the one-based page', () => {
    expect(pageAlt('{title}, страница {n}', 'Служебна бележка', 0)).toBe(
      'Служебна бележка, страница 1',
    );
    expect(pageAlt('{title}, page {n}', 'Certificate', 2)).toBe('Certificate, page 3');
  });
});

describe('L18: year mismatch warning', () => {
  const fields: ProposalField[] = [{ key: 'a', type: 'text', value: 'x', confidence: 1 }];
  const warn = { code: 'year_mismatch', documentYear: 2022, caseYear: 2026 };
  it('needs the extra tap only when the warning is there', () => {
    const inputs = initialInputs(fields, 'bg');
    expect(yearMismatch({ warnings: [warn] })).toEqual(warn);
    expect(canConfirm({ fields, warnings: [warn] }, inputs, false)).toBe(false);
    expect(canConfirm({ fields, warnings: [warn] }, inputs, true)).toBe(true);
    expect(canConfirm({ fields, warnings: [] }, inputs, false)).toBe(true);
    expect(canConfirm({ fields }, inputs, false)).toBe(true);
    expect(yearMismatch({})).toBeUndefined();
  });
  it('still needs every field filled after the override', () => {
    expect(canConfirm({ fields, warnings: [warn] }, { a: '' }, true)).toBe(false);
  });
  it('fills the message placeholders', () => {
    expect(fill('{a} to {b}', { a: 2022, b: 2026 })).toBe('2022 to 2026');
  });
});

describe('L20: slow tiles', () => {
  const T0 = Date.parse('2026-06-01T10:00:00Z');
  const MIN = 60_000;
  it('is slow after 3 minutes by updatedAt, else by first seen', () => {
    const d = doc({ status: 'queued', updatedAt: '2026-06-01T10:00:00Z' });
    expect(tileStateOf(d, { now: T0 + 2 * MIN })).toBe('reading');
    expect(tileStateOf(d, { now: T0 + 3 * MIN + 1 })).toBe('slow');
    const noStamp = doc({ status: 'reading' });
    expect(tileStateOf(noStamp, { now: T0 + 9 * MIN })).toBe('reading');
    expect(tileStateOf(noStamp, { now: T0 + 9 * MIN, firstSeen: { d1: T0 + 7 * MIN } })).toBe(
      'reading',
    );
    expect(tileStateOf(noStamp, { now: T0 + 9 * MIN, firstSeen: { d1: T0 } })).toBe('slow');
  });
  it('restarts the clock after Try again, and ignores other statuses', () => {
    const d = doc({ status: 'queued', updatedAt: '2026-06-01T10:00:00Z' });
    expect(isSlow(d, { now: T0 + 10 * MIN, retriedAt: { d1: T0 + 9 * MIN } })).toBe(false);
    expect(isSlow(doc({ status: 'done', updatedAt: '2020-01-01T00:00:00Z' }), { now: T0 })).toBe(
      false,
    );
  });
  it('tracks when a waiting document was first seen and forgets the rest', () => {
    const seen: Record<string, number> = {};
    trackFirstSeen(
      seen,
      [doc({ documentId: 'a', status: 'queued' }), doc({ documentId: 'b', status: 'done' })],
      100,
    );
    trackFirstSeen(seen, [doc({ documentId: 'a', status: 'reading' })], 200);
    expect(seen).toEqual({ a: 100 });
    trackFirstSeen(seen, [doc({ documentId: 'a', status: 'done' })], 300);
    expect(seen).toEqual({});
  });
});

describe('L21: scanned documents need no session memory', () => {
  it('shows done from the confirmed flag the BFF sets', () => {
    expect(tileStateOf(doc({ status: 'done', confirmed: true }))).toBe('done');
    expect(tileStateOf(doc({ status: 'done' }))).toBe('check');
  });
});
