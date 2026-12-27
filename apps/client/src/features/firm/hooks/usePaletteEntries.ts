import type { FirmSearchResult } from '@taxfiller/api-types';
import { useMemo } from 'react';
import {
  type PaletteEntry,
  type PaletteGroup,
  commandEntries,
  filterEntries,
  grouped,
  pageEntries,
  recentFirst,
  recordEntry,
} from '../model/palette';
import { canSearch, clientNamesOf, isThreadHit } from '../model/search';
import { useCopy } from '../../../i18n/useCopy';
import { useClientNames } from './useClientNames';
import { useFirm } from './FirmProvider';
import { usePageFlags } from './usePageFlags';

const THREAD_STATES = ['open', 'archived'];

/** A thread's state key as words; undefined for a key this client does not know (no raw key is ever shown). */
function threadStateText(state: string | undefined, copyOf: (key: string) => string) {
  return state && THREAD_STATES.includes(state) ? copyOf(`firm.search.thread.${state}`) : undefined;
}

/**
 * The palette's entries for the typed text: the search hits (two characters or more), then the pages and commands the
 * member may use that contain the text, recents first within each group.
 * `only` keeps one group (N opens the palette on Commands). The flat list is the keyboard order.
 */
export function usePaletteEntries(
  text: string,
  result: FirmSearchResult | null,
  recents: string[],
  only: PaletteGroup | null = null,
): { groups: ReturnType<typeof grouped>; flat: PaletteEntry[] } {
  const { me } = useFirm();
  const copyOf = useCopy();
  const pages = usePageFlags();
  const shown = useMemo(() => (canSearch(text) && result ? result.items : []), [text, result]);
  // the directory is read only when a thread hit needs a name the hits themselves do not carry
  const known = useMemo(() => clientNamesOf(shown), [shown]);
  const needsNames = shown.some((h) => isThreadHit(h) && !(h.clientId && known.has(h.clientId)));
  const directory = useClientNames(needsNames);
  return useMemo(() => {
    const records = shown.map((hit) => {
      const clientName = hit.clientId
        ? (known.get(hit.clientId) ?? directory.get(hit.clientId))
        : undefined;
      const threadState = threadStateText(hit.state, copyOf);
      return recordEntry(hit, copyOf(`firm.search.type.${hit.type}`), {
        ...(clientName ? { clientName } : {}),
        ...(threadState ? { threadState } : {}),
      });
    });
    const local = [...pageEntries(me, copyOf, pages), ...commandEntries(me, copyOf, pages)];
    const entries = [...records, ...recentFirst(filterEntries(local, text), recents)];
    const groups = grouped(only ? entries.filter((e) => e.group === only) : entries);
    return { groups, flat: groups.flatMap((g) => g.entries) };
  }, [me, copyOf, text, shown, known, directory, recents, only, pages]);
}
