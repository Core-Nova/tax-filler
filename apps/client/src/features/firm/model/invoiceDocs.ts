/**
 * V50: what a firm's invoice or note holds beyond its sums (the parties, the tax event date, notes and credit), and the
 * words for billing-service's refusals. billing-service decides every rule; this only shapes forms and reads answers.
 */
import type { BffFirmApi, InvoiceData, RecordEnvelope } from '@taxfiller/api-types';
import { ApiError } from '../../../api/client';
import { fromCents, toCents } from '../../../i18n/cents';

type InvoiceParty = BffFirmApi.components['schemas']['InvoiceParty'];
export type CreditNoteBody = BffFirmApi.components['schemas']['CreditNoteInput'];
export type DebitNoteBody = BffFirmApi.components['schemas']['DebitNoteInput'];
type InvoiceLineData = NonNullable<InvoiceData['lines']>[number];

export const dataOf = (record: RecordEnvelope) => record.data as Partial<InvoiceData>;

/** The statuses in which a document can be credited or increased. */
export const NOTABLE_STATUSES = new Set(['issued', 'partial', 'overdue', 'paid']);

export interface PartyForm {
  name: string;
  address: string;
  identificationNumber: string;
  vatNumber: string;
  individual: boolean;
}

export function partyForm(party: InvoiceParty | undefined): PartyForm {
  return {
    name: party?.name ?? '',
    address: party?.address ?? '',
    identificationNumber: party?.identificationNumber ?? '',
    vatNumber: party?.vatNumber ?? '',
    individual: party?.individual ?? false,
  };
}

/** What practice-service knows about a client's company or person; it holds no address. */
export function partyFromEntity(entity: RecordEnvelope): PartyForm {
  const data = entity.data as { name?: string; registerId?: string | null; entityKind?: string };
  return partyForm({
    name: data.name ?? '',
    identificationNumber: data.registerId ?? '',
    individual: data.entityKind === 'person',
  });
}

/** The party as sent: trimmed, empty fields left out (a party replaces what was there). */
export function partyBody(form: PartyForm): InvoiceParty {
  const text = {
    name: form.name.trim(),
    address: form.address.trim(),
    identificationNumber: form.identificationNumber.trim(),
    vatNumber: form.vatNumber.trim().toUpperCase().replace(/\s/g, ''),
  };
  const filled = Object.fromEntries(Object.entries(text).filter(([, value]) => value !== ''));
  return { ...filled, ...(form.individual ? { individual: true } : {}) };
}

/** The date of the tax event is asked once the billed month is over, or when the draft already states one. */
export function asksTaxEventDate(data: Partial<InvoiceData>, today: string): boolean {
  return Boolean(data.taxEventDate) || (data.period ?? '') < today.slice(0, 7);
}

export const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text);

/** The draft's lines at 0% that name no ground (positions from 0); the service wants one before the issue. */
export function linesWithoutGround(lines: InvoiceLineData[]): number[] {
  return lines.flatMap((line, i) => (toCents(line.vatRate) === 0n && !line.noVatReason ? [i] : []));
}

const SET_BY_SERVICE = new Set(['net', 'vat', 'total', 'original', 'creditedLineId']);

/** The draft's lines as an edit sends them, with the grounds typed for some of them. */
export function withGrounds(lines: InvoiceLineData[], grounds: Record<number, string>) {
  return lines.map((line, i) => {
    const sent = Object.fromEntries(
      Object.entries(line).filter(([key]) => !SET_BY_SERVICE.has(key)),
    );
    const reason = grounds[i]?.trim();
    return reason ? { ...sent, noVatReason: reason.slice(0, 200) } : sent;
  });
}

/** What can still be credited, with VAT, in the document's currency. */
export function creditable(data: Partial<InvoiceData>): string {
  return fromCents(toCents(data.total?.amount) - toCents(data.credited?.amount));
}

interface CreditableLine {
  id: string;
  description: string;
  /** The net still to credit, with the sign of the line. */
  left: string;
}

/** The lines something is still left of. */
export function creditableLines(data: Partial<InvoiceData>): CreditableLine[] {
  const taken = new Map((data.creditedLines ?? []).map((c) => [c.lineId, toCents(c.net)]));
  return (data.lines ?? []).flatMap((line) => {
    const left = toCents(line.net) - (taken.get(line.id) ?? 0n);
    return line.id && left !== 0n
      ? [{ id: line.id, description: line.description ?? '', left: fromCents(left) }]
      : [];
  });
}

export const CREDIT_MODES = ['rest', 'amount', 'lines'] as const;
export type CreditMode = (typeof CREDIT_MODES)[number];

