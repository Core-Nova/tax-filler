import type { FirmSearchResult } from '@taxfiller/api-types';
import { openableType } from '../../../api/openableTypes';

/** The search needs at least two characters (the contract's `minLength`). */
export const MIN_QUERY = 2;

export const SEARCH_DELAY_MS = 250;

/** True when the text is long enough to ask the server. */
export function canSearch(text: string): boolean {
  return text.trim().length >= MIN_QUERY;
}

type Hit = FirmSearchResult['items'][number];

/** Where a hit opens: a client opens its overview, other records their own screen; null when the phone has none. */
export function hitPath(hit: Hit): string | null {
  if (hit.type === 'clients') return `/firm/clients/${hit.id}`;
  return openableType(hit.type) ? `/firm/record/${hit.type}/${hit.id}` : null;
}

/** The status shown beside a hit, when the server sent one. */
export function hitState(hit: Hit): string | undefined {
  const extra = hit as Hit & { stateLabel?: string; state?: string };
  return extra.stateLabel ?? extra.state;
}
