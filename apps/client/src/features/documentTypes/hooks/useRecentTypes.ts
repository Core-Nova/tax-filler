import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { useCallback, useEffect, useState } from 'react';
import { usePlatform } from '../../../platform';
import { useAuth } from '../../../providers';
import type { TypesAudience } from '../api/documentTypeQueries';
import { loadRecentTypes, saveRecentTypes } from '../api/recentTypesStore';
import { recentTypesKey, rememberType } from '../model/recentTypes';

/** The types this person or member used last: on a phone kept in the keystore, on the web until the page is reloaded. */
export function useRecentTypes(audience: TypesAudience) {
  const { state } = useAuth();
  const key = recentTypesKey(audience, state.status === 'signedIn' ? state.me.id : '');
  const { secureStorage: store } = usePlatform();
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    void loadRecentTypes(store, key).then((list) => {
      if (live) setRecent(list);
    });
    return () => {
      live = false;
    };
  }, [store, key]);

  const remember = useCallback(
    (type: DocumentTypeInfo) => {
      const next = rememberType(recent, type);
      setRecent(next);
      void saveRecentTypes(store, key, next);
    },
    [recent, store, key],
  );
  return { recent, remember };
}
