import type { components } from '@taxfiller/api-types';
import type { MessageKey } from '../../../i18n/messages';

type Schemas = components['schemas'];

/** Shapes of the delegation routes (bff.yaml): ids only, the BFF sends no names. */
export type Grant = Schemas['Grant'];
export type Invitation = Schemas['Invitation'];
export type InvitationCreate = Schemas['InvitationCreate'];
export type MyDelegations = Schemas['MyDelegations'];
export type ClientEntry = Schemas['ClientEntry'];
export type Acting = Schemas['Acting'];
type Jurisdictions = Schemas['Jurisdictions'];

/** The country a grant covers when the form offers no choice (identity's default). */
export const DEFAULT_COUNTRY = 'BG';

/**
 * The countries offered in the invite form (AC05): those with an open year in the pack registry, in its order. The
 * form shows a choice only when there are two or more; otherwise the invitation names no country and identity takes
 * Bulgaria.
 */
export function countryChoices(registry: Jurisdictions | null | undefined): string[] {
  const open = (registry?.jurisdictions ?? [])
    .filter((j) => j.status === 'open')
    .map((j) => j.country);
  return [...new Set(open)];
}

export const SCOPES = [
  'case:read',
  'case:write',
  'documents:read',
  'documents:write',
  'filing:prepare',
] as const;
export type Scope = (typeof SCOPES)[number];

const SCOPE_KEYS: Record<Scope, MessageKey> = {
  'case:read': 'delegation.scope.case:read',
  'case:write': 'delegation.scope.case:write',
  'documents:read': 'delegation.scope.documents:read',
  'documents:write': 'delegation.scope.documents:write',
  'filing:prepare': 'delegation.scope.filing:prepare',
};

/** Message key of a scope; a scope this app does not know is shown as it came. */
export function scopeKey(scope: string): MessageKey | undefined {
  return (SCOPE_KEYS as Record<string, MessageKey>)[scope];
}

/** Least privilege first: the person ticks anything beyond reading. */
export const DEFAULT_SCOPES: readonly Scope[] = ['case:read', 'documents:read'];

/** At most this many months ahead (identity-service `max-grant-months`); identity decides, this only helps the form. */
export const MAX_GRANT_MONTHS = 15;

export interface InviteForm {
  email: string;
  scopes: Scope[];
  years: number[];
  /** ISO 3166-1 alpha-2 codes; sent only when the form offered a choice ([countryChoices] has two or more). */
  countries: string[];
  /** `YYYY-MM-DD`, the last day of access (Europe/Sofia). */
  lastDay: string;
}

export type InviteField = 'email' | 'scopes' | 'years' | 'countries' | 'lastDay';
export type InviteErrors = Partial<Record<InviteField, MessageKey>>;

/** Adds the item when it is missing, removes it when it is there; the order of `all` is kept. */
export function toggle<T>(list: readonly T[], item: T, all: readonly T[]): T[] {
  const next = list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
  return all.filter((x) => next.includes(x));
}

/** The years offered: the working tax year and the two before it. */
export const yearChoices = (taxYear: number): number[] => [taxYear - 2, taxYear - 1, taxYear];

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Date parts of `YYYY-MM-DD` when it is a real day, else null. */
function parseDay(day: string): Date | null {
  const m = ISO_DAY.exec(day);
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return toDay(date) === day ? date : null;
}

const toDay = (date: Date): string => date.toISOString().slice(0, 10);

/** `YYYY-MM-DD` of the same day [months] later (clamped to the end of a shorter month). */
export function addMonths(day: string, months: number): string {
  const d = parseDay(day) ?? new Date(0);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), last));
  return toDay(target);
}

export const dayOf = (now: Date): string => toDay(now);

/** A new form: read-only scopes, the working year, the default country, access for three months. */
export function emptyInviteForm(
  today: string,
  taxYear: number,
  country: string = DEFAULT_COUNTRY,
): InviteForm {
  return {
    email: '',
    scopes: [...DEFAULT_SCOPES],
    years: [taxYear],
    countries: [country],
    lastDay: addMonths(today, 3),
  };
}

