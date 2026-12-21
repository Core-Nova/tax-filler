import type { InvoiceData, RecordEnvelope } from '@taxfiller/api-types';
import { ApiError } from '../../../api/client';
import { daysUntil } from './registers';

export const PAYMENT_METHODS = ['bank_transfer', 'cash', 'card', 'other'] as const;
export const VAT_RATES = ['20', '9', '0'];

const money = (m: { amount?: string; currency?: string } | undefined) =>
  m?.amount ? `${m.amount} ${m.currency ?? ''}`.trim() : '';

/** Why billing-service refused a reminder (429 `reminder_rate_limited`): the copy key and the moment it may go out again. */
export interface ReminderRefusal {
  key: 'firm.bill.remindInterval' | 'firm.bill.remindCap' | 'firm.bill.remindLater';
  /** ISO instant; undefined when the answer has none or it is unreadable (the generic sentence is shown then). */
  at: string | undefined;
}

/** The refusal an error carries, or null when it is any other error (those keep the screen's generic notice). */
export function reminderRefusal(error: unknown): ReminderRefusal | null {
  if (!(error instanceof ApiError) || error.status !== 429) return null;
  if (error.code !== 'reminder_rate_limited') return null;
  const { nextAllowedAt, reason } = error.details;
  const at =
    typeof nextAllowedAt === 'string' && !Number.isNaN(Date.parse(nextAllowedAt))
      ? nextAllowedAt
      : undefined;
  if (!at) return { key: 'firm.bill.remindLater', at };
  if (reason === 'interval') return { key: 'firm.bill.remindInterval', at };
  if (reason === 'cap') return { key: 'firm.bill.remindCap', at };
  return { key: 'firm.bill.remindLater', at };
}

/** A money amount with its currency, or empty. */
export const moneyText = money;

export interface InvoiceRow {
  id: string;
  version: number;
  number: string;
  kind: 'invoice' | 'credit_note';
  clientId: string | undefined;
  period: string | undefined;
  total: string;
  paid: string;
  open: string | undefined;
  dueDate: string | undefined;
  overdueDays: number | undefined;
  lines: number;
  statusKey: string;
  statusLabel: string;
  /** Payments and reminders only make sense once the invoice is issued and not yet paid. */
  payable: boolean;
  record: RecordEnvelope;
}

/** What is still open on an invoice (total minus paid), as a decimal string; undefined without a total. */
export function openAmount(
  total: string | undefined,
  paid: string | undefined,
): string | undefined {
  if (!total) return undefined;
  const cents = Math.round(Number(total) * 100) - Math.round(Number(paid ?? '0') * 100);
  return (cents / 100).toFixed(2);
}

export function invoiceRow(record: RecordEnvelope, today: string): InvoiceRow {
  const d = record.data as Partial<InvoiceData>;
  const days = daysUntil(d.dueDate, today);
  const key = record.status.key;
  return {
    id: record.id,
    version: record.version,
    number: d.number ?? '',
    kind: d.kind ?? 'invoice',
    clientId: d.clientId,
    period: d.period,
    total: money(d.total),
    paid: money(d.paid),
    open: openAmount(d.total?.amount, d.paid?.amount),
    dueDate: d.dueDate,
    overdueDays:
      days !== undefined && days < 0 && ['issued', 'partial', 'overdue'].includes(key)
        ? -days
        : undefined,
    lines: d.lines?.length ?? 0,
    statusKey: key,
    statusLabel: record.status.label ?? key,
    payable: d.kind !== 'credit_note' && ['issued', 'partial', 'overdue'].includes(key),
    record,
  };
}

export interface LineForm {
  description: string;
  quantity: string;
  unitPrice: string;
  vatRate: string;
}

export const LINE_START: LineForm = {
  description: '',
  quantity: '1',
  unitPrice: '',
  vatRate: '20',
};

