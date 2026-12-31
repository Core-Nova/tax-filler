import type { Language } from '../../../i18n/messages';
import { formatMoney } from '../../finish';
import { formatDate } from '../../../i18n/dates';
import { fromCents, toCents } from '../../../i18n/cents';
import type { RecordEnvelope } from './types';

/** Invoice statuses that leave something to pay (the BFF's own list, shown here only to offer the button). */
const PAYABLE = new Set(['issued', 'partial', 'overdue']);

export interface InvoiceRow {
  id: string;
  number: string;
  kind: 'invoice' | 'credit_note' | 'debit_note';
  /** What credit notes took off the document. */
  credited?: string;
  /** What is left to pay on a credited document that still takes payments. */
  open?: string;
  /** The invoice a note changes. */
  reference?: { number: string; date: string };
  /** The total before it was converted to the currency of the issue date. */
  formerTotal?: string;
  total?: string;
  due?: string;
  statusLabel: string;
  tone: RecordEnvelope['status']['tone'];
  payable: boolean;
  lines: { text: string }[];
}

function moneyOf(value: unknown, lang: Language): string | undefined {
  const money = value as { amount?: unknown; currency?: unknown } | undefined;
  if (typeof money?.amount !== 'string' || typeof money.currency !== 'string') return undefined;
  return formatMoney(money.amount, money.currency, lang);
}

/** The credited amount; nothing while there is none (billing-service sends zero then). */
function creditedOf(value: unknown, lang: Language): string | undefined {
  const amount = (value as { amount?: unknown } | undefined)?.amount;
  return typeof amount === 'string' && /[1-9]/.test(amount) ? moneyOf(value, lang) : undefined;
}

function openOf(data: Record<string, unknown>, lang: Language): string | undefined {
  const [total, credited, paid] = [data.total, data.credited, data.paid].map(
    (value) => value as { amount?: string; currency?: string } | undefined,
  );
  const left = toCents(total?.amount) - toCents(credited?.amount) - toCents(paid?.amount);
  return moneyOf({ amount: fromCents(left), currency: total?.currency }, lang);
}

function referenceOf(value: unknown, lang: Language) {
  const ref = value as { number?: unknown; issueDate?: unknown } | undefined;
  if (typeof ref?.number !== 'string') return undefined;
  const date = typeof ref.issueDate === 'string' ? formatDate(ref.issueDate, lang) : '';
  return { number: ref.number, date };
}

function linesOf(data: Record<string, unknown>): { text: string }[] {
  const lines = Array.isArray(data.lines) ? (data.lines as Record<string, unknown>[]) : [];
  return lines
    .map((line) => ({ text: String(line.description ?? line.title ?? '') }))
    .filter((line) => line.text !== '');
}

/** An invoice as one card row; the amount is regrouped text, never a number. */
export function invoiceRow(record: RecordEnvelope, lang: Language): InvoiceRow {
  const data = record.data;
  const number =
    typeof data.number === 'string' && data.number ? data.number : record.id.slice(0, 8);
  const due = typeof data.dueDate === 'string' ? formatDate(data.dueDate, lang) : undefined;
  const total = moneyOf(data.total, lang);
  const kind = data.kind === 'credit_note' || data.kind === 'debit_note' ? data.kind : 'invoice';
  const credited = creditedOf(data.credited, lang);
  const reference = referenceOf(data.invoiceRef, lang);
  const former = data.original as { total?: unknown; currency?: unknown } | undefined;
  const formerTotal = moneyOf({ amount: former?.total, currency: former?.currency }, lang);
  const payable = kind !== 'credit_note' && PAYABLE.has(record.status.key);
  const open = credited && payable ? openOf(data, lang) : undefined;
  return {
    id: record.id,
    number,
    kind,
    ...(credited ? { credited } : {}),
    ...(open ? { open } : {}),
    ...(reference ? { reference } : {}),
    ...(formerTotal ? { formerTotal } : {}),
    ...(total ? { total } : {}),
    ...(due ? { due } : {}),
    statusLabel: record.status.label ?? record.status.key,
    tone: record.status.tone,
    payable,
    lines: linesOf(data),
  };
}
