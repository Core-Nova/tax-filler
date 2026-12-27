import { describe, expect, it } from 'vitest';
import {
  EMPTY_ASSET,
  assetBody,
  assetProblems,
  draftOfAsset,
  parseMonth,
  planYears,
} from '../src/features/firm/books/model/assetDraft';
import { accountOf, searchAccounts } from '../src/features/firm/books/model/chart';
import {
  draftOfEntry,
  emptyEntry,
  entryBody,
  entryProblems,
  hasProblem,
  missingAmount,
  totalsOf,
} from '../src/features/firm/books/model/entryDraft';
import { groupOf } from '../src/features/firm/books/model/firmMonth';
import { chosenItems, suggestionKey } from '../src/features/firm/books/model/matching';
import { movesOf } from '../src/features/firm/accounting/model/monthMoves';
import { BOOK_PERMISSIONS } from '../src/features/firm/books/model/access';
import { bookNotice } from '../src/features/firm/books/model/notices';
import { booksHref, parseSection, placeOf } from '../src/features/firm/books/model/places';
import { lastDay, partnersBySide } from '../src/features/firm/books/model/reports';
import { bookMessages } from '../src/i18n/bookMessages';
import { asset, chart, entry, openItems, period, suggestion } from './bookFixtures';
import { MEMBER, me } from './firmFixtures';
import { ENTITY } from './vatFixtures';

const typed = (lines: { account?: string; debit?: string; credit?: string }[]) => {
  const draft = emptyEntry('2026-11-15');
  const [blank] = draft.lines;
  if (!blank) throw new Error('no line');
  return {
    ...draft,
    description: 'Sample',
    lines: lines.map((line, key) => ({ ...blank, key, ...line })),
  };
};

describe('an entry as it is typed', () => {
  it('says what is missing and on which side, to the cent', () => {
    const { lines } = typed([
      { account: '411', debit: '0,10' },
      { account: '411', debit: '0,20' },
      { account: '702', credit: '0,30' },
    ]);
    expect(totalsOf(lines)).toEqual({ debit: '0.30', credit: '0.30', difference: '0.00' });
    expect(missingAmount(lines)).toBeNull();
    expect(missingAmount(lines.slice(0, 2))).toEqual({ side: 'credit', amount: '0.30' });
    expect(missingAmount(lines.slice(2))).toEqual({ side: 'debit', amount: '0.30' });
  });

  it('refuses unknown accounts, both sides on a line and sums that differ', () => {
    const problems = entryProblems(
      typed([
        { account: '999', debit: '1' },
        { account: '702', debit: '1', credit: '1' },
      ]),
      chart,
    );
    expect(problems.lines).toEqual({ 0: { account: 'account' }, 1: { debit: 'side' } });
    expect(problems.unbalanced).toBe(true);
    expect(hasProblem(problems)).toBe(true);
  });

  it('leaves blank lines out and sends accounts by id', () => {
    const draft = typed([{ account: '411', debit: '5' }, {}, { account: '702', credit: '5' }]);
    expect(hasProblem(entryProblems(draft, chart))).toBe(false);
    const body = entryBody(draft, chart);
    expect(body.entryDate).toBe('2026-11-15');
    expect(body.lines.map((l) => [l.accountId, l.debit, l.credit])).toEqual([
      [accountOf(chart, '411')?.id, '5.00', '0.00'],
      [accountOf(chart, '702')?.id, '0.00', '5.00'],
    ]);
  });

  it('comes back unchanged from a stored draft', () => {
    const body = entryBody(draftOfEntry(entry(), 'bg'), chart);
    expect(body.lines.map((l) => [l.debit, l.credit])).toEqual([
      ['120.00', '0.00'],
      ['0.00', '120.00'],
    ]);
  });
});

describe('bank matching', () => {
  const one = suggestion();
  it('needs a tick, an amount for each, and no more than what is left', () => {
    const key = suggestionKey(one);
    expect(chosenItems([one], {}, '100.00').problem).toBe('none');
    expect(chosenItems([one], { [key]: '' }, '100.00').problem).toBe('amount');
    expect(chosenItems([one], { [key]: '-5' }, '100.00').problem).toBe('amount');
    expect(chosenItems([one], { [key]: '100,01' }, '100.00').problem).toBe('more');
    expect(chosenItems([one], { [key]: '40' }, '100.00')).toEqual({
      problem: null,
      items: [{ entryId: one.item.entryId, lineNo: 1, amount: '40.00' }],
    });
  });
});

describe('fixed assets', () => {
  it('reads a month as it is written here', () => {
    expect(parseMonth('11.2026')).toBe('2026-11');
    expect(parseMonth('13.2026')).toBeNull();
  });

  it('asks only for the plans that are switched on', () => {
    const none = assetProblems({ ...EMPTY_ASSET, depreciated: false, taxed: false }, chart);
    expect(Object.keys(none)).not.toContain('planMonths');
    expect(Object.keys(none)).not.toContain('taxRate');
    expect(Object.keys(assetProblems(EMPTY_ASSET, chart))).toContain('planMonths');
  });

  it('sends a stored asset back unchanged', () => {
    const { data } = asset();
    const draft = draftOfAsset(asset(), chart, 'bg');
    expect(assetProblems(draft, chart)).toEqual({});
    expect(assetBody(draft, chart)).toMatchObject({
      acquiredOn: data.acquiredOn,
      cost: data.cost,
      assetAccountId: data.assetAccountId,
      accounting: data.accounting,
      tax: null,
    });
  });

  it('puts the years of both plans side by side', () => {
    const rows = planYears([{ year: 2026 }], [{ year: 2026 }, { year: 2027 }]);
    expect(rows.map((r) => [r.year, Boolean(r.accounting), Boolean(r.tax)])).toEqual([
      [2026, true, true],
      [2027, false, true],
    ]);
  });
});

