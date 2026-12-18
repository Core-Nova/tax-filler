/**
 * Client approval by one-time link (AC07, flag `accountant.client_approval_link`): the pure part. The accountant, acting
 * as custodian of a managed client, sends a link to the client's address; the client opens `/approve/<token>`, asks for
 * a code by e-mail, enters it, sees the bound return and approves it or declines it with a reason.
 */

/** The steps of the client's page, in order; `gone` and `done` end it. */
export type LinkStep = 'opening' | 'start' | 'code' | 'review' | 'done' | 'gone';

/** The link token from the path: 64 characters of base64url, else nothing is sent anywhere. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{64}$/;
export const CODE_PATTERN = /^[0-9]{6}$/;
export const REASON_MAX = 500;

export const isLinkToken = (value: unknown): value is string =>
  typeof value === 'string' && TOKEN_PATTERN.test(value);

export const isCode = (value: string) => CODE_PATTERN.test(value.trim());

/** A decline needs a reason of 1 to 500 characters (after trimming). */
export function reasonOk(reason: string): boolean {
  const trimmed = reason.trim();
  return trimmed.length > 0 && trimmed.length <= REASON_MAX;
}

/** Codes that end the page: the link is used, revoked, locked, expired, unknown, or the return changed. */
const ENDING = new Set([
  'approval_link_gone',
  'approval_link_not_found',
  'approval_link_used',
  'approval_link_revoked',
  'not_found',
]);

/** Where a refusal leaves the page: an ending code shows the "ask your accountant" screen, anything else stays. */
export function stepAfterError(current: LinkStep, code: string): LinkStep {
  return ENDING.has(code) ? 'gone' : current;
}

/** One link as identity lists it to the accountant (no token). */
export interface LinkRecord {
  id: string;
  caseId: string;
  caseVersion: number;
  status: 'open' | 'used' | 'revoked' | 'locked';
  expired: boolean;
  expiresAt: string;
  createdAt: string;
  usedAt?: string | null | undefined;
}

/** What the accountant's panel says about the newest link of the case. */
export type LinkState = 'none' | 'open' | 'used' | 'revoked' | 'locked' | 'expired' | 'stale';

/**
 * The state of the newest link: `expired` past its end, `stale` when it is open but bound to an older version than the
 * case has now (filing refuses it; a new link is needed).
 */
export function latestState(
  items: LinkRecord[],
  caseVersion: number,
): { state: LinkState; link?: LinkRecord } {
  const newest = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!newest) return { state: 'none' };
  if (newest.status !== 'open') return { state: newest.status, link: newest };
  if (newest.expired) return { state: 'expired', link: newest };
  if (newest.caseVersion !== caseVersion) return { state: 'stale', link: newest };
  return { state: 'open', link: newest };
}

/**
 * The accountant may send (again) unless an open link for this version is still waiting. A `used` link whose return
 * still waits was opened with the code but not decided (the tab was closed): a new link is the way on.
 */
export const canSend = (state: LinkState) => state !== 'open';

/** A row of the main form on the link page: tax-engine's `FormRow` (label in the pack's languages, money as text). */
export interface LinkFormRow {
  code: string;
  label?: Record<string, string> | undefined;
  value: string;
}

/** The label in the person's language, else English, else any; the code when there is none. */
export function labelOf(row: LinkFormRow, language: string): string {
  const label = row.label ?? {};
  return label[language] ?? label.en ?? Object.values(label)[0] ?? row.code;
}

/** The bound return as filing-service shows it on the link page. */
export interface LinkCase {
  caseId: string;
  taxYear: number;
  currency: string;
  version: number;
  result: { taxDue?: string | null; withheld?: string | null; result?: string | null } | null;
  formRows: LinkFormRow[];
}

/** The rows worth showing: a value that is not empty or zero. */
export function visibleRows(rows: LinkFormRow[]): LinkFormRow[] {
  return rows.filter((r) => r.value !== '' && !/^0+(\.0+)?$/.test(r.value));
}

/** Whether the headline result is a refund (below zero), an amount to pay, or nothing. */
export function resultKind(result: LinkCase['result']): 'refund' | 'pay' | 'zero' | 'unknown' {
  const value = result?.result;
  if (value === null || value === undefined || value === '') return 'unknown';
  if (value.startsWith('-')) return 'refund';
  return /^0+(\.0+)?$/.test(value) ? 'zero' : 'pay';
}
