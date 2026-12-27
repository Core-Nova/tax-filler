import type { RecordUpstream } from '../clients/records.js';
import { deadlinesCall, yearOf } from './vatCalls.js';

/** The rule of the pack that says when a month's VAT return is due. */
const RETURN_RULE = 'vat_return_monthly';

/** The last day to file: moved to a working day when the pack has a calendar; `verify`: the rule is not confirmed yet. */
export interface VatDue {
  date: string;
  /** The day the law names, before it moves off a weekend or holiday. */
  statutory: string;
  verify: boolean;
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;

function dueOf(row: Row): VatDue | null {
  if (typeof row.due !== 'string') return null;
  return {
    date: typeof row.effectiveDue === 'string' ? row.effectiveDue : row.due,
    statutory: row.due,
    verify: row.verify !== false,
  };
}

/** The due date of each month of [periods]; a month whose rules did not answer or do not exist is absent, never guessed. */
export async function vatDueDates(
  upstream: RecordUpstream,
  token: string,
  periods: readonly string[],
): Promise<Map<string, VatDue>> {
  const wanted = new Set(periods);
  const found = new Map<string, VatDue>();
  const years = [...new Set(periods.map(yearOf))];
  await Promise.all(
    years.map(async (year) => {
      const res = await upstream
        .call('taxengine', token, deadlinesCall(year))
        .catch(() => undefined);
      const rows = isRow(res?.body) && Array.isArray(res.body.deadlines) ? res.body.deadlines : [];
      for (const row of rows) {
        if (!isRow(row) || row.ruleKey !== RETURN_RULE || !wanted.has(String(row.period))) continue;
        const due = dueOf(row);
        if (due) found.set(String(row.period), due);
      }
    }),
  );
  return found;
}
