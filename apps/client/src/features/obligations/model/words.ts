/** How the result is put into words: dates, amounts, fines and answers, in the person's language. Pure functions. */
import type {
  ObligationAmountHint,
  ObligationDate,
  ObligationQuestion,
  PersonObligation,
  PersonObligationPenalty,
} from '@taxfiller/api-types';
import { formatDate, weekdayName } from '../../../i18n/dates';
import type { Language } from '../../../i18n/messages';
import { currencyLabel, formatDecimal, localText } from '../../../interview/logic';
import type { ProfileAnswer } from './profile';
import { isMoved } from './result';

/** Text for a key with its `{name}` values (`useCopy`). */
type CopyOf = (key: string, values?: Record<string, string>) => string;

const locale = (lang: Language) => (lang === 'bg' ? 'bg-BG' : 'en-GB');

/** `YYYY-MM` as "май 2027 г." or "May 2027". */
export function monthName(month: string, lang: Language): string {
  const at = new Date(`${month}-01T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return month;
  return new Intl.DateTimeFormat(locale(lang), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(at);
}

const dayWords = (day: string, lang: Language) => ({
  date: formatDate(day, lang),
  weekday: weekdayName(day, lang),
});

/** "до 04.05.2027 (вторник)": the day that counts. */
export function dueWords(date: ObligationDate, lang: Language, copyOf: CopyOf): string {
  return copyOf('obligations.until', dayWords(date.effectiveDue, lang));
}

/** Says that the day in the law was not a working day; null when the date did not move. */
export function movedWords(date: ObligationDate, lang: Language, copyOf: CopyOf): string | null {
  return isMoved(date) ? copyOf('obligations.moved', dayWords(date.due, lang)) : null;
}

/** "януари 2026 г.", "първото тримесечие на 2026 г." or the year; undefined when the text is no period. */
function periodName(period: string, lang: Language, copyOf: CopyOf): string | undefined {
  const [, year = '', rest] = /^(\d{4})(?:-(Q[1-4]|\d{2}))?$/.exec(period) ?? [];
  if (!year) return undefined;
  if (!rest) return copyOf('obligations.period.year', { year });
  if (rest.startsWith('Q')) return copyOf(`obligations.period.${rest.toLowerCase()}`, { year });
  return monthName(period, lang);
}

/** "за януари 2026 г."; null for a term that starts from an event. */
export function periodWords(date: ObligationDate, lang: Language, copyOf: CopyOf): string | null {
  const period = date.period ? periodName(date.period, lang, copyOf) : undefined;
  return period ? copyOf('obligations.for', { period }) : null;
}

function moneyWords(amount: string, currency: string, lang: Language): string {
  return `${formatDecimal(amount, lang)}\u00a0${currencyLabel(currency)}`; // the amount and its sign stay on one line
}

/** An amount of the pack: a percentage, or money in the currency it names. */
export function amountWords(hint: ObligationAmountHint, lang: Language): string {
  if (hint.unit === 'percent') return `${formatDecimal(hint.value, lang)}%`;
  return moneyWords(hint.value, hint.unit, lang);
}

interface Words {
  lang: Language;
  copyOf: CopyOf;
}

interface MoneyWords extends Words {
  currency: string;
}

type Bound = string | null | undefined;

function rangeWords(min: Bound, max: Bound, context: MoneyWords): string | null {
  const { currency, lang, copyOf } = context;
  const low = min ? moneyWords(min, currency, lang) : '';
  const high = max ? moneyWords(max, currency, lang) : '';
  if (!low && !high) return null;
  if (low === high) return low;
  if (!high) return copyOf('obligations.range.from', { min: low });
  if (!low) return copyOf('obligations.range.to', { max: high });
  return copyOf('obligations.range.between', { min: low, max: high });
}

/** What missing the date costs, one sentence each; never silent when the engine names a fine without its amount. */
export function penaltyWords(penalty: PersonObligationPenalty, context: MoneyWords): string[] {
  const { copyOf, lang } = context;
  const fine = rangeWords(penalty.min, penalty.max, context);
  const repeat = rangeWords(penalty.repeatMin, penalty.repeatMax, context);
  const lines = [
    fine ? copyOf('obligations.penalty.fine', { amount: fine }) : '',
    repeat ? copyOf('obligations.penalty.repeat', { amount: repeat }) : '',
    penalty.interest ? copyOf('obligations.penalty.interest') : '',
    localText(penalty.note, lang),
  ].filter((line) => line !== '');
  return lines.length > 0 ? lines : [copyOf('obligations.penalty.unknown')];
}

/** "Подаване, плащане · НАП · всяка година". */
export function actionWords(obligation: PersonObligation, copyOf: CopyOf): string {
  const actions = obligation.actions
    .map((a) => copyOf(`obligations.action.${a}`))
    .map((a, i) => (i === 0 ? a : a.toLowerCase()))
    .join(', ');
  const parts = [actions, copyOf(`obligations.authority.${obligation.authority}`)];
  if (obligation.recurrence !== 'once') {
    parts.push(copyOf(`obligations.every.${obligation.recurrence}`));
  }
  return parts.filter((p) => p !== '').join(' · ');
}

/** What this app does for it today, in the pack's words when it has them. */
export function supportWords(obligation: PersonObligation, lang: Language, copyOf: CopyOf): string {
  const { level, note } = obligation.support;
  const words = localText(note, lang);
  if (level === 'no') return words || copyOf('obligations.support.no');
  return [copyOf(`obligations.support.${level}`), words].filter((w) => w !== '').join(' ');
}

function optionLabel(question: ObligationQuestion, value: string, words: Words): string {
  const option = question.options.find((o) => o.value === value);
  if (option) return localText(option.label, words.lang);
  return value === 'yes' || value === 'no' ? words.copyOf(`obligations.${value}`) : value;
}

/** An answer as the person would read it back. */
export function answerWords(
  question: ObligationQuestion,
  answer: ProfileAnswer | undefined,
  words: Words,
): string {
  if (answer === undefined) return words.copyOf('obligations.answers.missing');
  if (Array.isArray(answer)) {
    if (answer.length === 0) return words.copyOf('obligations.none');
    return answer.map((a) => optionLabel(question, a, words)).join(', ');
  }
  if (question.type === 'date') return formatDate(answer, words.lang);
  return optionLabel(question, answer, words);
}
