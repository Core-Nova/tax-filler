import { describe, expect, it } from 'vitest';
import type { ObligationQuestion } from '@taxfiller/api-types';
import {
  answersToSend,
  askedQuestions,
  dateAnswer,
  datePartsOf,
  neighbour,
  openFollowUp,
  openQuestions,
  profileProgress,
  questionGroups,
  withAnswer,
} from '../src/features/obligations/model/profile';
import {
  arrangeResult,
  canStartReturn,
  isMoved,
  requiredReturn,
} from '../src/features/obligations/model/result';
import {
  actionWords,
  amountWords,
  answerWords,
  dueWords,
  monthName,
  movedWords,
  penaltyWords,
  periodWords,
  supportWords,
} from '../src/features/obligations/model/words';
import { copy } from '../src/i18n/copy';
import { obligationMessages } from '../src/i18n/obligationMessages';
import { QUESTIONS, RESULT, dateOf, obligation, question } from './obligationFixtures';

const keys = (list: ObligationQuestion[]) => list.map((q) => q.key);
const bg = (key: string, values?: Record<string, string>) => copy('bg', key, values);
const en = (key: string, values?: Record<string, string>) => copy('en', key, values);

describe('which questions are asked', () => {
  it('asks those without a condition first and the others only when their condition holds', () => {
    expect(keys(askedQuestions(QUESTIONS, {}))).toEqual(['resident', 'work', 'loans']);
    expect(keys(askedQuestions(QUESTIONS, { work: ['employed'] }))).not.toContain('activity_from');
    expect(keys(askedQuestions(QUESTIONS, { work: ['employed', 'freelance'] }))).toEqual([
      'resident',
      'work',
      'activity_from',
      'activity_until',
      'loans',
    ]);
  });

  it('asks when one of several conditions holds, and never because of a hidden question', () => {
    const chain = [
      question('a'),
      question('b', { askWhen: [{ question: 'a', any: ['yes'] }] }),
      question('c', {
        askWhen: [
          { question: 'b', any: ['yes'] },
          { question: 'a', any: ['maybe'] },
        ],
      }),
    ];
    expect(keys(askedQuestions(chain, { a: 'yes', b: 'yes' }))).toEqual(['a', 'b', 'c']);
    // b was answered while it was asked; a says no now, so b and all that follows are gone
    expect(keys(askedQuestions(chain, { a: 'no', b: 'yes' }))).toEqual(['a']);
  });

  it('sends only the answers of the questions asked, and "none of these" as an answer', () => {
    const answers = { resident: 'yes', work: [], activity_from: '2026-03-01' };
    expect(answersToSend(QUESTIONS, answers)).toEqual({ resident: 'yes', work: [] });
  });

  it('takes an answer back without touching the others', () => {
    expect(withAnswer({ a: 'yes', b: 'no' }, 'a', undefined)).toEqual({ b: 'no' });
    expect(withAnswer({ a: 'yes' }, 'a', 'no')).toEqual({ a: 'no' });
  });

  it('counts optional questions only once they are answered', () => {
    const answers = { work: ['freelance'] };
    expect(keys(openQuestions(QUESTIONS, answers))).toEqual(['resident', 'activity_from', 'loans']);
    expect(profileProgress(QUESTIONS, answers)).toEqual({ answered: 1, total: 4 });
    expect(profileProgress(QUESTIONS, { ...answers, activity_until: '2026-09-01' })).toEqual({
      answered: 2,
      total: 5,
    });
  });
});

