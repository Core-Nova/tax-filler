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

/**
 * Where a hit opens: a client opens its overview, a conversation thread the inbox of its client (a thread has no
 * screen of its own: the BFF has no `GET /threads/{id}` and the inbox takes no thread id), other records their own
 * screen; null when the phone has none.
 */
export function hitPath(hit: Hit): string | null {
  if (hit.type === 'clients') return `/firm/clients/${hit.id}`;
  if (hit.type === 'threads') {
    return hit.clientId ? `/firm/inbox?client=${encodeURIComponent(hit.clientId)}` : '/firm/inbox';
  }
  return openableType(hit.type) ? `/firm/record/${hit.type}/${hit.id}` : null;
}

/** The status shown beside a hit, when the server sent one. */
export function hitState(hit: Hit): string | undefined {
  const extra = hit as Hit & { stateLabel?: string; state?: string };
  return extra.stateLabel ?? extra.state;
}

/** The names of the clients among the hits, by client id (a hit of type client carries the name as its title). */
export function clientNamesOf(hits: Hit[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const hit of hits) if (hit.type === 'clients') names.set(hit.id, hit.title);
  return names;
}

/** True when a hit is a conversation thread (only a server with the flag `firm.conversation_search` sends them). */
export const isThreadHit = (hit: Hit): boolean => hit.type === 'threads';
