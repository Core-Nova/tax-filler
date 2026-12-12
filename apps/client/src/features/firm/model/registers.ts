import type { RecordEnvelope } from '@taxfiller/api-types';

/** The "expires within" choices in days; `undefined` is no filter, 0 is "already expired or today". */
export const EXPIRY_CHOICES: (number | undefined)[] = [undefined, 0, 30, 60, 90];

const DAY_MS = 86_400_000;

/** Whole days from `today` to `day` (both `YYYY-MM-DD`); negative when it has passed; undefined when no date. */
export function daysUntil(day: string | undefined, today: string): number | undefined {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}

export type ExpiryState = 'expired' | 'soon' | 'ok' | 'none';

/** Expired, within 30 days, later, or no expiry date. */
export function expiryState(days: number | undefined): ExpiryState {
  if (days === undefined) return 'none';
  if (days < 0) return 'expired';
  return days <= 30 ? 'soon' : 'ok';
}

export interface RegisterRow {
  id: string;
  version: number;
  kind: 'poa' | 'kep';
  /** Scope of a power of attorney or provider of a certificate; empty when unknown. */
  detail: string;
  entityId: string | undefined;
  holderId: string | undefined;
  expiresOn: string | undefined;
  days: number | undefined;
  state: ExpiryState;
  statusLabel: string;
  tone: RecordEnvelope['status']['tone'];
  record: RecordEnvelope;
}

/** A row of the power-of-attorney or KEP register, soonest expiry first when sorted with `byExpiry`. */
export function registerRow(
  record: RecordEnvelope,
  kind: 'poa' | 'kep',
  today: string,
): RegisterRow {
  const data = record.data as {
    scope?: string;
    provider?: string;
    entityId?: string;
    holderId?: string;
    expiresOn?: string;
  };
  const days = daysUntil(data.expiresOn, today);
  return {
    id: record.id,
    version: record.version,
    kind,
    detail: (kind === 'poa' ? data.scope : data.provider) ?? '',
    entityId: data.entityId,
    holderId: data.holderId,
    expiresOn: data.expiresOn,
    days,
    state: expiryState(days),
    statusLabel: record.status.label ?? record.status.key,
    tone: record.status.tone,
    record,
  };
}

/** Rows with the soonest expiry first; those without a date come last. */
export function byExpiry(rows: RegisterRow[]): RegisterRow[] {
  return [...rows].sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'));
}