describe('the close of a period', () => {
  const all = me({ permissions: ['accounting.read', 'accounting.write', 'accounting.close'] });
  it('keeps a step on screen with the reason it is not offered', () => {
    const mine = period('checked', [], { checked: { by: MEMBER, at: '2026-12-01T08:00:00Z' } });
    const blocked = movesOf(mine, all, BOOK_PERMISSIONS).map((m) => [m.key, m.blocked]);
    expect(blocked).toEqual([
      ['approve', 'self'],
      ['close', 'approval'],
      ['back_to_open', 'state'],
    ]);
    const reader = me({ permissions: ['accounting.read'] });
    expect(movesOf(period(), reader, BOOK_PERMISSIONS)[0]?.blocked).toBeNull();
    expect(movesOf(period('open', []), reader, BOOK_PERMISSIONS)[0]?.blocked).toBe('write');
  });

  it('leaves out the step a month of the books does not have', () => {
    const closed = period('closed', []);
    expect(movesOf(closed, all, BOOK_PERMISSIONS, ['file']).map((m) => m.key)).toEqual(['reopen']);
    expect(movesOf(closed, all, BOOK_PERMISSIONS).map((m) => m.key)).toContain('file');
  });
});

const refused = (code: string, details = {}, errors: { field: string; code: string }[] = []) =>
  bookNotice({ code, status: 409, details, errors });

describe('a refused call', () => {
  it.each([
    'account_has_balance',
    'entry_settled',
    'entry_reversed',
    'later_period_closed',
    'posting_account_missing',
    'nothing_to_post',
    'period_incomplete',
  ])('says %s in both languages', (code) => {
    const { key } = refused(code);
    expect(key).toBe(`firm.books.problem.${code}`);
    expect(bookMessages.bg).toHaveProperty([key]);
    expect(bookMessages.en).toHaveProperty([key]);
  });

  it.each(['books_checked', 'books_closed', 'journal_entry_posted'])(
    'says the lock %s and offers to read again',
    (lockReason) => {
      const notice = refused('record_locked', { lockReason });
      expect(notice.key).toBe(`firm.books.problem.${lockReason}`);
      expect(notice.reload).toBe(true);
    },
  );

  it('names the account and the points behind it, and never shows an unknown code', () => {
    expect(refused('posting_account_missing', { account: '702' }).values).toEqual({
      account: '702',
    });
    expect(refused('period_incomplete', { missing: ['draft_entries'] }).missing).toEqual([
      'draft_entries',
    ]);
    expect(refused('something_new').key).toBe('firm.books.problem.record_changed');
    expect(refused('invalid', {}, [{ field: 'lines', code: 'unbalanced' }]).key).toBe(
      'firm.books.problem.unbalanced',
    );
  });
});

describe('small things', () => {
  it('has the same texts in both languages and no empty one', () => {
    expect(Object.keys(bookMessages.en)).toEqual(Object.keys(bookMessages.bg));
    const all = [...Object.values(bookMessages.bg), ...Object.values(bookMessages.en)];
    expect(all.filter((t) => !t.trim())).toEqual([]);
  });

  it('finds accounts by number and by name', () => {
    expect(searchAccounts(chart, '41').map((a) => a.data.code)).toEqual(['411']);
    expect(searchAccounts(chart, 'сметка 70').map((a) => a.data.code)).toEqual(['702']);
  });

  it('keeps the place in the address and falls back to the month', () => {
    expect(booksHref(ENTITY, '2026-11', 'bank')).toBe(
      `/firm/books/${ENTITY}?section=bank&month=2026-11`,
    );
    expect(parseSection('nothing')).toBe('month');
    expect(placeOf('bank_unmatched')).toBe('bank');
    expect(placeOf('previous_open')).toBeNull();
  });

  it('knows the last day of a month and who owes whom', () => {
    expect(lastDay('2028-02')).toBe('2028-02-29');
    const sides = partnersBySide(openItems);
    expect([sides.receivable.length, sides.payable.length]).toEqual([1, 0]);
  });

  it('groups the companies of a month', () => {
    const row = {
      entityId: ENTITY,
      clientId: ENTITY,
      entityName: null,
      started: false,
      monthId: null,
      status: null,
      checkedBy: null,
      drafts: null,
      bankOpen: null,
    };
    expect(groupOf(row)).toBe('not_started');
    expect(groupOf({ ...row, started: true })).toBe('none');
    expect(groupOf({ ...row, started: true, status: { key: 'closed', tone: 'success' } })).toBe(
      'closed',
    );
  });
});
