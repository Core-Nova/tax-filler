import { afterEach, describe, expect, it } from 'vitest';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { pageEntries } from '../src/features/firm/model/palette';
import { tabsFor } from '../src/features/firm/model/clientTabs';
import { navGroups } from '../src/features/firm/model/workspaceNav';
import {
  filledAmounts,
  isZero,
  parseAmount,
  sumAmounts,
} from '../src/features/firm/accounting/model/amounts';
import { parseDay } from '../src/features/firm/accounting/model/days';
import {
  amountsWith,
  draftBody,
  draftOf,
  draftPatch,
  draftProblems,
  emptyDraft,
  nextDraft,
} from '../src/features/firm/vat/model/entryDraft';
import { NO_FILTER, isFiltered, shownColumns } from '../src/features/firm/vat/model/ledgerView';
import {
  isLate,
  isMonth,
  monthToFile,
  shiftMonth,
} from '../src/features/firm/accounting/model/months';
import { blockersOf, missingKey, outcomeLine } from '../src/features/firm/vat/model/months';
import { moveInputProblem } from '../src/features/firm/accounting/model/monthMoves';
import { offeredMoves } from '../src/features/firm/vat/model/moves';
import { vatNotice } from '../src/features/firm/vat/model/notices';
import {
  emptyPosting,
  postingBody,
  postingProblem,
} from '../src/features/firm/vat/model/postingDraft';
import {
  profileBody,
  profileDraft,
  profileProblem,
} from '../src/features/firm/vat/model/profileDraft';
import { reasonKey } from '../src/features/firm/vat/model/reasons';
import { groupedCells, orderedFindings } from '../src/features/firm/vat/model/returnCells';
import { vatMessages } from '../src/i18n/vatMessages';
import { MEMBER, me } from './firmFixtures';
import {
  ACCOUNTANT,
  OTHER,
  VAT_NUMBER,
  computed,
  entry,
  finding,
  layout,
  period,
  profile,
} from './vatFixtures';

const CLOSER = [...ACCOUNTANT, 'accounting.close'];
const problem = (status: number, code: string, details = {}, errors: { code: string }[] = []) =>
  vatNotice({ status, code, details, errors });

afterEach(() => {
  setFlagOverride('firm.accounting', undefined);
});

describe('VAT months', () => {
  it('counts months over a year end and names the one to file next', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(monthToFile('2026-12-27')).toBe('2026-11');
    expect(monthToFile('2027-01-02')).toBe('2026-12');
    expect(isMonth('2026-13')).toBe(false);
  });

  it('is late only after its last day and never once filed', () => {
    const due = { date: '2026-12-14' };
    expect(isLate(due, 'open', '2026-12-14')).toBe(false);
    expect(isLate(due, 'open', '2026-12-15')).toBe(true);
    expect(isLate(due, 'filed', '2026-12-15')).toBe(false);
    expect(isLate(null, 'open', '2026-12-15')).toBe(false);
  });

  it('says the result with the amount it is about, and nothing invented for an unknown one', () => {
    const { outcome } = computed();
    expect(outcomeLine(outcome)).toEqual({ key: 'firm.vat.outcome.to_pay', amount: '20.00' });
    expect(outcomeLine({ ...outcome, outcome: 'new_kind' })).toEqual({
      key: 'firm.vat.outcome.other',
      amount: null,
    });
  });

  it('counts only what blocks', () => {
    const missing = [
      { code: 'draft_entries', count: 2, blocking: true },
      { code: 'no_entries', count: 0, blocking: false },
    ];
    const result = {
      outcome: null,
      currency: null,
      missing,
      blockingFindings: 3,
      warnings: 5,
      engineProblem: null,
    };
    expect(blockersOf(result as never)).toBe(4);
    expect(blockersOf(null)).toBe(0);
  });
});

