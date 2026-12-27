import { describe, expect, it } from 'vitest';
import {
  EMPTY_DRAFT,
  type Income,
  checkDraft,
  currentQuarter,
  hasIncome,
  quarterOf,
  readAmount,
  withIncome,
  withQuarter,
  withoutIncome,
} from '../src/features/advanceTax/model/draft';
import { kindGroups, kindHelp, searchKinds } from '../src/features/advanceTax/model/kinds';
import {
  cellPlace,
  dueWords,
  findingSubject,
  isAmount,
  minus,
  movedWords,
  quarterOfPeriod,
} from '../src/features/advanceTax/model/words';
import { copy } from '../src/i18n/copy';
import { moneyWords } from '../src/i18n/money';
import { LAYOUT, quarterResult, resultOf } from './advanceTaxFixtures';

const RENT: Omit<Income, 'id'> & { id: null } = {
  id: null,
  kind: '401',
  amount: '900.00',
  withheld: false,
  withheldAmount: null,
};
const bg = (key: string, values?: Record<string, string>) => copy('bg', key, values);
const codes = (query: string) => searchKinds(LAYOUT.kinds, query, 'BG').map((k) => k.code);

/** What a finding with this reference is said to be about. */
const about = (ref: string | null) =>
  findingSubject(
    { code: 'x', severity: 'WARNING', field: null, legalRef: null, ref, text: { bg: '', en: '' } },
    resultOf(),
    'bg',
    bg,
  );

describe('amounts as typed', () => {
  it.each([
    ['1 234,5', '1234.50'],
    ['1234.50', '1234.50'],
    ['0', '0.00'],
  ])('reads %s', (raw, ok) => {
    expect(readAmount(raw)).toEqual({ ok });
  });

  it.each([
    ['', 'required'],
    ['сто', 'not_an_amount'],
    ['-5', 'not_an_amount'],
    ['9999999999', 'too_large'],
  ])('refuses "%s"', (raw, error) => {
    expect(readAmount(raw)).toEqual({ error });
  });

  it('keeps an amount, its minus and its currency on one line', () => {
    expect(moneyWords('-1234567.50', 'EUR', 'bg')).toBe('-1\u00a0234\u00a0567,50\u00a0€');
    expect(minus('0.00')).toBe('0.00');
    expect(minus('5.00')).toBe('-5.00');
  });
});

describe('the quarter shown first', () => {
  it.each([
    ['2026-02-10', 1],
    ['2026-04-30', 1], // the last day still counts
    ['2026-05-01', 2],
    ['2026-11-02', 3], // the day it was moved to, not the one in the law
    ['2026-11-03', 4],
    ['2027-03-01', 4],
  ])('on %s is %i', (today, quarter) => {
    expect(currentQuarter(LAYOUT, today)).toBe(quarter);
  });
});

describe('the draft', () => {
  it('numbers the incomes of a quarter and never gives a number twice while its income is there', () => {
    let draft = withIncome(withIncome(EMPTY_DRAFT, 1, RENT), 1, RENT);
    expect(quarterOf(draft, 1).incomes.map((i) => i.id)).toEqual(['q1-1', 'q1-2']);
    draft = withIncome(withoutIncome(draft, 1, 'q1-1'), 1, RENT);
    expect(quarterOf(draft, 1).incomes.map((i) => i.id)).toEqual(['q1-2', 'q1-3']);
    expect(hasIncome(draft)).toBe(true);
    expect(hasIncome(EMPTY_DRAFT)).toBe(false);
  });

  it('changes an income in place', () => {
    const draft = withIncome(withIncome(EMPTY_DRAFT, 1, RENT), 1, {
      ...RENT,
      id: 'q1-1',
      amount: '5.00',
    });
    expect(quarterOf(draft, 1).incomes).toEqual([{ ...RENT, id: 'q1-1', amount: '5.00' }]);
  });
});

