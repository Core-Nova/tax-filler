import type { RecordEnvelope } from '@taxfiller/api-types';

export type Currency = 'BGN' | 'EUR';

/** Money is a decimal string: whole or with one or two decimals (practice-service `Money`). */
export const AMOUNT = /^-?[0-9]+(\.[0-9]{1,2})?$/;

/** The currency of a period: BGN up to tax year 2025, EUR from 2026. The day is `YYYY-MM-DD`. */
export function currencyOf(day: string): Currency | undefined {
  const year = /^(\d{4})-\d{2}-\d{2}$/.exec(day)?.[1];
  if (!year) return undefined;
  return Number(year) <= 2025 ? 'BGN' : 'EUR';
}

export interface MoneyValue {
  amount: string;
  currency: Currency;
}

/** `1200.00 EUR`; the amount as sent, the currency after it. */
export function moneyLine(money: { amount?: string; currency?: string } | undefined): string {
  return money?.amount && money.currency ? `${money.amount} ${money.currency}` : '';
}

/** The sum of the amounts in cents when all share one currency; undefined when they differ or there are none. */
export function sumMoney(values: MoneyValue[]): MoneyValue | undefined {
  const first = values[0];
  if (!first || values.some((v) => v.currency !== first.currency)) return undefined;
  const cents = values.reduce((sum, v) => sum + toCents(v.amount), 0);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const text = `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return { amount: text, currency: first.currency };
}

function toCents(amount: string): number {
  const negative = amount.startsWith('-');
  const [whole = '0', fraction = ''] = amount.replace('-', '').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return negative ? -cents : cents;
}

export const KEY = /^[a-z][a-z0-9_]{1,39}$/;
export const RECURRENCES = ['none', 'monthly', 'quarterly', 'yearly'] as const;

export interface ServiceForm {
  key: string;
  name: string;
  recurrence: string;
  amount: string;
  currency: Currency;
}

/** What is wrong with a catalogue entry, or null. */
export function serviceProblem(form: ServiceForm): 'key' | 'name' | 'amount' | null {
  if (!KEY.test(form.key)) return 'key';
  if (form.name.trim() === '') return 'name';
  return form.amount !== '' && !AMOUNT.test(form.amount) ? 'amount' : null;
}

/** The body of a catalogue entry; the default fee is left out when no amount is given. */
export function serviceBody(form: ServiceForm) {
  return {
    key: form.key,
    name: form.name.trim(),
    recurrence: form.recurrence,
    ...(form.amount !== '' ? { defaultFee: { amount: form.amount, currency: form.currency } } : {}),
  };
}

export interface EngagementForm {
  entityId: string;
  serviceKey: string;
  from: string;
  to: string;
  amount: string;
  feeUnit: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** What is wrong with an engagement: company x service x period x fee. */
export function engagementProblem(
  form: EngagementForm,
): 'entity' | 'service' | 'from' | 'to' | 'amount' | null {
  if (form.entityId === '') return 'entity';
  if (form.serviceKey === '') return 'service';
  if (!DAY.test(form.from)) return 'from';
  if (form.to !== '' && (!DAY.test(form.to) || form.to < form.from)) return 'to';
  return AMOUNT.test(form.amount) ? null : 'amount';
}

/** The body of an engagement; its fee is in the currency of the period's year. */
export function engagementBody(form: EngagementForm) {
  return {
    entityId: form.entityId,
    serviceKey: form.serviceKey,
    from: form.from,
    ...(form.to !== '' ? { to: form.to } : {}),
    fee: { amount: form.amount, currency: currencyOf(form.from) },
    feeUnit: form.feeUnit,
  };
}

export interface LineForm {
  serviceKey: string;
  entityId: string;
  from: string;
  amount: string;
}

export interface ProposalForm {
  title: string;
  validUntil: string;
  /** AF32: the letter text from the firm template (optional; a blank one gets the default when sent). */
  letter?: string;
  lines: LineForm[];
}

/** What is wrong with a proposal: a title and at least one line, each with a service, a start and a fee. */
export function proposalProblem(form: ProposalForm): 'title' | 'lines' | 'line' | 'valid' | null {
  if (form.title.trim() === '') return 'title';
  if (form.validUntil !== '' && !DAY.test(form.validUntil)) return 'valid';
  if (form.lines.length === 0) return 'lines';
  const bad = form.lines.some(
    (l) => l.serviceKey === '' || !DAY.test(l.from) || !AMOUNT.test(l.amount),
  );
  return bad ? 'line' : null;
}

/** The lines of a form as money, for the total shown while the proposal is written. */
export function formTotal(form: ProposalForm): MoneyValue | undefined {
  const values = form.lines.flatMap((line) => {
    const currency = currencyOf(line.from);
    return currency && AMOUNT.test(line.amount) ? [{ amount: line.amount, currency }] : [];
  });
  return values.length === form.lines.length ? sumMoney(values) : undefined;
}

/** The body of a proposal for a client group; each line's fee is in the currency of its start year. */
export function proposalBody(clientId: string, form: ProposalForm) {
  return {
    clientId,
    title: form.title.trim(),
    ...(form.validUntil !== '' ? { validUntil: form.validUntil } : {}),
    ...(form.letter?.trim() ? { letter: form.letter.trim() } : {}),
    lines: form.lines.map((l) => ({
      serviceKey: l.serviceKey,
      ...(l.entityId ? { entityId: l.entityId } : {}),
      from: l.from,
      fee: { amount: l.amount, currency: currencyOf(l.from) },
    })),
  };
}

interface ProposalData {
  title?: string;
  total?: { amount?: string; currency?: string };
  lines?: unknown[];
  signedAt?: string;
  sentAt?: string;
}

/** What a proposal row shows: title, total as the server computed it, the number of lines and the lock. */
export function proposalSummary(record: RecordEnvelope) {
  const data = record.data as ProposalData;
  return {
    title: data.title ?? record.id.slice(0, 8),
    total: moneyLine(data.total),
    lines: data.lines?.length ?? 0,
    signed: record.status.key === 'signed',
    lock: record.lock,
    /** The server offers `send` only for a draft and only to a member who may write proposals. */
    canSend: record.actions.some((a) => a.key === 'send'),
  };
}
