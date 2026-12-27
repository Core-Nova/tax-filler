import type { RecordUpstream } from '../clients/records.js';
import { deadlinesCall, yearOf } from './vatCalls.js';

/** One last day of a month: moved to a working day when the pack has a calendar; `verify`: the rule is not confirmed yet. */
export interface DeadlineDay {
  rule: string;
  period: string;
  date: string;
  /** The day the law names, before it moves off a weekend or holiday. */
  statutory: string;
  verify: boolean;
  title: { bg: string; en: string };
  legalRef: string | null;
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const textOf = (value: unknown) => (typeof value === 'string' ? value : '');

const rowsOf = (body: unknown): Row[] =>
  isRow(body) && Array.isArray(body.deadlines) ? (body.deadlines as unknown[]).filter(isRow) : [];

function dayOf(row: Row): DeadlineDay | null {
  if (typeof row.due !== 'string') return null;
  const title = isRow(row.title) ? row.title : {};
  return {
    rule: textOf(row.ruleKey),
    period: textOf(row.period),
    date: typeof row.effectiveDue === 'string' ? row.effectiveDue : row.due,
    statutory: row.due,
    verify: row.verify !== false,
    title: { bg: textOf(title.bg), en: textOf(title.en) },
    legalRef: typeof row.legalRef === 'string' ? row.legalRef : null,
  };
}

/**
 * The days [rules] of the pack give for [periods], soonest first; a month whose rules did not answer or do not exist is
 * absent, never guessed.
 */
export async function deadlineDays(
  upstream: RecordUpstream,
  token: string,
  rules: readonly string[],
  periods: readonly string[],
): Promise<DeadlineDay[]> {
  const years = [...new Set(periods.map(yearOf))];
  const answers = await Promise.all(
    years.map((year) =>
      upstream.call('taxengine', token, deadlinesCall(year)).catch(() => undefined),
    ),
  );
  return answers
    .flatMap((res) => rowsOf(res?.body))
    .map(dayOf)
    .filter((day): day is DeadlineDay => day !== null)
    .filter((day) => rules.includes(day.rule) && periods.includes(day.period))
    .sort((a, b) => a.date.localeCompare(b.date));
}
