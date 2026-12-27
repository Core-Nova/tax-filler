import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { describe, expect, it } from 'vitest';
import { buildTiles, tileAction, tileMore } from '../src/documents/logic';
import { moveTarget, placeOf } from '../src/documents/placement';
import type { DocItem, RequiredDoc } from '../src/documents/types';
import { recentItems, rememberType } from '../src/features/documentTypes/model/recentTypes';
import { MAX_HITS, searchTypes } from '../src/features/documentTypes/model/searchTypes';
import { groupsOf, makeTypeBook, typeOf } from '../src/features/documentTypes/model/typeBook';
import { typeInfo, typesPage } from './documentTypeFixtures';

/** TX21: a document stays on the tile it was added to; the scan's reading never moves it by itself. */

const required: RequiredDoc[] = [
  { docType: 'sb_45_1', required: true, title: { bg: 'Бележка', en: 'Certificate' } },
  { docType: 'donation', required: false, title: { bg: 'Дарение', en: 'Donation' } },
  { docType: 'other', required: false, title: { bg: 'Друг', en: 'Other' } },
];
const doc = (over: Partial<DocItem>): DocItem => ({
  documentId: 'd1',
  status: 'done',
  typeHint: 'sb_45_1',
  ...over,
});
const tileOf = (over: Partial<DocItem>, onlyKept?: ReadonlySet<string>) => {
  const tiles = buildTiles(required, [doc(over)], onlyKept ? { onlyKept } : {});
  const held = tiles.filter((t) => t.doc);
  expect(held).toHaveLength(1); // never lost, never shown twice
  return held[0];
};

describe('the tile of a scanned document', () => {
  it('the same type: stays, and its values are checked', () => {
    expect(tileOf({ docType: 'sb_45_1' })).toMatchObject({ docType: 'sb_45_1', state: 'check' });
  });

  it('another type of the return: stays on its tile and asks', () => {
    const tile = tileOf({ docType: 'donation' });
    expect(tile).toMatchObject({ docType: 'sb_45_1', state: 'sort', readType: 'donation' });
    expect(tileAction('sort')).toBe('none');
    expect(moveTarget(required, 'donation')).toBe('tile');
  });

  it('a type outside the return: stays on its tile and asks, also when the server marks it', () => {
    const tile = tileOf({ docType: 'invoice', outsideReturn: true });
    expect(tile).toMatchObject({ docType: 'sb_45_1', state: 'sort', readType: 'invoice' });
    expect(moveTarget(required, 'invoice')).toBe('others');
    expect(moveTarget(required, 'other')).toBe('others');
  });

  it('unknown: stays on its tile, to be typed or replaced', () => {
    const tile = tileOf({ status: 'unknown', docType: 'unknown' });
    expect(tile).toMatchObject({ docType: 'sb_45_1', state: 'failed' });
    expect(tile?.readType).toBeUndefined();
  });

  it('asks nothing while the file is still being read or could not be opened', () => {
    expect(tileOf({ status: 'reading', docType: null })?.state).toBe('reading');
    expect(tileOf({ status: 'failed', docType: null })?.state).toBe('failed');
  });

  it('a file added without a tile goes where it was recognised', () => {
    expect(tileOf({ docType: 'donation', typeHint: null })?.docType).toBe('donation');
    expect(tileOf({ docType: 'donation', typeHint: 'other' })?.docType).toBe('donation');
  });
});

describe('after the person answered', () => {
  it('"Keep it here": the values read belong to another document, so they are typed', () => {
    const tile = tileOf({ docType: 'donation', placedType: 'sb_45_1' });
    expect(tile).toMatchObject({ docType: 'sb_45_1', state: 'type' });
    expect(tileAction('type')).toBe('type');
  });

  it('"Move it": on the tile of the type read, its values are checked', () => {
    const tile = tileOf({ docType: 'donation', placedType: 'donation' });
    expect(tile).toMatchObject({ docType: 'donation', state: 'check' });
  });

  it('moved to the other documents: kept, the return takes nothing from it', () => {
    const tile = tileOf({ docType: 'invoice', placedType: 'invoice', outsideReturn: true });
    expect(tile).toMatchObject({ section: 'extra', docType: 'invoice', state: 'kept' });
    expect(tileAction('kept')).toBe('none');
  });

  it('stored values decide over every earlier answer', () => {
    expect(placeOf(doc({ docType: 'donation', confirmed: true }))).toEqual({
      docType: 'donation',
      open: false,
    });
    expect(tileOf({ docType: 'donation', typed: true })).toMatchObject({
      docType: 'donation',
      state: 'manual',
    });
  });
});

