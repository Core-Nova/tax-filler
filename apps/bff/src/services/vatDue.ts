import type { RecordUpstream } from '../clients/records.js';
import { deadlineDays } from './deadlineDays.js';

/** The rule of the pack that says when a month's VAT return is due. */
const RETURN_RULE = 'vat_return_monthly';

/** The last day to file: moved to a working day when the pack has a calendar; `verify`: the rule is not confirmed yet. */
export interface VatDue {
  date: string;
  /** The day the law names, before it moves off a weekend or holiday. */
  statutory: string;
  verify: boolean;
}

/** The due date of each month of [periods]; a month whose rules did not answer or do not exist is absent, never guessed. */
export async function vatDueDates(
  upstream: RecordUpstream,
  token: string,
  periods: readonly string[],
): Promise<Map<string, VatDue>> {
  const days = await deadlineDays(upstream, token, [RETURN_RULE], periods);
  return new Map(
    days.map(({ period, date, statutory, verify }) => [period, { date, statutory, verify }]),
  );
}