export interface CreditForm {
  mode: CreditMode;
  reason: string;
  amount: string;
  /** The chosen lines by id, with the net typed for each (empty: all that is left of it). */
  lines: Record<string, string>;
  taxEventDate: string;
}

export const CREDIT_START: CreditForm = {
  mode: 'rest',
  reason: '',
  amount: '',
  lines: {},
  taxEventDate: '',
};

const AMOUNT = /^-?\d+([.,]\d{1,2})?$/;
const decimal = (text: string) => fromCents(toCents(text));

type CreditProblem = 'reason' | 'amount' | 'tooMuch' | 'lines' | 'lineAmount' | 'date';

export function creditProblem(form: CreditForm, data: Partial<InvoiceData>): CreditProblem | null {
  if (form.reason.trim() === '') return 'reason';
  if (form.taxEventDate !== '' && !isDay(form.taxEventDate)) return 'date';
  if (form.mode === 'amount') {
    if (!AMOUNT.test(form.amount.trim()) || toCents(form.amount) <= 0n) return 'amount';
    return toCents(form.amount) > toCents(creditable(data)) ? 'tooMuch' : null;
  }
  if (form.mode === 'lines') {
    const typed = Object.values(form.lines);
    if (typed.length === 0) return 'lines';
    return typed.some((net) => net.trim() !== '' && !AMOUNT.test(net.trim())) ? 'lineAmount' : null;
  }
  return null;
}

export function creditBody(form: CreditForm, data: Partial<InvoiceData>): CreditNoteBody {
  return {
    reason: form.reason.trim().slice(0, 500),
    ...(form.mode === 'amount'
      ? { amount: { amount: decimal(form.amount), currency: data.total?.currency ?? '' } }
      : {}),
    ...(form.mode === 'lines'
      ? {
          lines: Object.entries(form.lines).map(([lineId, net]) => ({
            lineId,
            ...(net.trim() ? { net: decimal(net) } : {}),
          })),
        }
      : {}),
    ...(form.taxEventDate ? { taxEventDate: form.taxEventDate } : {}),
  };
}

/** A refused issue, note or settings change: the copy key and what goes into it. */
export interface BillingRefusal {
  key: string;
  /** Missing details, as `firm.bill.party.<field>` suffixes. */
  missing?: string[];
  /** Line numbers from 1. */
  lines?: string;
  /** What is left to credit, a decimal text. */
  amount?: string;
  /** Field codes of a 400, `firm.bill.field.<code>` suffixes, with the field's last name. */
  fields?: { field: string; code: string }[];
  reload?: boolean;
}

const LINE_CODES = new Set(['no_vat_reason_required', 'vat_not_registered']);
const MISSING_CODES = new Set(['issuer_details_missing', 'recipient_details_missing']);
const FIELD_CODES = new Set([
  'in_future',
  'too_early',
  'lines_required',
  'one_of',
  'not_allowed',
  'not_positive',
  'vat_not_registered',
]);

const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((item) => String(item)) : [];

function invalidOf(error: ApiError): BillingRefusal {
  const fields = error.errors.map((e) => ({
    field:
      e.field
        .split(/[.[\]]/)
        .filter((part) => part && !/^\d+$/.test(part))
        .pop() ?? '',
    code: FIELD_CODES.has(e.code) ? e.code : 'other',
  }));
  return { key: 'firm.bill.refused.validation_failed', fields };
}

/** The refusal of a billing call in words the screen has; anything unknown reads as a failed call. */
export function billingRefusal(error: unknown): BillingRefusal {
  if (!(error instanceof ApiError)) return { key: 'firm.guard.failed' };
  const { code, status, details } = error;
  if (MISSING_CODES.has(code)) {
    return { key: `firm.bill.refused.${code}`, missing: texts(details.missing) };
  }
  if (LINE_CODES.has(code)) {
    const lines = texts(details.lines).map((position) => String(Number(position) + 1));
    return { key: `firm.bill.refused.${code}`, lines: lines.join(', ') };
  }
  if (code === 'tax_event_date_required') return { key: `firm.bill.refused.${code}` };
  if (code === 'credit_too_high') {
    const rest = typeof details.creditable === 'string' ? details.creditable : '';
    return { key: 'firm.bill.refused.credit_too_high', amount: rest, reload: true };
  }
  if (status === 409 || status === 412 || status === 428) {
    return { key: 'firm.eng.conflict', reload: true };
  }
  if (status === 403) return { key: 'firm.guard.forbidden' };
  if (status === 400) return invalidOf(error);
  return { key: 'firm.guard.failed' };
}
