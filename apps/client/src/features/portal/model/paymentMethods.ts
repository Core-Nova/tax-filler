import type { Language } from '../../../i18n/messages';
import { formatMoney } from '../../finish/model/money';
import { formatDate } from '../../firm/model/dates';
import type { MethodKind, PaymentAttempt, SavedMethod } from '../api/paymentMethodsApi';

/** How a saved method reads on a card: brand and last four digits (or the mandate's reference), never more. */
export interface MethodRow {
  id: string;
  kind: MethodKind;
  /** Copy key and values for the title (`portal.methods.card`, `portal.methods.mandate`). */
  titleKey: string;
  values: Record<string, string>;
  /** `MM/YYYY` of a card, if the provider said. */
  expiry?: string;
}

const BRANDS: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
};

export function methodRow(method: SavedMethod): MethodRow {
  const last4 = method.last4 ?? '????';
  if (method.kind === 'direct_debit') {
    return {
      id: method.id,
      kind: method.kind,
      titleKey: 'portal.methods.mandate',
      values: { last4, reference: method.mandateReference ?? '' },
    };
  }
  const expiry =
    method.expMonth && method.expYear
      ? `${String(method.expMonth).padStart(2, '0')}/${method.expYear}`
      : undefined;
  return {
    id: method.id,
    kind: method.kind,
    titleKey: 'portal.methods.card',
    values: { brand: BRANDS[method.brand ?? ''] ?? '', last4 },
    ...(expiry ? { expiry } : {}),
  };
}

/** The client group's active card, which can pay its invoices (one per group at most). */
export function cardOf(
  methods: SavedMethod[],
  clientId: string | undefined,
): SavedMethod | undefined {
  return methods.find((m) => m.kind === 'card' && m.status === 'active' && m.clientId === clientId);
}

/** The client group's active direct-debit mandate. */
export function mandateOf(
  methods: SavedMethod[],
  clientId: string | undefined,
): SavedMethod | undefined {
  return methods.find(
    (m) => m.kind === 'direct_debit' && m.status === 'active' && m.clientId === clientId,
  );
}

/** The kinds the firm offers that the group has no active method of yet (what "add" offers). */
export function kindsToAdd(
  offered: MethodKind[],
  methods: SavedMethod[],
  clientId: string | undefined,
): MethodKind[] {
  return offered.filter((kind) => !methods.some((m) => m.kind === kind && m.clientId === clientId));
}

/** What the invoice screen says about its latest attempt: a copy key and the values it needs. */
export interface AttemptNote {
  key: string;
  values: Record<string, string>;
  tone: 'info' | 'error' | 'success';
}

/** The newest attempt as a note; null when there is none or it was cancelled (nothing for the contact to do). */
export function attemptNote(attempts: PaymentAttempt[], lang: Language): AttemptNote | null {
  const latest = attempts[0];
  if (!latest || latest.status === 'cancelled') return null;
  const amount = formatMoney(latest.amount.amount, latest.amount.currency, lang);
  switch (latest.status) {
    case 'scheduled':
      return {
        key: 'portal.attempt.scheduled',
        values: { amount, date: latest.collectOn ? formatDate(latest.collectOn, lang) : '' },
        tone: 'info',
      };
    case 'pending':
      return { key: 'portal.attempt.pending', values: { amount }, tone: 'info' };
    case 'succeeded':
      return { key: 'portal.attempt.succeeded', values: { amount }, tone: 'success' };
    default:
      return {
        key: `portal.attempt.failed.${latest.failureReason ?? 'other'}`,
        values: { amount },
        tone: 'error',
      };
  }
}

/** Whether a payment with a saved method is on its way, so Pay is not offered twice. */
export function paymentOnItsWay(attempts: PaymentAttempt[]): boolean {
  const latest = attempts[0];
  return latest?.status === 'pending' || latest?.status === 'scheduled';
}