describe('documents beside the return', () => {
  const lease = { typeHint: 'lease', status: 'unknown', docType: null } as const;

  it('are kept, not "could not read", when the return takes nothing from their type', () => {
    expect(tileOf(lease)?.state).toBe('failed');
    expect(tileOf(lease, new Set(['lease']))?.state).toBe('kept');
  });

  it('can be removed, and their type changed while no values are stored', () => {
    const kept = tileOf(lease, new Set(['lease']));
    if (!kept) throw new Error('no tile');
    expect(tileMore(kept)).toEqual(['remove']);
    expect(tileMore(kept, true)).toEqual(['changeType', 'remove']);
    expect(tileMore({ ...kept, state: 'reading' }, true)).toEqual([]);
    expect(tileMore({ ...kept, state: 'manual' }, true)).toEqual(['edit', 'remove']);
  });

  it('carry the name of their type', () => {
    const title = { bg: 'Наем', en: 'Lease' };
    const [, , extra] = buildTiles(required, [doc(lease)], { titleOf: () => title });
    expect(extra).toMatchObject({ section: 'extra', title });
  });
});

const numbered = (n: string) =>
  typeInfo({ docType: `t${n}`, title: { bg: `Вид ${n}`, en: `Kind ${n}` } });
const keys = (items: DocumentTypeInfo[]) => items.map((i) => i.docType);

describe('the registry in the picker', () => {
  const book = makeTypeBook(typesPage);

  it('finds a type by words of its title or help, in either language, without accents or case', () => {
    expect(keys(searchTypes(book, '  ФАКТУРА ').items)).toEqual(['invoice']);
    expect(keys(searchTypes(book, 'invoice').items)).toEqual(['invoice']);
    expect(keys(searchTypes(book, 'чл.45 ал 1').items)).toEqual(['sb_45_1']);
    expect(searchTypes(book, 'zzz')).toEqual({ items: [], total: 0 });
    expect(searchTypes(book, ' . ')).toEqual({ items: [], total: 0 });
  });

  it('puts titles before help texts and lists no more than a choice', () => {
    const many = Array.from({ length: MAX_HITS + 5 }, (_, i) => numbered(String(i)));
    const last = typeInfo({ docType: 'last', title: { bg: 'Помощ', en: 'Only word' } });
    const big = makeTypeBook({ groups: typesPage.groups, items: [...many, last] });
    const hits = searchTypes(big, 'вид');
    expect(hits.total).toBe(MAX_HITS + 5);
    expect(hits.items).toHaveLength(MAX_HITS);
    expect(keys(searchTypes(big, 'only word').items)[0]).toBe('last');
  });

  it('knows a type by its alias and leaves empty groups out', () => {
    expect(typeOf(book, 'payroll_sheet')?.docType).toBe('payroll');
    expect(typeOf(book, 'nothing')).toBeUndefined();
    expect(groupsOf(book).map((g) => g.group.key)).not.toContain('empty');
  });

  it('remembers the last five types, newest first, and never one with special data', () => {
    const invoice = typeOf(book, 'invoice');
    const sick = typeOf(book, 'sick_note');
    if (!invoice || !sick) throw new Error('fixture');
    expect(rememberType(['a', 'invoice', 'b', 'c', 'd'], invoice)).toEqual([
      'invoice',
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(rememberType(['a'], sick)).toEqual(['a']);
    expect(keys(recentItems(book, ['sick_note', 'gone', 'invoice']))).toEqual(['invoice']);
  });
});