describe('the request', () => {
  it('needs an income in the chosen quarter', () => {
    expect(checkDraft(EMPTY_DRAFT, 1)).toEqual({ input: null, noIncome: true, problems: [] });
  });

  it('leaves out what is not known: contributions, an untouched quarter and every later one', () => {
    let draft = withIncome(EMPTY_DRAFT, 3, RENT);
    draft = withQuarter(draft, 1, { paid: '50' });
    draft = withIncome(draft, 4, RENT);
    expect(checkDraft(draft, 3).input).toEqual({
      quarters: [
        { quarter: 1, paid: '50.00' }, // the incomes are not known, so they are not sent as none
        {
          quarter: 3,
          incomes: [
            { kind: '401', amount: '900.00', payerWithholds: false, withheld: null, ref: 'q3-1' },
          ],
          contributions: null,
        },
      ],
    });
  });

  it('says that an earlier quarter had no income', () => {
    const draft = withQuarter(withIncome(EMPTY_DRAFT, 2, RENT), 1, { noIncome: true });
    expect(checkDraft(draft, 2).input?.quarters[0]).toEqual({
      quarter: 1,
      incomes: [],
      contributions: null,
    });
  });

  it('sends the tax withheld only for an income it was withheld from', () => {
    const draft = withIncome(EMPTY_DRAFT, 1, { ...RENT, withheld: true, withheldAmount: '81.00' });
    expect(checkDraft(draft, 1).input?.quarters[0]?.incomes?.[0]).toMatchObject({
      payerWithholds: true,
      withheld: '81.00',
    });
  });

  it('names the field that is no amount, and forgives one of a later quarter', () => {
    let draft = withIncome(EMPTY_DRAFT, 1, RENT);
    draft = withQuarter(draft, 1, { contributions: 'x' });
    draft = withQuarter(draft, 2, { paid: 'x' });
    expect(checkDraft(draft, 1)).toEqual({
      input: null,
      noIncome: false,
      problems: [{ quarter: 1, field: 'contributions' }],
    });
  });
});

describe('finding a kind', () => {
  it('by its name, by everyday words, in the other language and by its code', () => {
    expect(codes('')).toEqual(['306', '307', '401']);
    expect(codes('граждански')).toEqual(['307']);
    expect(codes('апартамент')).toEqual(['401']);
    expect(codes('RENT  flat')).toEqual(['401']);
    expect(codes('306')).toEqual(['306']);
    expect(codes('няма такова')).toEqual([]);
  });

  it('has no everyday words for another country, and says nothing instead of a key', () => {
    expect(kindHelp('XT', '401', 'bg')).toBe('');
  });

  it('groups them as they are taxed', () => {
    expect(kindGroups(LAYOUT.kinds).map((g) => [g.key, g.kinds.length])).toEqual([
      ['business', 2],
      ['rent', 1],
    ]);
  });
});

describe('words', () => {
  const [first, , third] = LAYOUT.quarters.map((q) => q.due);

  it('says the working day and why it moved', () => {
    if (!first || !third) throw new Error('the fixture has both dates');
    expect(dueWords(first, 'bg', bg)).toBe('до 30.04.2026 (четвъртък)');
    expect(movedWords(first, 'bg', bg)).toBeNull();
    expect(dueWords(third, 'bg', bg)).toBe('до 02.11.2026 (понеделник)');
    expect(movedWords(third, 'bg', bg)).toContain('31.10.2026 (събота)');
  });

  it('names what a finding is about', () => {
    expect(about('2026-Q1')).toBe('Първо тримесечие на 2026\u00a0г.');
    expect(about('q2-1')).toBe('Наем на недвижимо имущество');
    expect(about('q9-9')).toBe('');
    expect(about(null)).toBe('');
  });

  it('says where on the form, without a row nobody knows', () => {
    const places = quarterResult().cells.map((c) => cellPlace(c, bg));
    expect(places).toEqual(['Част I, ред 2', 'Част IV, колона 4']);
    expect(['X', '1020.00', '12'].map(isAmount)).toEqual([false, true, true]);
  });

  it('reads the quarter of a period', () => {
    expect(quarterOfPeriod('2026-Q3')).toBe(3);
    expect(quarterOfPeriod('2026-03')).toBeUndefined();
    expect(quarterOfPeriod(null)).toBeUndefined();
  });
});
