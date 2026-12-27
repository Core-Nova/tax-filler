/** A synthetic form and a synthetic answer of the engine for the quarterly advance tax (TX23); every amount is made up. */
import type {
  AdvanceTaxKind,
  AdvanceTaxLayout,
  AdvanceTaxLine,
  AdvanceTaxQuarter,
  AdvanceTaxResult,
  AdvanceTaxSums,
  RuleDueDate,
} from '@taxfiller/api-types';

const text = (bg: string, en: string) => ({ bg, en });

const WORK = text('Доходи от дейност', 'Income from work');
const RENT = text('Доходи от наем', 'Income from rent');

const kind = (code: string, group: 'business' | 'rent', over: Partial<AdvanceTaxKind>) => ({
  code,
  name: text(code, code),
  group,
  groupName: group === 'rent' ? RENT : WORK,
  expensePercent: '10',
  legalRef: 'Закон чл. 31',
  ...over,
});

function due(period: string, day: string, effectiveDue = day): RuleDueDate {
  return {
    ruleKey: 'advance_tax_quarterly',
    title: text('Авансов данък', 'Advance tax'),
    period,
    due: day,
    effectiveDue,
    legalRef: 'Закон чл. 67',
  };
}

const DATES = [
  due('2026-Q1', '2026-04-30'),
  due('2026-Q2', '2026-07-31'),
  due('2026-Q3', '2026-10-31', '2026-11-02'),
  null,
];

export const LAYOUT: AdvanceTaxLayout = {
  taxYear: 2026,
  currency: 'EUR',
  packVersion: 'test',
  packChecksum: 'test',
  kinds: [
    kind('306', 'business', {
      name: text('Свободна професия', 'Liberal profession'),
      expensePercent: '25',
    }),
    kind('307', 'business', {
      name: text('Възнаграждение по извънтрудово правоотношение', 'Pay under a civil contract'),
      expensePercent: '25',
    }),
    kind('401', 'rent', {
      name: text('Наем на недвижимо имущество', 'Rent of immovable property'),
    }),
  ],
  quarters: DATES.map((d, i) => ({ quarter: i + 1, period: `2026-Q${String(i + 1)}`, due: d })),
  noAdvance: text('За четвъртото тримесечие няма авансов данък.', 'The fourth quarter has none.'),
};

const SUMS: AdvanceTaxSums = {
  income: '12000.00',
  expenses: '1200.00',
  taxable: '10800.00',
  contributions: '600.00',
  base: '10200.00',
  tax: '1020.00',
  withheld: '0.00',
  paid: '0.00',
};

const LINE: AdvanceTaxLine = {
  kind: '401',
  name: text('Наем на недвижимо имущество', 'Rent of immovable property'),
  group: 'rent',
  ref: 'q2-1',
  amount: '12000.00',
  expensePercent: '10',
  expenses: '1200.00',
  taxable: '10800.00',
  payerWithholds: false,
  withheld: '0.00',
  explanation: text('Доходът без разходите по закон.', 'The income less the statutory expenses.'),
  legalRef: 'Закон чл. 31',
};

export function quarterResult(over: Partial<AdvanceTaxQuarter> = {}): AdvanceTaxQuarter {
  return {
    quarter: 2,
    period: '2026-Q2',
    status: 'OWED',
    explanation: text('Дължи се авансов данък.', 'Advance tax is owed.'),
    lines: [LINE],
    groups: [
      {
        group: 'rent',
        name: RENT,
        taxable: '10800.00',
        contributions: '600.00',
        base: '10200.00',
        percent: '10',
        tax: '1020.00',
        explanation: text(
          'Доходът без вноските, по 10%.',
          'The income less contributions, by 10%.',
        ),
        legalRef: 'Закон чл. 44',
      },
    ],
    sums: SUMS,
    yearToDate: { ...SUMS, tax: '1520.00', paid: '500.00' },
    toPay: '1020.00',
    overpaid: '0.00',
    due: due('2026-Q2', '2026-07-31'),
    cells: [
      {
        key: 'filer',
        part: 'I',
        row: '2',
        column: null,
        name: text('Подава получателят', 'Filed by the recipient'),
        value: 'X',
        verify: true,
      },
      {
        key: 'tax_art_44',
        part: 'IV',
        row: null,
        column: '4',
        name: text('Дължим авансов данък', 'Advance tax due'),
        value: '1020.00',
        verify: true,
      },
    ],
    ...over,
  };
}

export function resultOf(
  quarter: Partial<AdvanceTaxQuarter> = {},
  over: Partial<AdvanceTaxResult> = {},
): AdvanceTaxResult {
  return {
    taxYear: 2026,
    currency: 'EUR',
    packVersion: 'test',
    packChecksum: 'test',
    blocked: false,
    form: {
      code: '4001',
      name: text('Декларация за дължими данъци', 'Declaration of taxes due'),
      legalRef: 'Закон чл. 55',
      fileAvailable: false,
      fileNote: text('Файл не се създава.', 'No file is made.'),
      filingNote: text('Подава се по електронен път.', 'It is filed electronically.'),
    },
    quarters: [quarterResult(quarter)],
    findings: [],
    verify: [{ key: 'rounding', text: text('Няма правило за закръгляне.', 'No rounding rule.') }],
    notChecked: [{ key: 'interest', text: text('Лихвата не се смята.', 'Interest is left out.') }],
    ...over,
  };
}
