import { describe, expect, it } from 'vitest';
import {
  draftOf,
  emptyDraft,
  isBlank,
  readDrafts,
  typedInto,
} from '../src/features/firm/corporate/model/drafts';
import type { FormPart } from '../src/features/firm/corporate/model/drafts';
import {
  FORMS,
  advancesInput,
  draftsOf,
  forecastDrafts,
  patchOf,
  sizeDrafts,
  sizeInput,
  withholdingInput,
} from '../src/features/firm/corporate/model/forms';
import type { StoredForm } from '../src/features/firm/corporate/model/forms';
import { corporateNotice } from '../src/features/firm/corporate/model/notices';
import type {
  AdvancesInput,
  CorporateYearData,
  SizeInput,
  WithholdingInput,
} from '../src/features/firm/corporate/model/types';
import {
  SECTIONS,
  adjustmentGroups,
  assetLines,
  orderedFindings,
  paperParts,
  parseSection,
  placeOf,
  stepsOf,
  yearToFile,
} from '../src/features/firm/corporate/model/year';
import { movesOf } from '../src/features/firm/accounting/model/monthMoves';
import { CORPORATE_PERMISSIONS } from '../src/features/firm/corporate/model/access';
import { corporateMessages } from '../src/i18n/corporateMessages';
import {
  corporateLayout,
  corporateResult,
  corporateYear,
  yearData,
  yearView,
} from './corporateFixtures';
import { MEMBER, me } from './firmFixtures';
import { ACCOUNTANT } from './vatFixtures';

const PARTS: FormPart[] = Object.values<readonly FormPart[]>(FORMS).flat();
const partOf = (key: string): FormPart => {
  const part = PARTS.find((p) => p.key === key);
  if (!part) throw new Error(`no part ${key}`);
  return part;
};
const valuesOf = (read: ReturnType<typeof readDrafts>) => {
  if ('wrong' in read) throw new Error(`wrong: ${read.wrong.part}.${read.wrong.field}`);
  return read.values;
};

/** Every message the forms ask for about a part. */
function partKeys({ key, many, fields }: FormPart): string[] {
  const lists = key === 'adjustments' ? ['row', 'empty'] : ['row', 'empty', 'add'];
  return [
    `firm.corp.part.${key}`,
    `firm.corp.part.${key}.note`,
    ...(many ? lists.map((of) => `firm.corp.${of}.${key}`) : []),
    ...fields.map((f) => `firm.corp.field.${key}.${f.name}`),
    ...fields.filter((f) => f.hint).map((f) => `firm.corp.hint.${key}.${f.name}`),
  ];
}

type Names<T> = Record<keyof Required<T>, true>;
type Data = CorporateYearData;
type Expense = NonNullable<Data['expenseTax']>;
/** The fields of each schema, checked by the compiler: a new field of the contract has to be added here and in a form. */
const SCHEMAS = {
  statements: {
    income: true,
    expenses: true,
    netSales: true,
    separateIncome: true,
    separateExpenses: true,
  } satisfies Names<NonNullable<Data['statements']>>,
  donations: { kind: true, amount: true, ref: true } satisfies Names<Data['donations'][number]>,
  interest: {
    expense: true,
    allExpense: true,
    income: true,
    averageDebt: true,
    averageEquity: true,
  } satisfies Names<NonNullable<Data['interest']>>,
  adjustments: { code: true, direction: true, amount: true, ref: true } satisfies Names<
    Data['adjustments'][number]
  >,
  assets: {
    ref: true,
    category: true,
    option: true,
    taxValue: true,
    accumulated: true,
    accounting: true,
    months: true,
    percent: true,
    acquiredOn: true,
    limitedYears: true,
  } satisfies Names<Data['assets'][number]>,
  losses: { year: true, amount: true, used: true, foreign: true } satisfies Names<
    Data['losses'][number]
  >,
  openDifferences: { code: true, amount: true } satisfies Names<Data['openDifferences'][number]>,
  expenseTax: { representative: true, publicDebts: true, taxedByCompany: true } satisfies Names<
    Omit<Expense, 'social' | 'personalUse'>
  >,
  social: { kind: true, amount: true, personMonths: true, ref: true } satisfies Names<
    NonNullable<Expense['social']>[number]
  >,
  personalUse: {
    kind: true,
    cost: true,
    method: true,
    privateUnits: true,
    totalUnits: true,
    ref: true,
  } satisfies Names<NonNullable<Expense['personalUse']>[number]>,
  advances: {
    kind: true,
    declared: true,
    paid: true,
    voluntary: true,
    yearlyInterestPercent: true,
  } satisfies Names<NonNullable<Data['advances']>>,
  forecast: {
    forecastProfit: true,
    netSalesTwoYearsBefore: true,
    foundedYear: true,
    expectedProfit: true,
    reorganised: true,
    voluntary: true,
  } satisfies Names<Omit<AdvancesInput, 'entityKind'>>,
  payments: {
    kind: true,
    date: true,
    amount: true,
    treatyPercent: true,
    residenceProof: true,
    yearTotal: true,
  } satisfies Names<Omit<WithholdingInput['payments'][number], 'ref'>>,
  distribution: {
    distributableProfit: true,
    statementsAdopted: true,
    decisionMinuted: true,
  } satisfies Names<NonNullable<WithholdingInput['distribution']>>,
  years: { year: true, assets: true, netSales: true, staff: true } satisfies Names<
    SizeInput['years'][number]
  >,
};

