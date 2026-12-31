import type { RecordEnvelope } from '@taxfiller/api-types';
import { invoiceRow } from './billing';
import { fromCents, toCents } from '../../../i18n/cents';

/** The two areas of the firm workspace whose pages are tabs with an address of their own (AF49). */
export type Area = 'settings' | 'billing';

export const AREA_TABS = {
  settings: [
    'profile',
    'team',
    'roles',
    'timesheets',
    'inboxes',
    'notifications',
    'automations',
    'portal',
  ],
  billing: ['invoices', 'unbilled', 'matches', 'rules'],
} as const satisfies Record<Area, readonly string[]>;

/** Tabs that exist only while a flag is on (AF41d): the tab, its link and its list row are left out otherwise. */
export const TAB_FLAGS: Readonly<Record<string, string>> = {
  matches: 'billing.statement_matching',
};

export type SettingsTab = (typeof AREA_TABS.settings)[number];
export type BillingTab = (typeof AREA_TABS.billing)[number];

/** The address of an area's own page (the list on a phone, the first tab on a wide screen). */
export const areaHref = (area: Area) => `/firm/${area}`;

/** The address of one tab: it can be linked and reloaded. */
export const tabHref = (area: Area, tab: string) => `/firm/${area}/${tab}`;

/** The tab an address names, or null when it is none of the area's tabs. */
export function parseTab<A extends Area>(
  area: A,
  value: unknown,
): (typeof AREA_TABS)[A][number] | null {
  const list: readonly string[] = AREA_TABS[area];
  return typeof value === 'string' && list.includes(value)
    ? (value as (typeof AREA_TABS)[A][number])
    : null;
}

export const firstTab = (area: Area): string => AREA_TABS[area][0];

/** The invoice filters of the Invoices tab; each shows its count and total. */
export const INVOICE_FILTERS = ['all', 'draft', 'sent', 'overdue', 'paid'] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];

/**
 * Which filter an invoice belongs to. Sent is issued or partly paid and not yet due; overdue is marked overdue or past
 * its due date while open. Credit notes and credited invoices are in All only.
 */
export function filterOf(
  record: RecordEnvelope,
  today: string,
): Exclude<InvoiceFilter, 'all'> | null {
  const row = invoiceRow(record, today);
  if (row.kind === 'credit_note') return null;
  if (row.statusKey === 'draft') return 'draft';
  if (row.statusKey === 'paid') return 'paid';
  if (row.statusKey === 'overdue' || row.overdueDays !== undefined) return 'overdue';
  return row.statusKey === 'issued' || row.statusKey === 'partial' ? 'sent' : null;
}

export interface FilterTotal {
  count: number;
  /** Totals per currency, in cents, so mixed currencies are never added together. */
  cents: Record<string, bigint>;
}

/** The count and the total (VAT included, less what was credited) of each filter over the documents read. */
export function invoiceTotals(
  records: RecordEnvelope[],
  today: string,
): Record<InvoiceFilter, FilterTotal> {
  const out = Object.fromEntries(
    INVOICE_FILTERS.map((f) => [f, { count: 0, cents: {} } as FilterTotal]),
  ) as Record<InvoiceFilter, FilterTotal>;
  for (const record of records) {
    const filter = filterOf(record, today);
    const data = record.data as {
      total?: { amount?: string; currency?: string };
      credited?: { amount?: string };
    };
    const total = data.total;
    const cents = toCents(total?.amount) - toCents(data.credited?.amount);
    const currency = total?.currency ?? '';
    for (const key of filter ? (['all', filter] as const) : (['all'] as const)) {
      const slot = out[key];
      slot.count += 1;
      if (filter) slot.cents[currency] = (slot.cents[currency] ?? 0n) + cents;
    }
  }
  return out;
}

/** "120.00 EUR" or "120.00 EUR + 40.00 BGN"; empty for a filter with no amounts. */
export function totalText(total: FilterTotal): string {
  return Object.entries(total.cents)
    .filter(([, cents]) => cents !== 0n)
    .map(([currency, cents]) => `${fromCents(cents)} ${currency}`.trim())
    .join(' + ');
}

/** The records of a filter (All: every one). */
export function inFilter(records: RecordEnvelope[], filter: InvoiceFilter, today: string) {
  return filter === 'all' ? records : records.filter((r) => filterOf(r, today) === filter);
}