describe('typed amounts and dates', () => {
  it('keeps amounts as decimal text and refuses what is none', () => {
    expect(parseAmount('1 234,5')).toBe('1234.50');
    expect(parseAmount('-7')).toBe('-7.00');
    expect(parseAmount('-0,00')).toBe('0.00');
    expect(parseAmount('')).toBe('');
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('1234567890123')).toBeNull();
    expect(parseAmount('ten')).toBeNull();
    expect(isZero('0.00')).toBe(true);
    expect(filledAmounts({ '11': '1.00', '12': '0.00' })).toEqual({ '11': '1.00' });
  });

  it('reads a date in the two usual forms and refuses a day that does not exist', () => {
    expect(parseDay('5.11.2026')).toBe('2026-11-05');
    expect(parseDay('2026-11-05')).toBe('2026-11-05');
    expect(parseDay('31.11.2026')).toBeNull();
    expect(parseDay('')).toBeNull();
  });
});

const type = (amounts: Record<string, string>, column: string, typed: string) =>
  amountsWith(layout.sales, amounts, [column, typed], 'bg');

describe('a ledger row', () => {
  it('is refused with a missing type, a type of the other ledger, a wrong date or amount', () => {
    expect(draftProblems(emptyDraft(), layout, 'sales')).toEqual({ documentType: 'required' });
    const draft = {
      ...emptyDraft(),
      documentType: '07',
      documentDate: '40.11.2026',
      branch: 'x',
      amounts: { '11': 'abc' },
    };
    expect(draftProblems(draft, layout, 'sales')).toEqual({
      'amount:11': 'amount',
      documentType: 'unknown_code',
      documentDate: 'date',
      branch: 'number',
    });
    expect(
      draftProblems({ ...draft, documentDate: '', branch: '', amounts: {} }, layout, 'purchases'),
    ).toEqual({});
  });

  it('is sent in its stored form, and the next row keeps the type and the date', () => {
    const draft = {
      ...emptyDraft(),
      documentType: '01',
      documentNumber: ' 42 ',
      documentDate: '5.11.2026',
      amounts: { '11': '100', '12': '' },
    };
    expect(draftBody(draft)).toMatchObject({
      documentNumber: '42',
      documentDate: '2026-11-05',
      partnerId: null,
      amounts: { '11': '100.00' },
    });
    expect(nextDraft(draft)).toMatchObject({
      documentType: '01',
      documentDate: '5.11.2026',
      documentNumber: '',
      amounts: {},
    });
  });

  it('changes only what differs, and clears an amount with null', () => {
    const stored = entry(1);
    const draft = draftOf(stored, 'bg');
    expect(draft.amounts['11']).toBe('100,00');
    expect(draftPatch(draft, stored)).toEqual({});
    const changed = { ...draft, subject: 'Goods', amounts: { '11': '90', '12': '' } };
    expect(draftPatch(changed, stored)).toEqual({
      subject: 'Goods',
      amounts: { '11': '90.00', '12': null },
    });
  });

  it('fills in the total of its columns until the person writes another', () => {
    const first = type({}, '11', '0,10');
    expect(first).toEqual({ '9': '0,10', '11': '0,10' });
    const both = type(first, '17', '0,20');
    expect(both['9']).toBe('0,30');
    expect(type(both, '17', 'x')['9']).toBe('0,30');
    expect(type({ ...both, '9': '5' }, '11', '1')['9']).toBe('5');
    expect(type(both, '9', '7')).toEqual({ ...both, '9': '7' });
    expect(type({ '9': '1', '11': '1' }, '11', '')['9']).toBe('');
    expect(sumAmounts(['-1.05', '0.95'])).toBe('-0.10');
  });

  it('shows the columns in use and the first ones of the ledger', () => {
    const columns = shownColumns(layout, 'sales', { '18': '0.00' }, [
      entry(1, { amounts: { '17': '5.00' } }),
    ]);
    expect(columns.map((c) => c.column)).toEqual(['9', '10', '11', '12', '17']);
    expect(isFiltered(NO_FILTER)).toBe(false);
    expect(isFiltered({ ...NO_FILTER, duplicates: true })).toBe(true);
  });
});

const keys = (p: ReturnType<typeof period>, permissions: string[]) =>
  offeredMoves(p, me({ permissions })).map((m) => [m.key, m.blocked]);

