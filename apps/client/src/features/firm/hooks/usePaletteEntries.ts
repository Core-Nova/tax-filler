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
import { canSearch } from '../model/search';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from './FirmProvider';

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
  return useMemo(() => {
    const records =
      canSearch(text) && result
        ? result.items.map((hit) => recordEntry(hit, copyOf(`firm.search.type.${hit.type}`)))
        : [];
    const local = [...pageEntries(me, copyOf), ...commandEntries(me, copyOf)];
    const entries = [...records, ...recentFirst(filterEntries(local, text), recents)];
    const groups = grouped(only ? entries.filter((e) => e.group === only) : entries);
    return { groups, flat: groups.flatMap((g) => g.entries) };
  }, [me, copyOf, text, result, recents, only]);
}