const full = yearData({
  donations: [{ kind: 'listed', amount: '50.00', ref: null }],
  interest: {
    expense: '10.00',
    allExpense: '12.00',
    income: '0.00',
    averageDebt: '5.00',
    averageEquity: '-7.00',
  },
  losses: [{ year: 2024, amount: '30.00', used: '0.00', foreign: false }],
  openDifferences: [{ code: 'UNPAID', amount: '20.00' }],
  expenseTax: {
    representative: '5.00',
    publicDebts: false,
    taxedByCompany: true,
    social: [{ kind: 'insurance', amount: '9.00', personMonths: 12, ref: null }],
    personalUse: [
      {
        kind: 'vehicle',
        cost: '8.00',
        method: 'UNITS',
        privateUnits: 1,
        totalUnits: 4,
        ref: null,
      },
    ],
  },
  advances: {
    kind: 'QUARTERLY',
    declared: '12.50',
    paid: '0.00',
    voluntary: false,
    yearlyInterestPercent: '12.5',
  },
  relief: '3.00',
});
const stored: StoredForm[] = ['figures', 'adjustments', 'assets', 'losses', 'expenses', 'advances'];

describe('the forms of a tax year', () => {
  it.each(Object.entries(SCHEMAS))('asks for every field of the contract in %s', (key, names) => {
    const asked = partOf(key).fields.map((f) => f.name);
    expect(new Set(asked)).toEqual(new Set(Object.keys(names)));
  });

  it.each(['bg', 'en'] as const)('has words for every part, field and hint in %s', (lang) => {
    const keys = [...PARTS.flatMap(partKeys), ...SECTIONS.map((s) => `firm.corp.section.${s}`)];
    expect(keys.filter((key) => !(key in corporateMessages[lang]))).toEqual([]);
  });

  it('has the same keys in both languages', () => {
    expect(Object.keys(corporateMessages.en)).toEqual(Object.keys(corporateMessages.bg));
  });

  it.each(stored.flatMap((form) => (['bg', 'en'] as const).map((lang) => [form, lang] as const)))(
    'sends %s back as it was stored when nothing was typed (%s)',
    (form, lang) => {
      const patch = patchOf(form, valuesOf(readDrafts(FORMS[form], draftsOf(form, full, lang))));
      expect(full).toMatchObject(patch);
      expect(Object.keys(patch).length).toBeGreaterThan(0);
    },
  );

  it('sends null for a set that was emptied and leaves its required fields alone', () => {
    const drafts = draftsOf('figures', full, 'bg');
    const empty = { ...drafts, statements: [emptyDraft(partOf('statements'))], interest: [{}] };
    const patch = patchOf('figures', valuesOf(readDrafts(FORMS.figures, empty)));
    expect(patch.statements).toBeNull();
    expect(patch.interest).toBeNull();
    expect(patch.entityKind).toBe('company');
    expect(patchOf('expenses', valuesOf(readDrafts(FORMS.expenses, {}))).expenseTax).toBeNull();
  });
});

const GOOD = { ref: 'A', category: 'IV', taxValue: '10', months: '12' };
/** Reads two assets, the second one with these fields. */
const readSecond = (over: Record<string, string>) =>
  readDrafts([partOf('assets')], { assets: [GOOD, { ...GOOD, ref: 'B', ...over }] });

