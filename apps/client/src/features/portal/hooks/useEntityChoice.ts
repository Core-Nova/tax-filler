import { useCallback, useEffect, useMemo, useState } from 'react';
import type { KeyValueStore } from '../../questionnaire/model/keyValueStore';
import {
  defaultEntityChoiceStore,
  loadRecentEntities,
  saveRecentEntities,
} from '../api/entityChoiceStore';
import { rememberEntity } from '../model/entities';

/**
 * AF27: the entities chosen in the portal header on this device, newest first. Read once from [store]; a choice is
 * kept at once in memory and written behind, so the next visit opens on the same entity.
 */
export function useEntityChoice(store?: KeyValueStore) {
  const kept = useMemo(() => store ?? defaultEntityChoiceStore(), [store]);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    void loadRecentEntities(kept).then((list) => {
      if (alive && list.length > 0) setRecent((now) => (now.length > 0 ? now : list));
    });
    return () => {
      alive = false;
    };
  }, [kept]);

  const choose = useCallback(
    (id: string) => {
      const next = rememberEntity(recent, id);
      setRecent(next);
      void saveRecentEntities(kept, next);
    },
    [kept, recent],
  );
  return { recent, choose };
}