/** True when the form shows a country choice: two or more countries are open. */
export const choosesCountry = (choices: readonly string[]): boolean => choices.length > 1;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What is wrong with the form, as message keys; empty when it can be sent. */
export function inviteErrors(
  form: InviteForm,
  today: string,
  choices: readonly string[] = [],
): InviteErrors {
  const errors: InviteErrors = {};
  const email = form.email.trim();
  if (!EMAIL.test(email) || email.length > 254) errors.email = 'delegation.invite.error.email';
  if (form.scopes.length === 0) errors.scopes = 'delegation.invite.error.scopes';
  if (form.years.length === 0) errors.years = 'delegation.invite.error.years';
  if (choosesCountry(choices) && !form.countries.some((c) => choices.includes(c))) {
    errors.countries = 'delegation.invite.error.countries';
  }
  const last = parseDay(form.lastDay);
  if (!last) errors.lastDay = 'delegation.invite.error.lastDayFormat';
  else if (form.lastDay < today) errors.lastDay = 'delegation.invite.error.lastDayPast';
  else if (form.lastDay > addMonths(today, MAX_GRANT_MONTHS)) {
    errors.lastDay = 'delegation.invite.error.lastDayFar';
  }
  return errors;
}

/**
 * The request body for a valid form. `countries` only when the form offered a choice, limited to the offered ones;
 * with one open country nothing is sent and identity takes Bulgaria.
 */
export function toInvitationBody(
  form: InviteForm,
  choices: readonly string[] = [],
): InvitationCreate {
  const body: InvitationCreate = {
    email: form.email.trim(),
    scopes: [...form.scopes],
    taxYears: [...form.years].sort((a, b) => a - b),
    lastDay: form.lastDay,
  };
  if (choosesCountry(choices)) body.countries = choices.filter((c) => form.countries.includes(c));
  return body;
}

const DAY_MS = 86_400_000;

/** Whole days until [iso] (never below 0), or null when it is not a date. */
export function daysLeft(iso: string, now: Date): number | null {
  const end = new Date(iso).getTime();
  if (Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - now.getTime()) / DAY_MS));
}

/** A grant that ends within this many days is shown first in the accountant's queue. */
export const ENDING_SOON_DAYS = 30;

export const endsSoon = (iso: string, now: Date): boolean => {
  const left = daysLeft(iso, now);
  return left !== null && left <= ENDING_SOON_DAYS;
};

/** A short, stable reference for a client the BFF knows only by id. */
export const clientRef = (id: string): string => id.slice(0, 8);

export interface QueueRow {
  client: ClientEntry;
  endsSoon: boolean;
}

/**
 * The accountant's simple work queue: clients whose access ends first come first, since an ending grant is the
 * one thing the list can tell without opening a case. The BFF gives no case status per client yet.
 */
export function workQueue(clients: readonly ClientEntry[], now: Date): QueueRow[] {
  return [...clients]
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt) || a.grantId.localeCompare(b.grantId))
    .map((client) => ({ client, endsSoon: endsSoon(client.expiresAt, now) }));
}

/** The active grants a client has given, longest-lasting last. */
export const activeGrants = (given: readonly Grant[]): Grant[] =>
  given.filter((g) => g.status === 'active').sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));

/** The invitations still waiting for an answer. */
export const openInvitations = (list: readonly Invitation[]): Invitation[] =>
  list.filter((i) => i.status === 'open');

/** The code from the accept link's query (`?code=`); empty when there is none. */
export function codeFromParam(value: string | string[] | undefined): string {
  const first = Array.isArray(value) ? value[0] : value;
  return (first ?? '').trim();
}

/** Who a banner or row names: the client's reference. */
export const actingRef = (acting: Pick<Acting, 'clientUserId'>): string =>
  clientRef(acting.clientUserId);