describe('the moves of a month', () => {
  it('come from the service; the ones it does not offer say why', () => {
    expect(keys(period(), CLOSER)).toEqual([['check', null]]);
    expect(keys(period('open', []), ['accounting.read'])).toEqual([['check', 'write']]);
    const own = period('checked', [['back_to_open', 'open']], {
      checked: { by: MEMBER, at: '2026-12-05T10:00:00Z' },
    });
    expect(keys(own, CLOSER)).toEqual([
      ['approve', 'self'],
      ['close', 'approval'],
      ['back_to_open', null],
    ]);
    const others = period('checked', [['back_to_open', 'open']], {
      checked: { by: OTHER, at: '2026-12-05T10:00:00Z' },
    });
    expect(keys(others, ACCOUNTANT)).toEqual([
      ['approve', 'close'],
      ['close', 'close'],
      ['back_to_open', null],
    ]);
  });

  it('ask for the incoming number and a day that has come', () => {
    const today = '2026-12-14';
    expect(moveInputProblem('file', {}, null, today)).toBe('incomingNumber');
    expect(moveInputProblem('file', { incomingNumber: '1' }, '2026-12-15', today)).toBe('filedOn');
    expect(moveInputProblem('file', { incomingNumber: '1' }, today, today)).toBeNull();
    expect(moveInputProblem('close', {}, null, today)).toBeNull();
    expect(moveInputProblem('close', { declarantId: '12' }, null, today)).toBe('declarantId');
    expect(moveInputProblem('reopen', { reason: ' ' }, null, today)).toBe('reason');
  });
});

describe('refusals', () => {
  it('have a sentence, never a raw code', () => {
    expect(problem(409, 'entries_changed')).toMatchObject({
      key: 'firm.vat.problem.entries_changed',
      reload: true,
    });
    expect(problem(409, 'period_incomplete', { missing: ['draft_entries'] }).missing).toEqual([
      'draft_entries',
    ]);
    expect(problem(400, 'bad_request', {}, [{ code: 'other_period' }]).key).toBe(
      'firm.vat.problem.other_period',
    );
    expect(problem(412, 'whatever').key).toBe('firm.vat.problem.failed');
    expect(problem(403, 'x').key).toBe('firm.vat.problem.forbidden');
  });
});

describe('the return', () => {
  it('is shown in the parts of the form, and what blocks comes first', () => {
    const groups = groupedCells(computed().cells).map((g) => [g.group, g.cells.map((c) => c.cell)]);
    expect(groups).toEqual([
      ['charged', ['11', '21']],
      ['credit', ['33']],
      ['result', ['50']],
    ]);
    const result = computed({
      findings: [finding({ code: 'a' }), finding({ code: 'b', severity: 'blocks_filing' })],
    });
    expect(orderedFindings(result).map((f) => f.code)).toEqual(['b', 'a']);
    expect(orderedFindings(null)).toEqual([]);
  });
});

describe('the facts of a document', () => {
  it('need a document, a number, a day and an amount', () => {
    const draft = emptyPosting();
    expect(postingProblem(draft)).toBe('document');
    const chosen = { ...draft, documentId: 'f1' };
    expect(postingProblem(chosen)).toBe('documentNumber');
    expect(postingProblem({ ...chosen, documentNumber: '1' })).toBe('documentDate');
    const dated = { ...chosen, documentNumber: '1', documentDate: '5.11.2026' };
    expect(postingProblem(dated)).toBe('lines');
    const line = { rate: '20', base: '100', vat: '', noVatReason: '' };
    expect(postingProblem({ ...dated, lines: [line] })).toBeNull();
  });

  it('go to the side of the ledger, with the credit only for purchases', () => {
    const draft = {
      ...emptyPosting(),
      documentId: 'f1',
      documentNumber: '1',
      documentDate: '5.11.2026',
      country: 'de',
      credit: 'FULL',
      lines: [{ rate: '20', base: '100', vat: '20', noVatReason: '' }],
    };
    expect(postingBody(draft, 'sales', 1)).toMatchObject({ side: 'SELLER', credit: null });
    expect(postingBody(draft, 'purchases', 3)).toMatchObject({
      side: 'BUYER',
      documentVersion: 3,
      credit: 'FULL',
      partner: { country: 'DE', vatNumber: null },
      lines: [{ rate: '20', base: '100.00', vat: '20.00', noVatReason: null }],
    });
  });
});

