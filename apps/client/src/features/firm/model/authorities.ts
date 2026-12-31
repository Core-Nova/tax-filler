import type { BffFirmApi, RecordEnvelope } from '@taxfiller/api-types';
import { type ExpiryState, daysUntil, expiryState } from './registers';
import { validDay } from './reports';

/** Who may file for an entity at an authority (practice-service `getFilingAuthority`, AF33). */
export type FilingAuthority = BffFirmApi.components['schemas']['FilingAuthority'];

export const AUTHORITIES = ['nra', 'nssi'] as const;
export type Authority = (typeof AUTHORITIES)[number];

/** What a power of attorney is given for (`scope` of practice-service `PoaData`). */
export const SCOPES = ['tax_authority', 'vat', 'social_security', 'general'] as const;

export const CAPABILITIES = ['filing', 'eservices', 'representation'] as const;
export type Capability = (typeof CAPABILITIES)[number];

/** The authority a scope is given to; `general` covers both (mirrors `Authorities.of` in practice-service). */
export function authoritiesOf(scope: string | undefined): Authority[] {
  if (scope === 'tax_authority' || scope === 'vat') return ['nra'];
  if (scope === 'social_security') return ['nssi'];
  if (scope === 'general') return ['nra', 'nssi'];
  return [];
}

/** A power of attorney as the card lists it. */
export interface AuthorityRow {
  id: string;
  entityId: string | undefined;
  scope: string;
  /** The member's account id, or undefined when the firm holds the power. */
  holderId: string | undefined;
  capabilities: string[];
  expiresOn: string | undefined;
  days: number | undefined;
  state: ExpiryState;
  record: RecordEnvelope;
}

export function authorityRow(record: RecordEnvelope, today: string): AuthorityRow {
  const data = record.data as {
    entityId?: string;
    scope?: string;
    holderKind?: string;
    holderId?: string;
    capabilities?: string[];
    expiresOn?: string;
  };
  const days = daysUntil(data.expiresOn, today);
  return {
    id: record.id,
    entityId: data.entityId,
    scope: data.scope ?? '',
    holderId: data.holderKind === 'member' ? data.holderId : undefined,
    capabilities: data.capabilities ?? [],
    expiresOn: data.expiresOn,
    days,
    state: expiryState(days),
    record,
  };
}

/** The soonest expiry first; a power without a date last. */
export function byExpiryDate(rows: AuthorityRow[]): AuthorityRow[] {
  return [...rows].sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'));
}

export interface AuthorityForm {
  entityId: string;
  scope: string;
  /** A member's account id, or '' for the firm. */
  holderId: string;
  /** V45: the member's full name, for the text the client reads. */
  holderName: string;
  capabilities: string[];
  expiresOn: string;
}

export const EMPTY_FORM: AuthorityForm = {
  entityId: '',
  scope: 'tax_authority',
  holderId: '',
  holderName: '',
  capabilities: ['filing'],
  expiresOn: '',
};

/** What is wrong with the form (a copy key), or null when it can be sent. */
export function formProblem(form: AuthorityForm): string | null {
  if (form.entityId === '') return 'firm.auth.entityMissing';
  if (form.expiresOn !== '' && !validDay(form.expiresOn)) return 'firm.auth.dateInvalid';
  return null;
}

/** The `POST /poas` body for a client; the power starts as a draft and moves on with the server's actions. */
export function authorityBody(clientId: string, form: AuthorityForm): Record<string, unknown> {
  return {
    clientId,
    entityId: form.entityId,
    scope: form.scope,
    holderKind: form.holderId === '' ? 'firm' : 'member',
    ...(form.holderId === '' ? {} : { holderId: form.holderId }),
    ...(form.holderId === '' || form.holderName.trim() === ''
      ? {}
      : { holderName: form.holderName.trim() }),
    capabilities: form.capabilities,
    ...(form.expiresOn === '' ? {} : { expiresOn: form.expiresOn }),
  };
}

export function toggled(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/** The status codes the card shows as its own notice: a conflict reloads, a refusal says so. */
export function authorityNotice(status: number): { key: string; reload: boolean } {
  if (status === 409 || status === 428) return { key: 'firm.eng.conflict', reload: true };
  if (status === 403) return { key: 'firm.guard.forbidden', reload: false };
  if (status === 400 || status === 422) return { key: 'firm.auth.invalid', reload: false };
  return { key: 'firm.guard.failed', reload: false };
}
