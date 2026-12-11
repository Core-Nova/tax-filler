import type { Language } from '../../../i18n/messages';
import { formatMoney } from '../../finish/model/money';
import { formatDate } from '../../firm/model/dates';
import type { RecordEnvelope } from './types';

/** Invoice statuses that leave something to pay (the BFF's own list, shown here only to offer the button). */
const PAYABLE = new Set(['issued', 'partial', 'overdue']);

export interface InvoiceRow {
  id: string;
  number: string;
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
  return {
    id: record.id,
    number,
    ...(total ? { total } : {}),
    ...(due ? { due } : {}),
    statusLabel: record.status.label ?? record.status.key,
    tone: record.status.tone,
    payable: PAYABLE.has(record.status.key),
    lines: linesOf(data),
  };
}
