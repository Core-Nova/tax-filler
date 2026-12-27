import { parseAmount } from '../../accounting/model/amounts';
import { monthLabel, parseMonth } from '../../accounting/model/months';
import type { PayrollRun, RunPatch, TaxPaid } from './types';

/** When the pay was paid and which tax was withheld in the month, as typed. */
export interface SettingsDraft {
  paidIn: string;
  notAccrued: boolean;
  taxPaid: { month: string; withheld: string; advance: string }[];
}

export type SettingsProblem = 'paidIn' | 'taxPaid';

const typedTax = ({ month, withheld, advance }: TaxPaid) => ({
  month: monthLabel(month),
  withheld,
  advance: advance ?? '',
});

export const settingsDraft = ({ data }: PayrollRun): SettingsDraft => ({
  paidIn: data.paidIn ? monthLabel(data.paidIn) : '',
  notAccrued: data.notAccrued,
  taxPaid: data.taxPaid.map(typedTax),
});

const isEmpty = (row: SettingsDraft['taxPaid'][number]) =>
  !row.month.trim() && !row.withheld.trim() && !row.advance.trim();

export function settingsProblem(draft: SettingsDraft, period: string): SettingsProblem | null {
  const paid = parseMonth(draft.paidIn);
  if (draft.paidIn.trim() && (paid === null || paid < period)) return 'paidIn';
  const wrong = draft.taxPaid
    .filter((row) => !isEmpty(row))
    .some(
      (row) =>
        parseMonth(row.month) === null ||
        !parseAmount(row.withheld) ||
        parseAmount(row.advance) === null,
    );
  return wrong ? 'taxPaid' : null;
}

export const settingsPatch = (draft: SettingsDraft): RunPatch => ({
  paidIn: parseMonth(draft.paidIn),
  notAccrued: draft.notAccrued,
  taxPaid: draft.taxPaid
    .filter((row) => !isEmpty(row))
    .map((row) => ({
      month: parseMonth(row.month) ?? '',
      withheld: parseAmount(row.withheld) ?? '',
      advance: parseAmount(row.advance) || null,
    })),
});