describe('the way through the profile', () => {
  it('goes to the question before and after, and ends', () => {
    const asked = askedQuestions(QUESTIONS, {});
    expect(neighbour(asked, 'resident', 1)).toBe('work');
    expect(neighbour(asked, 'work', -1)).toBe('resident');
    expect(neighbour(asked, 'resident', -1)).toBeNull();
    expect(neighbour(asked, 'loans', 1)).toBeNull();
    expect(neighbour(asked, 'gone', 1)).toBeNull();
  });

  it('after a changed answer asks what follows from it, and nothing that was open before', () => {
    expect(openFollowUp(QUESTIONS, { work: ['freelance'] }, 'work')).toBe('activity_from');
    expect(openFollowUp(QUESTIONS, { work: ['employed'] }, 'work')).toBeNull();
    expect(openFollowUp(QUESTIONS, { resident: 'yes' }, 'resident')).toBeNull();
  });

  it('puts a question and its follow-ups in one group', () => {
    const groups = questionGroups(askedQuestions(QUESTIONS, { work: ['freelance'] }));
    expect(groups.map(keys)).toEqual([
      ['resident'],
      ['work', 'activity_from', 'activity_until'],
      ['loans'],
    ]);
  });

  it.each([
    [{ day: '1', month: '3', year: '2026' }, { ok: '2026-03-01' }],
    [{ day: '31', month: '2', year: '2026' }, { error: 'not_a_date' }],
    [{ day: '1', month: '1', year: '1899' }, { error: 'not_a_date' }],
    [{ day: '1', month: '', year: '' }, { error: 'not_a_date' }],
    [{ day: '', month: '', year: '' }, { error: 'required' }],
  ])('reads the date %j', (parts, expected) => {
    expect(dateAnswer(parts)).toEqual(expected);
  });

  it('shows a stored date in its three fields', () => {
    expect(datePartsOf('2026-03-01')).toEqual({ day: '01', month: '03', year: '2026' });
    expect(datePartsOf(undefined)).toEqual({ day: '', month: '', year: '' });
  });
});

describe('the result arranged for the page', () => {
  const parts = arrangeResult(RESULT);

  it('puts every obligation in exactly one part', () => {
    const inMonths = new Set(parts.months.flatMap((m) => m.entries.map((e) => e.obligation.key)));
    const all = [
      ...inMonths,
      ...[parts.once, parts.passed, parts.undated, parts.optional].flat().map((o) => o.key),
    ];
    expect(all).toHaveLength(RESULT.obligations.length);
    expect(new Set(all)).toEqual(new Set(RESULT.obligations.map((o) => o.key)));
  });

  it('says what comes next: the nearest duty, never a choice or a passed date', () => {
    expect(parts.next?.obligation.key).toBe('registration');
    const only = { ...RESULT, obligations: RESULT.obligations.filter((o) => o.optional) };
    expect(arrangeResult(only).next).toBeNull();
  });

  it('groups by the month of the effective day and tells an obligation in full once', () => {
    expect(parts.months.map((m) => m.month)).toEqual(['2027-01', '2027-02', '2027-05']);
    const first = parts.months.flatMap((m) =>
      m.entries.map((e) => [e.obligation.key, e.date.effectiveDue, e.first]),
    );
    expect(first).toEqual([
      ['advance', '2027-01-25', true],
      ['advance', '2027-02-25', false],
      ['annual_return', '2027-05-04', true],
    ]);
  });

  it('keeps passed, undated, one-off and chosen things apart', () => {
    expect(parts.once.map((o) => o.key)).toEqual(['registration']);
    expect(parts.passed.map((o) => o.key)).toEqual(['missed']);
    expect(parts.undated.map((o) => o.key)).toEqual(['waiting']);
    expect(parts.optional.map((o) => o.key)).toEqual(['discount']);
  });

  it('starts the yearly return only when it is required and supported', () => {
    expect(canStartReturn(requiredReturn(RESULT))).toBe(true);
    const trader = obligation('annual_return_trader', { dates: [dateOf('2027-06-30')] });
    const required = { ...RESULT, obligations: [trader] };
    expect(requiredReturn(required)?.key).toBe('annual_return_trader');
    expect(canStartReturn(requiredReturn(required))).toBe(false);
    for (const status of ['undecided', 'not_found'] as const) {
      const other = { ...RESULT, annualReturn: { ...RESULT.annualReturn, status } };
      expect(canStartReturn(requiredReturn(other))).toBe(false);
    }
  });
});

