import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { type PackRef, appliesQuery, draftQuery } from '../api/advanceTaxQueries';
import { type AdvanceTaxDraft, EMPTY_DRAFT, hasIncome } from '../model/draft';

/** What the person typed and the way to change it; in memory only (`draftQuery`). */
export function useDraft(pack: PackRef): {
  draft: AdvanceTaxDraft;
  /** Changes the draft as it is now, not as it was at an earlier render. */
  change: (next: (draft: AdvanceTaxDraft) => AdvanceTaxDraft) => void;
  startOver: () => void;
} {
  const queries = useQueryClient();
  // the observer keeps the entry for as long as the app is open; the text fields read the cache itself, because an observer hears
  // of a change a tick later and the caret of a field would jump to its end
  useQuery(draftQuery(pack));
  const cache = queries.getQueryCache();
  const subscribe = useCallback((heard: () => void) => cache.subscribe(heard), [cache]);
  const draft = useSyncExternalStore(
    subscribe,
    () => queries.getQueryData(draftQuery(pack).queryKey) ?? EMPTY_DRAFT,
  );
  const change = useCallback(
    (next: (draft: AdvanceTaxDraft) => AdvanceTaxDraft) => {
      const { queryKey } = draftQuery(pack);
      const changed = next(queries.getQueryData(queryKey) ?? EMPTY_DRAFT);
      queries.setQueryData(queryKey, changed);
      if (hasIncome(changed)) queries.setQueryData(appliesQuery().queryKey, true);
    },
    [queries, pack],
  );
  const startOver = useCallback(() => {
    queries.setQueryData(draftQuery(pack).queryKey, EMPTY_DRAFT);
  }, [queries, pack]);
  return { draft, change, startOver };
}