describe('what is typed into a form', () => {
  it.each([
    ['income', '', 'required'],
    ['income', 'сто', 'amount'],
    ['income', '1,234', 'amount'],
    ['netSales', '-1', 'amount'],
  ])('stops at %s "%s": %s', (field, typed, problem) => {
    const drafts = { statements: [{ income: '1', expenses: '1', [field]: typed }] };
    expect(readDrafts([partOf('statements')], drafts)).toEqual({
      wrong: { part: 'statements', row: 0, field, problem },
    });
  });

  it('names the row of a list that is wrong', () => {
    expect(readSecond({ months: '1,5' })).toMatchObject({ wrong: { row: 1, problem: 'whole' } });
    expect(readSecond({ percent: '101' })).toMatchObject({ wrong: { row: 1, problem: 'percent' } });
    expect(readSecond({ acquiredOn: '31.2.2026' })).toMatchObject({
      wrong: { row: 1, problem: 'day' },
    });
    expect(readSecond({ acquiredOn: '5.1.2026', percent: '12,5' })).toMatchObject({
      values: { assets: [{ ref: 'A' }, { acquiredOn: '2026-01-05', percent: '12.5' }] },
    });
  });

  it('drops what no longer means anything when a choice changes', () => {
    const category = partOf('assets').fields.find((f) => f.name === 'category');
    if (!category) throw new Error('no category');
    const draft = { category: 'IV', option: 'x', limitedYears: '5', ref: 'A' };
    expect(typedInto(draft, category, 'VI')).toEqual({
      category: 'VI',
      option: '',
      limitedYears: '',
      ref: 'A',
    });
  });

  it('writes amounts and days as the language does, and no zeros in optional fields', () => {
    const fields = partOf('assets').fields;
    const [asset] = full.assets;
    if (!asset) throw new Error('no asset');
    expect(draftOf(fields, asset, 'bg')).toMatchObject({
      taxValue: '300,00',
      accumulated: '',
      acquiredOn: '05.01.2026',
      months: '12',
    });
    expect(draftOf(fields, asset, 'en').taxValue).toBe('300.00');
    expect(isBlank(partOf('assets'), emptyDraft(partOf('assets')))).toBe(true);
  });
});

const ends = (year: number, netSales: string) => ({
  year,
  assets: '100.00',
  netSales,
  averageStaff: 3,
});

describe('the checks nobody stores', () => {
  it('fills the forecast with the sales of two years before and the profit computed last', () => {
    const drafts = forecastDrafts(
      yearData(),
      [ends(2024, '700.00'), ends(2025, '1.00')],
      '90.00',
      'bg',
    );
    expect(drafts.forecast?.[0]).toMatchObject({
      netSalesTwoYearsBefore: '700,00',
      expectedProfit: '90,00',
      forecastProfit: '',
    });
    const typed = { forecast: [{ ...drafts.forecast?.[0], forecastProfit: '60' }] };
    expect(advancesInput('company', valuesOf(readDrafts(FORMS.forecast, typed)))).toMatchObject({
      entityKind: 'company',
      forecastProfit: '60.00',
      netSalesTwoYearsBefore: '700.00',
      foundedYear: null,
    });
  });

  it('numbers the payments instead of naming anyone', () => {
    const payment = { kind: 'dividend', date: '30.6.2026', amount: '1000' };
    const input = withholdingInput(
      valuesOf(readDrafts(FORMS.dividends, { payments: [payment, payment], distribution: [{}] })),
    );
    expect(input.payments.map((p) => p.ref)).toEqual(['1', '2']);
    expect(input.payments[0]).toMatchObject({ date: '2026-06-30', amount: '1000.00' });
    expect(input.distribution).toBeNull();
  });

  it('takes at most three year ends, the newest first, and always the tax year', () => {
    const known = [2022, 2023, 2024, 2025, 2027].map((year) => ends(year, '10.00'));
    const drafts = sizeDrafts(yearData(), known, 'en');
    expect(drafts.years?.map((y) => y.year)).toEqual(['2026', '2025', '2024']);
    expect(drafts.years?.[0]).toMatchObject({ netSales: '4900.00', assets: '' });
    const typed = { ...drafts, years: [{ year: '2026', assets: '1', netSales: '2', staff: '3' }] };
    expect(sizeInput('company', valuesOf(readDrafts(FORMS.size, typed)))).toMatchObject({
      entityKind: 'company',
      years: [{ year: 2026, assets: '1.00', netSales: '2.00', staff: 3 }],
    });
  });
});

const finding = (code: string, severity: string) => ({
  code,
  severity,
  ref: null,
  field: null,
  text: { bg: '', en: '' },
  legalRef: null,
});

const done = (view: ReturnType<typeof yearView>) =>
  stepsOf(view)
    .filter((s) => s.done)
    .map((s) => s.key);

