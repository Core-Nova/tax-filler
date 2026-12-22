import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

/** The return's document request as the portal reads it (AF58, `PortalReturnRequest` of bff-firm.yaml). */
export type ReturnRequest = Schemas['PortalReturnRequest'];
export type ReturnLine = Schemas['PortalReturnLine'];
export type LineState = NonNullable<ReturnLine['state']>;
export type RejectCode = NonNullable<ReturnLine['rejectReason']>['code'];

/** The longest the firm waits: "not available yet" may name a day at most this many months ahead. */
export const MAX_MONTHS_AHEAD = 12;

export const REJECT_CODES: readonly string[] = [
  'unreadable',
  'wrong_document',
  'wrong_year',
  'incomplete',
  'other',
];

/** A line with no state yet (an older work-service) reads as `received ? sent : needed`. */
export function stateOf(line: ReturnLine): LineState {
  return line.state ?? (line.received ? 'sent' : 'needed');
}

/** Lines she can upload a file for: nothing was sent yet, or the firm sent the file back. */
export const canUpload = (state: LineState) => state === 'needed' || state === 'rejected';

/** Lines she can still say "I don't have this" or "not yet" about. */
export const canDefer = canUpload;

/** Lines whose answer she can take back. */
export const canReopen = (state: LineState) =>
  state === 'dont_have' || state === 'not_available_yet';

/** Only a line nobody withdrew can be asked about. */
export const canAsk = (state: LineState) => state !== 'withdrawn';

export type LaterProblem = 'invalid_date' | 'past' | 'too_far';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day written YYYY-MM-DD as milliseconds at UTC midnight, else undefined. */
export function dayMillis(text: string): number | undefined {
  const m = DAY.exec(text.trim());
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = Date.UTC(y, mo - 1, d);
  const back = new Date(at);
  const same =
    back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d;
  return same ? at : undefined;
}

/** The latest day she may name from `today` (YYYY-MM-DD): the same day twelve months on. */
export function lastLaterDay(today: string): number | undefined {
  const start = dayMillis(today);
  if (start === undefined) return undefined;
  const from = new Date(start);
  return Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + MAX_MONTHS_AHEAD, from.getUTCDate());
}

/** Checks the day of "not available yet" before it is sent: a real day, after today, at most 12 months ahead. */
export function laterProblem(text: string, today: string): LaterProblem | undefined {
  const day = dayMillis(text);
  const now = dayMillis(today);
  const last = lastLaterDay(today);
  if (day === undefined || now === undefined || last === undefined) return 'invalid_date';
  if (day <= now) return 'past';
  return day > last ? 'too_far' : undefined;
}

/** Today as YYYY-MM-DD in Sofia, the day the rules count from. */
export function todayText(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia' }).format(now);
}

/** The error copy key of a refused move on a line. */
export function problemKey(code: string): string {
  const known = ['record_changed', 'transition_not_allowed', 'until_too_far', 'not_found'];
  return `portal.rd.err.${known.includes(code) ? code : 'generic'}`;
}

export const CHAT_PATH = '/portal/messages';
