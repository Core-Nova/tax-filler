import type { RecordUpstream } from '../clients/records.js';
import type { FirmService } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import { getCall, type QueryValues } from './vatCalls.js';

type Item = Record<string, unknown>;

/** Every record read, whether the list went on past the cap, or the service's refusal. */
export type Pages<T> =
  { ok: true; items: T[]; truncated: boolean } | { ok: false; response: UpstreamResponse };

export interface PagedRead {
  service: FirmService;
  path: string;
  query: QueryValues & { limit: number };
  /** The most pages read; the rest is said to be missing, never silently dropped. */
  maxPages: number;
}

const objectOf = (value: unknown): Item =>
  typeof value === 'object' && value !== null ? (value as Item) : {};

/**
 * Reads a cursor list page by page with the member's token, until its end, the cap, or [enough] says that what follows
 * is not wanted.
 */
export async function readPages<T>(
  upstream: RecordUpstream,
  token: string,
  read: PagedRead,
  enough: (items: T[]) => boolean = () => false,
): Promise<Pages<T>> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < read.maxPages; page += 1) {
    const call = getCall(read.path, { ...read.query, cursor });
    const response = await upstream.call(read.service, token, call);
    if (response.status !== 200) return { ok: false, response };
    const body = objectOf(response.body);
    items.push(...((Array.isArray(body.items) ? body.items : []) as T[]));
    cursor = typeof body.nextCursor === 'string' ? body.nextCursor : undefined;
    if (!cursor || enough(items)) return { ok: true, items, truncated: false };
  }
  return { ok: true, items, truncated: true };
}

/** Runs [work] over [items] with at most [width] at a time; the answers keep the order of the items. */
export async function mapLimited<T, R>(
  items: readonly T[],
  width: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += width) {
    results.push(...(await Promise.all(items.slice(start, start + width).map(work))));
  }
  return results;
}
