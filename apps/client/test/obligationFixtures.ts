/** Synthetic questions and a synthetic answer of the engine for "My obligations" (TX20); no real person, amounts made up. */
import type {
  ObligationDate,
  ObligationQuestion,
  ObligationQuestions,
  PersonObligation,
  PersonObligations,
} from '@taxfiller/api-types';

const text = (bg: string, en: string) => ({ bg, en });

export function question(key: string, over: Partial<ObligationQuestion> = {}): ObligationQuestion {
  return {
    key,
    type: 'yes_no',
    text: text(`Въпрос ${key}?`, `Question ${key}?`),
    help: null,
    options: [],
    askWhen: [],
    optional: false,
    amounts: [],
    ...over,
  };
}

const option = (value: string, bg: string, en: string) => ({ value, label: text(bg, en) });

export const QUESTIONS: ObligationQuestion[] = [
  question('resident', {
    type: 'choice',
    text: text('Живя ли в България?', 'Did you live in Bulgaria?'),
    options: [option('yes', 'Да', 'Yes'), option('no', 'Не', 'No')],
  }),
  question('work', {
    type: 'multi_choice',
    text: text('Как работи?', 'How did you work?'),
    help: text('Избери всичко, което важи.', 'Choose everything that applies.'),
    options: [
      option('employed', 'На трудов договор', 'Employed'),
      option('freelance', 'На свободна професия', 'As a freelancer'),
    ],
  }),
  question('activity_from', {
    type: 'date',
    text: text('От коя дата работиш за себе си?', 'Since when have you worked for yourself?'),
    askWhen: [{ question: 'work', any: ['freelance'] }],
  }),
  question('activity_until', {
    type: 'date',
    optional: true,
    text: text('Ако си спрял, кога?', 'If you stopped, when?'),
    askWhen: [{ question: 'work', any: ['freelance'] }],
  }),
  question('loans', {
    text: text('Имаш ли невърнат заем?', 'Is there a loan not repaid?'),
    amounts: [
      {
        key: 'loans_year',
        title: text('Остатък за годината', 'What is left of the year'),
        value: '1234.50',
        unit: 'EUR',
        legalRef: null,
        verify: true,
      },
    ],
  }),
];

export const QUESTIONS_BODY: ObligationQuestions = {
  taxYear: 2026,
  packVersion: 'test',
  currency: 'EUR',
  languages: ['bg', 'en'],
  questions: QUESTIONS,
};

export function dateOf(due: string, over: Partial<ObligationDate> = {}): ObligationDate {
  return {
    ruleKey: 'rule',
    title: text('Срок', 'Date'),
    period: null,
    due,
    effectiveDue: due,
    passed: false,
    optional: false,
    ...over,
  };
}

export function obligation(key: string, over: Partial<PersonObligation> = {}): PersonObligation {
  const dates = over.dates ?? [];
  return {
    key,
    code: 'X1',
    title: text(`Задължение ${key}`, `Obligation ${key}`),
    actions: ['file'],
    authority: 'nra',
    recurrence: 'year',
    optional: false,
    reasons: [{ text: text(`Причина ${key}.`, `Reason ${key}.`), questions: ['work'] }],
    next: dates.find((d) => !d.passed) ?? null,
    dates,
    needsDate: null,
    legalRef: 'Закон чл. 1',
    note: null,
    documents: [],
    amounts: [],
    penalty: null,
    support: { level: 'no', note: null },
    verify: false,
    ...over,
  };
}

const RETURN_DATE = dateOf('2027-05-01', { effectiveDue: '2027-05-04', period: '2026' });

/** One of everything the page tells apart. */
export const RESULT: PersonObligations = {
  taxYear: 2026,
  packVersion: 'test',
  currency: 'EUR',
  asOf: '2027-01-10',
  annualReturn: {
    status: 'required',
    text: text('По отговорите трябва да подадеш декларация.', 'By your answers you must file.'),
  },
  obligations: [
    obligation('advance', {
      actions: ['pay'],
      recurrence: 'month',
      dates: [
        dateOf('2026-12-25', { passed: true, period: '2026-11' }),
        dateOf('2027-01-25', { period: '2026-12' }),
        dateOf('2027-02-25', { period: '2027-01' }),
      ],
      verify: true,
    }),
    obligation('annual_return', {
      actions: ['file', 'pay'],
      dates: [RETURN_DATE],
      documents: [
        { docType: 'statement', title: text('Служебна бележка', 'Certificate'), known: true },
      ],
      penalty: {
        key: 'late',
        legalRef: 'Закон чл. 2',
        min: '100.00',
        max: '500.00',
        repeatMin: null,
        repeatMax: '1000.00',
        interest: 'лихва',
        note: null,
        verify: false,
      },
      support: { level: 'partly', note: text('Без частта за заеми.', 'Not the part for loans.') },
    }),
    obligation('registration', {
      actions: ['register'],
      recurrence: 'once',
      dates: [dateOf('2027-01-20')],
    }),
    obligation('missed', { recurrence: 'once', dates: [dateOf('2026-06-01', { passed: true })] }),
    obligation('waiting', { recurrence: 'once', needsDate: 'activity_from' }),
    obligation('discount', { optional: true, dates: [dateOf('2027-03-31')] }),
  ],
  undecided: [
    {
      key: 'loans_part',
      title: text('Част за заеми', 'The part for loans'),
      missing: ['loans'],
    },
  ],
  hints: [{ key: 'tip', text: text('Полезно е да знаеш това.', 'This is good to know.') }],
};
