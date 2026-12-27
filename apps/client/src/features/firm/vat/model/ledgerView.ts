import { isZero } from '../../accounting/model/amounts';
import type {
  Amounts,
  EntryFilter,
  Ledger,
  VatColumn,
  VatEntry,
  VatLayout,
  VatMonthView,
} from './types';
import { amountColumns } from './entryDraft';

export const NO_FILTER: EntryFilter = { status: '', source: '', q: '', duplicates: false };

export const isFiltered = (f: EntryFilter): boolean =>
  f.status !== '' || f.source !== '' || f.q.trim() !== '' || f.duplicates;

/** How many amount columns show even while the month is empty: the totals and the pair of the standard rate. */
const ALWAYS = 4;

/**
 * The amount columns of the table: those with an amount somewhere (in the sums of the month or in a row on screen) and
 * the first few of the ledger. A sales ledger has 17 of them; most months use five.
 */
export function shownColumns(
  layout: VatLayout,
  ledger: Ledger,
  totals: Amounts,
  entries: VatEntry[],
): VatColumn[] {
  const used = new Set(Object.keys(totals).filter((column) => !isZero(totals[column])));
  for (const entry of entries) {
    for (const [column, amount] of Object.entries(entry.data.amounts)) {
      if (!isZero(amount)) used.add(column);
    }
  }
  return amountColumns(layout, ledger).filter((c, i) => i < ALWAYS || used.has(c.column));
}

/** All entries of a ledger, whatever their state. */
export const entryCount = (view: VatMonthView, ledger: Ledger): number =>
  Object.values(view[ledger].counts).reduce((sum, n) => sum + n, 0);

/** Selecting or leaving out one row of a bulk action. */
export function toggled(ids: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** The most rows one bulk call takes. */
export const BULK_MAX = 500;
