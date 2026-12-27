import { createHash } from 'node:crypto';
import type { RecordCall } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import type { PagedRead } from './upstreamPages.js';

/** The calls behind the firm's bookkeeping routes (TX29); the asset categories are the Bulgarian pack's. */
const COUNTRY = 'BG';

/** The most a list of accounting-service gives at once, and how many pages are read before the answer says `truncated`. */
const PAGE = 100;
const MAX_PAGES = 10;

/** A list of accounting-service read to its end or to 1,000 records. */
export const bookList = (path: string, query: Record<string, string> = {}): PagedRead => ({
  service: 'accounting',
  path,
  query: { ...query, limit: PAGE },
  maxPages: MAX_PAGES,
});

/** The first and the last day a list of a month is asked for; a day past the end of a short month finds nothing more. */
export function daysOf(period: string): { from: string; to: string } {
  const [year = 0, month = 0] = period.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${period}-01`, to: `${period}-${String(last)}` };
}

/** The company tax lists of a year, of which only the asset categories are used here. */
export const corporateLayoutCall = (year: number): RecordCall => ({
  method: 'GET',
  path: `/v1/${COUNTRY}/${String(year)}/corporate/layout`,
  headers: {},
});

/** A refusal of the BFF's own, in the shape the services answer with. */
export const refusal = (status: number, code: string): UpstreamResponse => ({
  status,
  body: { type: 'about:blank', title: code, status, code },
});

/**
 * The key of part [part] of one request that is sent in several calls: the caller's own for the first, and for the others
 * one made from it, so that a retry of the whole sends the same keys again.
 */
export function partKey(key: string, part: number): string {
  if (part === 0) return key;
  const hash = createHash('sha256')
    .update(`${key}:${String(part)}`)
    .digest('hex');
  const variant = ((parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80).toString(16);
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `4${hash.slice(13, 16)}`,
    `${variant}${hash.slice(18, 20)}`,
    hash.slice(20, 32),
  ].join('-');
}
