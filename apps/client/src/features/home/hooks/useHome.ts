import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../providers';
import type { HomeData } from '../model/home';

export type HomeLoad =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; home: HomeData };

/** Loads the home view when the person is signed in and again whenever the screen comes back into focus. */
export function useHome(signedIn: boolean): HomeLoad {
  const { api } = useAuth();
  const [load, setLoad] = useState<HomeLoad>({ status: 'loading' });
  const reload = useCallback(() => {
    api
      .home()
      .then((home) => setLoad({ status: 'ready', home }))
      .catch(() => setLoad((prev) => (prev.status === 'ready' ? prev : { status: 'error' })));
  }, [api]);

  useEffect(() => {
    if (signedIn) reload();
  }, [signedIn, reload]);

  useFocusEffect(
    useCallback(() => {
      if (signedIn) reload();
    }, [signedIn, reload]),
  );
  return load;
}
