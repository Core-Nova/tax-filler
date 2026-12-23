import type { FirmScreen, Money } from '@taxfiller/api-types';
import { type Row, isPartial, itemsOf, str } from './screens';

/** The reports of insights-service the phone offers, in the order of the picker. */
export const REPORTS = [
  'deadlines-at-risk',
  'overdue-work',
  'workload',
  'deadlines-upcoming',
  'documents-waiting',
  'response-times',
  'reply-times',
  'satisfaction-by-member',
  'satisfaction-by-client',
  'deadlines',
  'wip',
  'utilisation',
  'aging',
  'revenue',
  'aml',
  'hours-billed',
  'revenue-by-client',
  'profitability',
] as const;

export type ReportName = (typeof REPORTS)[number];

/** Reports that have no period (the service ignores `from` and `to`). */
const NO_PERIOD: ReportName[] = [
  'deadlines-at-risk',
  'aml',
  'overdue-work',
  'deadlines-upcoming',
  'documents-waiting',
];

export const usesPeriod = (name: ReportName): boolean => !NO_PERIOD.includes(name);

/** Reports that can be filtered to one client or one member. */
const BY_CLIENT: ReportName[] = [
  'wip',
  'hours-billed',
  'revenue-by-client',
  'profitability',
  'aging',
  'revenue',
  'deadlines-at-risk',
  'overdue-work',
  'deadlines-upcoming',
  'documents-waiting',
  'satisfaction-by-member',
  'satisfaction-by-client',
];
const BY_MEMBER: ReportName[] = [
  'workload',
  'hours-billed',
  'utilisation',
  'deadlines',
  'overdue-work',
  'deadlines-upcoming',
  'response-times',
  'reply-times',
  'satisfaction-by-member',
  'satisfaction-by-client',
];

/**
 * Reports whose rows name members. A role without `firm.manage` gets only its own rows from the service (asking for
 * a colleague is 403), so the screen does not offer the colleague filter to it.
 */
const MEMBER_ROWS: ReportName[] = [
  'workload',
  'hours-billed',
  'utilisation',
  'deadlines',
  'overdue-work',
  'response-times',
  'reply-times',
  'satisfaction-by-member',
  'satisfaction-by-client',
];

export const rowsOfOthersHidden = (name: ReportName, canManage: boolean): boolean =>
  !canManage && MEMBER_ROWS.includes(name);

export const usesClient = (name: ReportName): boolean => BY_CLIENT.includes(name);
export const usesMember = (name: ReportName): boolean => BY_MEMBER.includes(name);

export type ColumnKind =
  'text' | 'number' | 'hours' | 'money' | 'client' | 'member' | 'date' | 'enum';

export interface Column {
  key: string;
  kind: ColumnKind;
  /** Left out of the row when the service does not send it (the fee values come with `firm.time_tracking`). */
  optional?: boolean;
}

const JOB_COLUMNS: Column[] = [
  { key: 'due', kind: 'date' },
  { key: 'daysLeft', kind: 'number' },
  { key: 'status', kind: 'enum' },
  { key: 'clientId', kind: 'client' },
  { key: 'assigneeId', kind: 'member' },
];