describe('the tax year on screen', () => {
  it('reads the section of an address and nothing else', () => {
    expect(parseSection('assets')).toBe('assets');
    expect(parseSection('nothing')).toBe('overview');
    expect(parseSection(undefined)).toBe('overview');
  });

  it.each([
    ['assets[0].months', 'assets'],
    ['expenseTax.social', 'expenses'],
    ['statements', 'figures'],
    ['unknown', null],
    [null, null],
  ])('sends a finding on %s to %s', (field, place) => {
    expect(placeOf(field)).toBe(place);
  });

  it('puts what blocks first, however the severity is spelled', () => {
    const found = orderedFindings([
      finding('a', 'warning'),
      finding('b', 'BLOCKS_FILING'),
      finding('c', 'blocks_filing'),
    ]);
    expect(found.map((f) => [f.finding.code, f.blocks])).toEqual([
      ['b', true],
      ['c', true],
      ['a', false],
    ]);
  });

  it('groups the adjustments and the lines, without empty groups', () => {
    expect(adjustmentGroups(corporateLayout).map((g) => g.group)).toEqual([
      'PERMANENT',
      'TEMPORARY',
      'RECALCULATED',
    ]);
    expect(paperParts(corporateResult().result.workingPaper).map((p) => p.section)).toEqual([
      'ACCOUNTS',
      'INCREASES',
      'TAX',
    ]);
  });

  it('subtracts the tax depreciation from the accounting one and leaves an unknown asset open', () => {
    const [asset] = yearData().assets;
    if (!asset) throw new Error('no asset');
    const data = yearData({
      assets: [asset, { ...asset, ref: 'Нов', accounting: '0.10' }],
      otherDepreciation: '0.20',
    });
    const sides = assetLines(data, corporateResult().result.assets);
    expect(sides.lines[0]).toMatchObject({
      accounting: '100.00',
      tax: '150.00',
      difference: '-50.00',
    });
    expect(sides.lines[1]).toMatchObject({ tax: null, difference: null, left: null });
    expect(sides).toMatchObject({ accounting: '100.30', tax: '150.00', difference: '-49.70' });
  });

  it('counts a computation as done only while nothing blocks it or changed after it', () => {
    expect(done(yearView())).toEqual(['figures', 'computed']);
    expect(done(yearView({ result: corporateResult({ blocked: true }) }))).toEqual(['figures']);
    const { computed } = yearData();
    if (!computed) throw new Error('not computed');
    const stale = corporateYear('open', [], { computed: { ...computed, stale: true } });
    expect(done(yearView({ year: stale }))).toEqual(['figures']);
    expect(done(yearView({ year: corporateYear('closed') }))).not.toContain('filed');
    expect(done(yearView({ year: corporateYear('filed') }))).toHaveLength(5);
  });

  it.each([
    ['2027-01-01', 2026],
    ['2027-06-30', 2026],
    ['2027-07-01', 2027],
  ])('offers on %s the year %i', (today, year) => {
    expect(yearToFile(today)).toBe(year);
  });

  it('keeps a year sent to review by the member from being approved by the same member', () => {
    const own = corporateYear('checked', [], {
      checked: { at: '2027-02-11T09:00:00Z', by: MEMBER },
    });
    const member = me({ permissions: [...ACCOUNTANT, 'accounting.close'] });
    expect(
      movesOf(own, member, CORPORATE_PERMISSIONS).find((m) => m.key === 'approve')?.blocked,
    ).toBe('self');
  });
});

const refused = (status: number, code: string, errors: { field: string; code: string }[] = []) =>
  corporateNotice({ status, code, errors, details: {} });

describe('a refused call on a tax year', () => {
  it.each([
    [409, 'previous_year_open', 'previous_year_open', false],
    [409, 'transition_not_allowed', 'transition_not_allowed', true],
    [409, 'something_new', 'record_changed', true],
    [403, 'x', 'forbidden', false],
    [404, 'x', 'not_found', false],
    [422, 'x', 'invalid', false],
    [500, 'x', 'failed', false],
  ])('says %i %s as %s', (status, code, key, reload) => {
    expect(refused(status, code)).toMatchObject({ key: `firm.corp.problem.${key}`, reload });
  });

  it('says that something was entered twice, not that the year exists', () => {
    expect(refused(422, 'validation_failed', [{ field: 'assets', code: 'duplicate' }]).key).toBe(
      'firm.corp.problem.twice',
    );
  });

  it('has a sentence in both languages for whatever it says', () => {
    const codes = ['twice', 'too_long', 'no_profile', 'engine_unavailable', 'record_changed'];
    for (const code of codes) {
      expect(corporateMessages.bg).toHaveProperty([`firm.corp.problem.${code}`]);
      expect(corporateMessages.en).toHaveProperty([`firm.corp.problem.${code}`]);
    }
  });
});