describe('the accounting profile form', () => {
  it('asks for a number with its country, the ground, the day and a coefficient up to 1', () => {
    const draft = profileDraft(null, '2026');
    expect(profileProblem(draft)).toBeNull();
    expect(profileProblem({ ...draft, vatNumber: '000' })).toBe('vatNumber');
    const numbered = { ...draft, vatNumber: VAT_NUMBER.toLowerCase() };
    expect(profileProblem(numbered)).toBe('ground');
    expect(profileProblem({ ...numbered, ground: 'mandatory' })).toBe('from');
    const full = { ...numbered, ground: 'mandatory', from: '1.1.2020' };
    expect(profileProblem(full)).toBeNull();
    expect(profileProblem({ ...full, coefficient: '1,2' })).toBe('coefficient');
    expect(profileProblem({ ...full, coefficient: '0,85' })).toBeNull();
  });

  it('replaces the latest period and keeps the earlier ones and the fields it does not show', () => {
    const stored = profile({
      vatRegistrations: [
        { vatNumber: VAT_NUMBER, ground: 'old', from: '2010-01-01', to: '2012-01-01' },
        { vatNumber: VAT_NUMBER, ground: 'mandatory', from: '2020-01-01', to: null },
      ],
      creditCoefficients: [
        { year: 2025, value: '0.50' },
        { year: 2026, value: '0.70' },
      ],
      representatives: [
        { name: 'Sample Person', capacity: 'authorised', from: '2020-01-01', town: 'Sample town' },
      ],
    });
    const body = profileBody(
      { ...profileDraft(stored, '2026'), to: '31.10.2026', coefficient: '0,9' },
      stored,
    );
    expect(body.vatRegistrations).toEqual([
      { vatNumber: VAT_NUMBER, ground: 'old', from: '2010-01-01', to: '2012-01-01' },
      { vatNumber: VAT_NUMBER, ground: 'mandatory', from: '2020-01-01', to: '2026-10-31' },
    ]);
    expect(body.creditCoefficients).toEqual([
      { year: 2025, value: '0.50' },
      { year: 2026, value: '0.90' },
    ]);
    expect(body.representatives?.[0]).toMatchObject({ town: 'Sample town' });
  });
});

function pages(permissions: string[]) {
  const member = me({ permissions });
  return {
    nav: navGroups(member)
      .flatMap((g) => g.items.map((i) => i.key))
      .includes('vat'),
    palette: pageEntries(member, (k) => k).some((e) => e.id === 'page:vat'),
    tab: tabsFor(member).includes('accounting'),
  };
}

describe('where VAT is offered', () => {
  it('only with the flag and the permission', () => {
    expect(pages(ACCOUNTANT)).toEqual({ nav: false, palette: false, tab: false });
    setFlagOverride('firm.accounting', true);
    expect(pages(ACCOUNTANT)).toEqual({ nav: true, palette: true, tab: true });
    expect(pages(['firm.read'])).toEqual({ nav: false, palette: false, tab: false });
  });
});

const names = (t: string) => (t.match(/\{\w+\}/g) ?? []).sort((a, b) => a.localeCompare(b));

describe('the copy', () => {
  const { bg, en } = vatMessages;

  it('has the same keys in both languages', () => {
    expect(Object.keys(bg)).toEqual(Object.keys(en));
    expect(Object.values({ ...bg, ...en }).filter((t) => t.trim() === '')).toEqual([]);
  });

  it('has the same placeholders in both languages', () => {
    const differ = Object.keys(bg).filter((k) => {
      const key = k as keyof typeof bg;
      return names(bg[key]).join() !== names(en[key]).join();
    });
    expect(differ).toEqual([]);
  });

  it('has a sentence for every code built into a key', () => {
    const codes = [
      'draft_entries',
      'duplicate_entries',
      'previous_month_open',
      'representative',
      'no_entries',
      '?',
    ];
    const reasons = ['no_rule', 'unconfirmed_rule', 'other_period', 'vat_mismatch', '?'];
    const keys = [...codes.map(missingKey), ...reasons.map(reasonKey)];
    expect(keys.filter((k) => !(k in bg))).toEqual([]);
  });
});