describe('the words of the result', () => {
  const moved = dateOf('2027-05-01', { effectiveDue: '2027-05-04' });

  it('names the effective day with its weekday, and the day in the law when it moved', () => {
    expect(dueWords(moved, 'bg', bg)).toBe('до 04.05.2027 (вторник)');
    expect(isMoved(moved)).toBe(true);
    expect(movedWords(moved, 'bg', bg)).toContain('01.05.2027 (събота)');
    expect(movedWords(dateOf('2027-05-04'), 'bg', bg)).toBeNull();
  });

  it.each([
    ['2026', 'за 2026\u00a0г.', 'for 2026'],
    ['2026-Q2', 'за второто тримесечие на 2026\u00a0г.', 'for the second quarter of 2026'],
  ])('names the period %s', (period, inBg, inEn) => {
    expect(periodWords(dateOf('2027-01-01', { period }), 'bg', bg)).toBe(inBg);
    expect(periodWords(dateOf('2027-01-01', { period }), 'en', en)).toBe(inEn);
  });

  it('names a month, and nothing for a term from an event', () => {
    expect(periodWords(dateOf('2027-01-01', { period: '2026-11' }), 'en', en)).toBe(
      'for November 2026',
    );
    expect(monthName('2026-11', 'bg')).toContain('ноември 2026');
    expect(periodWords(dateOf('2027-01-01'), 'bg', bg)).toBeNull();
  });

  it('writes money and percentages in the language', () => {
    const hint = { key: 'k', title: { bg: 'х' }, legalRef: null, verify: false };
    expect(amountWords({ ...hint, value: '1234.50', unit: 'EUR' }, 'en')).toBe('1,234.50\u00a0€');
    expect(amountWords({ ...hint, value: '19.8', unit: 'percent' }, 'bg')).toBe('19,8%');
  });

  it('says every known part of a fine, and that the amount is unknown when it is', () => {
    const late = RESULT.obligations.find((o) => o.key === 'annual_return')?.penalty;
    if (!late) throw new Error('fixture');
    const context = { currency: 'EUR', lang: 'en' as const, copyOf: en };
    expect(penaltyWords(late, context)).toEqual([
      'A fine of 100.00\u00a0€ to 500.00\u00a0€.',
      'For a repeated breach: up to 1,000.00\u00a0€.',
      'Interest for the delay is due too.',
    ]);
    const unknown = { key: 'p', legalRef: 'x', verify: true };
    expect(penaltyWords(unknown, context)).toEqual([en('obligations.penalty.unknown')]);
  });

  it('says what to do, where, how often, and what the app does for it', () => {
    const o = RESULT.obligations.find((x) => x.key === 'annual_return');
    if (!o) throw new Error('fixture');
    expect(actionWords(o, bg)).toBe('Подаване, плащане · НАП · всяка година');
    expect(supportWords(o, 'en', en)).toBe('We prepare a part of it here. Not the part for loans.');
    expect(supportWords(obligation('x'), 'en', en)).toBe('We do not prepare it here yet.');
  });

  it('reads an answer back in words', () => {
    const [resident, work, from] = QUESTIONS as [
      ObligationQuestion,
      ObligationQuestion,
      ObligationQuestion,
    ];
    const words = { lang: 'bg' as const, copyOf: bg };
    expect(answerWords(resident, 'yes', words)).toBe('Да');
    expect(answerWords(work, ['employed', 'freelance'], words)).toBe(
      'На трудов договор, На свободна професия',
    );
    expect(answerWords(work, [], words)).toBe('Нито едно от тези');
    expect(answerWords(work, undefined, words)).toBe('Без отговор');
    expect(answerWords(from, '2026-03-01', words)).toBe('01.03.2026');
    expect(answerWords(question('q'), 'no', words)).toBe('Не');
  });
});

/** The `{name}` values of a text, whatever their order. */
const slots = (s: string) => new Set([...s.matchAll(/\{\w+\}/g)].map((m) => m[0]));

describe('the texts', () => {
  it('has the same keys and the same values to fill in both languages', () => {
    expect(Object.keys(obligationMessages.en)).toEqual(Object.keys(obligationMessages.bg));
    for (const [key, value] of Object.entries(obligationMessages.bg)) {
      expect(slots((obligationMessages.en as Record<string, string>)[key] ?? ''), key).toEqual(
        slots(value),
      );
    }
  });

  it('never says that no return is needed', () => {
    const all = [...Object.values(obligationMessages.bg), ...Object.values(obligationMessages.en)];
    for (const line of all) {
      expect(line).not.toMatch(/не (трябва|е нужно|е нужна) (да подава|декларация)/i);
      expect(line).not.toMatch(/no (tax )?return (is )?(needed|required)|need not file/i);
    }
  });
});