/** The columns of each report row, by the keys insights-service sends. */
export const COLUMNS: Record<ReportName, Column[]> = {
  'deadlines-at-risk': [
    { key: 'due', kind: 'date' },
    { key: 'state', kind: 'enum' },
    { key: 'daysLeft', kind: 'number' },
    { key: 'clientId', kind: 'client' },
    { key: 'assigneeId', kind: 'member' },
  ],
  'overdue-work': JOB_COLUMNS,
  'deadlines-upcoming': JOB_COLUMNS,
  'documents-waiting': [
    { key: 'clientId', kind: 'client' },
    { key: 'openRequests', kind: 'number' },
    { key: 'waitingSince', kind: 'date' },
    { key: 'waitingDays', kind: 'number' },
  ],
  'response-times': [
    { key: 'memberId', kind: 'member' },
    { key: 'handled', kind: 'number' },
    { key: 'averageHours', kind: 'hours' },
    { key: 'medianHours', kind: 'hours' },
    { key: 'waiting', kind: 'number' },
  ],
  /** AF26: per member and week, first replies after a client's message (behind `firm.reports`). */
  'reply-times': [
    { key: 'memberId', kind: 'member' },
    { key: 'weekStart', kind: 'date' },
    { key: 'replies', kind: 'number' },
    { key: 'medianHours', kind: 'hours' },
    { key: 'p90Hours', kind: 'hours' },
  ],
  'satisfaction-by-member': [
    { key: 'memberId', kind: 'member' },
    { key: 'ratings', kind: 'number' },
    { key: 'average', kind: 'number' },
    { key: 'positive', kind: 'number' },
    { key: 'negative', kind: 'number' },
  ],
  'satisfaction-by-client': [
    { key: 'clientId', kind: 'client' },
    { key: 'ratings', kind: 'number' },
    { key: 'average', kind: 'number' },
    { key: 'positive', kind: 'number' },
    { key: 'negative', kind: 'number' },
  ],
  workload: [
    { key: 'memberId', kind: 'member' },
    { key: 'openJobs', kind: 'number' },
    { key: 'plannedHours', kind: 'hours' },
    { key: 'capacityHours', kind: 'hours' },
    { key: 'absenceHours', kind: 'hours' },
  ],
  deadlines: [
    { key: 'memberId', kind: 'member' },
    { key: 'met', kind: 'number' },
    { key: 'late', kind: 'number' },
    { key: 'missed', kind: 'number' },
    { key: 'open', kind: 'number' },
  ],
  wip: [
    { key: 'clientId', kind: 'client' },
    { key: 'openJobs', kind: 'number' },
    { key: 'unbilledHours', kind: 'hours' },
    { key: 'unbilledAmount', kind: 'money' },
  ],
  utilisation: [
    { key: 'memberId', kind: 'member' },
    { key: 'billableHours', kind: 'hours' },
    { key: 'availableHours', kind: 'hours' },
  ],
  aging: [
    { key: 'clientId', kind: 'client' },
    { key: 'bucket', kind: 'enum' },
    { key: 'invoices', kind: 'number' },
    { key: 'amount', kind: 'money' },
  ],
  revenue: [
    { key: 'currency', kind: 'text' },
    { key: 'invoicesIssued', kind: 'number' },
    { key: 'issued', kind: 'money' },
    { key: 'invoicesPaid', kind: 'number' },
    { key: 'paid', kind: 'money' },
    { key: 'unpaid', kind: 'money' },
  ],
  aml: [
    { key: 'state', kind: 'enum' },
    { key: 'files', kind: 'number' },
  ],
  'hours-billed': [
    { key: 'clientId', kind: 'client' },
    { key: 'loggedHours', kind: 'hours' },
    { key: 'billableHours', kind: 'hours' },
    { key: 'billedHours', kind: 'hours' },
  ],
  'revenue-by-client': [
    { key: 'clientId', kind: 'client' },
    { key: 'currency', kind: 'text' },
    { key: 'invoicesIssued', kind: 'number' },
    { key: 'issued', kind: 'money' },
    { key: 'invoicesPaid', kind: 'number' },
    { key: 'paid', kind: 'money' },
  ],
  profitability: [
    { key: 'clientId', kind: 'client' },
    { key: 'billableHours', kind: 'hours' },
    { key: 'billedHours', kind: 'hours' },
    { key: 'unbilledHours', kind: 'hours' },
    { key: 'issued', kind: 'money' },
    { key: 'ratePerHour', kind: 'money' },
    { key: 'unratedHours', kind: 'hours', optional: true },
    { key: 'billableValue', kind: 'money', optional: true },
    { key: 'billedValue', kind: 'money', optional: true },
    { key: 'wipFees', kind: 'money', optional: true },
    { key: 'cost', kind: 'money', optional: true },
    { key: 'margin', kind: 'money', optional: true },
  ],
};

/** Reports that can be exported as CSV (every report of insights-service can; the file is built there). */
export const exportFileName = (name: ReportName, from: string, to: string): string =>
  `report-${name}-${from || 'all'}_${to || 'all'}.csv`;

/** Names for the ids a report row holds (clients, members); the screen resolves them from the lists it has. */
export interface Names {
  client: (id: string) => string;
  member: (id: string) => string;
}

export interface Cell {
  key: string;
  kind: ColumnKind;
  /** The text to show; undefined for an amount that is not available right now. */
  text: string | undefined;
  /** The raw value, for an enum cell the copy key is built from it. */
  raw: string;
}

/** A money value as `120.00 EUR`; each currency stands alone, never added to another. */
export function moneyText(value: unknown): string | undefined {
  const money = value as Partial<Money> | undefined;
  if (!money || typeof money.amount !== 'string' || typeof money.currency !== 'string') {
    return undefined;
  }
  return `${money.amount} ${money.currency}`;
}

function textOf(column: Column, value: unknown, names: Names): string | undefined {
  if (column.kind === 'money') return moneyText(value);
  if (value === undefined || value === null) return '';
  const text = String(value);
  if (column.kind === 'client') return names.client(text);
  if (column.kind === 'member') return names.member(text);
  return text;
}

/** The cells of one row. A money cell the row lacks is `undefined`: "not available right now". */
export function cellsOf(name: ReportName, row: Row, names: Names): Cell[] {
  return COLUMNS[name]
    .filter(
      (column) => (column.kind === 'money' && !column.optional) || row[column.key] !== undefined,
    )
    .map((column) => ({
      key: column.key,
      kind: column.kind,
      text: textOf(column, row[column.key], names),
      raw: String(row[column.key] ?? ''),
    }));
}

export function reportRows(screen: FirmScreen): Row[] {
  return itemsOf(screen, 'rows');
}

/** True when the amounts could not be read (billing did not answer): the report shows what it has. */
export function amountsMissing(screen: FirmScreen): boolean {
  return (
    isPartial(screen, 'amounts') ||
    itemsOf(screen, 'partial').some((r) => str(r, 'name') === 'amounts')
  );
}

export interface TotalLine {
  key: string;
  currency: string | undefined;
  value: string;
}

/** The totals of the report: `hours` and the like as they come, `amount.EUR` as an amount of that currency. */
export function totalLines(screen: FirmScreen): TotalLine[] {
  const totals = itemsOf(screen, 'totals')[0] ?? {};
  return Object.entries(totals)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .map(([key, value]) => {
      const [base = key, currency] = key.split('.');
      return { key: base, currency, value };
    });
}

/** `YYYY-MM-DD` or empty: the report period fields. */
export function validDay(text: string): boolean {
  return (
    text === '' ||
    (/^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`)))
  );
}

/** The weekly hours a person types: 0 to 80 with at most two decimals, point or comma; null when it is not that. */
export function parseWeeklyHours(text: string): number | null {
  const normal = text.trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(normal)) return null;
  const hours = Number(normal);
  return hours >= 0 && hours <= 80 ? hours : null;
}