const PRICE = /^-?\d+([.,]\d{1,2})?$/;
const QUANTITY = /^\d{1,6}([.,]\d{1,3})?$/;
const dot = (v: string) => v.trim().replace(',', '.');

export function lineProblem(line: LineForm): 'description' | 'quantity' | 'price' | null {
  if (line.description.trim() === '') return 'description';
  if (!QUANTITY.test(line.quantity.trim())) return 'quantity';
  return PRICE.test(line.unitPrice.trim()) ? null : 'price';
}

export function lineBody(line: LineForm) {
  return {
    description: line.description.trim().slice(0, 200),
    quantity: dot(line.quantity),
    unitPrice: Number(dot(line.unitPrice)).toFixed(2),
    vatRate: line.vatRate,
  };
}

/** A line's net amount in cents (quantity x unit price), for the draft's running total. */
export function lineNetCents(line: LineForm): number {
  return Math.round(Number(dot(line.quantity)) * Number(dot(line.unitPrice)) * 100) || 0;
}

export function linesTotal(lines: LineForm[]): string {
  return (lines.reduce((sum, l) => sum + lineNetCents(l), 0) / 100).toFixed(2);
}

export interface InvoiceForm {
  clientId: string;
  period: string;
  lines: LineForm[];
}

export function invoiceProblem(form: InvoiceForm): 'client' | 'period' | 'lines' | null {
  if (!form.clientId) return 'client';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(form.period.trim())) return 'period';
  return form.lines.length === 0 || form.lines.some((l) => lineProblem(l) !== null)
    ? 'lines'
    : null;
}

export function invoiceBody(form: InvoiceForm) {
  return { clientId: form.clientId, period: form.period.trim(), lines: form.lines.map(lineBody) };
}

export interface PaymentForm {
  amount: string;
  paidOn: string;
  method: (typeof PAYMENT_METHODS)[number];
  reference: string;
}

export function paymentProblem(
  form: PaymentForm,
  open: string | undefined,
  today: string,
): 'amount' | 'overpayment' | 'date' | null {
  if (!/^\d+([.,]\d{1,2})?$/.test(form.amount.trim()) || Number(dot(form.amount)) <= 0)
    return 'amount';
  if (open !== undefined && Number(dot(form.amount)) > Number(open)) return 'overpayment';
  return /^\d{4}-\d{2}-\d{2}$/.test(form.paidOn) && form.paidOn <= today ? null : 'date';
}

export function paymentBody(form: PaymentForm) {
  return {
    amount: Number(dot(form.amount)).toFixed(2),
    paidOn: form.paidOn,
    method: form.method,
    ...(form.reference.trim() ? { reference: form.reference.trim().slice(0, 100) } : {}),
  };
}

export interface ExtraForm {
  clientId: string;
  description: string;
  workDate: string;
  hours: string;
  amount: string;
}

export function extraProblem(
  f: ExtraForm,
): 'client' | 'description' | 'date' | 'hours' | 'amount' | null {
  if (!f.clientId) return 'client';
  if (f.description.trim() === '') return 'description';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.workDate)) return 'date';
  if (f.hours.trim() !== '' && !/^\d{1,4}([.,]\d{1,2})?$/.test(f.hours.trim())) return 'hours';
  return /^\d+([.,]\d{1,2})?$/.test(f.amount.trim()) && Number(dot(f.amount)) > 0 ? null : 'amount';
}

/** The currency follows the year (BGN up to 2025, EUR from 2026); the work date decides. */
export function currencyOfDate(day: string): 'EUR' | 'BGN' {
  return Number(day.slice(0, 4)) <= 2025 ? 'BGN' : 'EUR';
}

export function extraBody(f: ExtraForm) {
  return {
    clientId: f.clientId,
    description: f.description.trim().slice(0, 200),
    workDate: f.workDate,
    ...(f.hours.trim() ? { hours: dot(f.hours) } : {}),
    amount: { amount: Number(dot(f.amount)).toFixed(2), currency: currencyOfDate(f.workDate) },
  };
}
