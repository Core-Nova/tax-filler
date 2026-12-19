import { useQuery } from '@tanstack/react-query';
import { useRefetchOnScreenFocus } from '../../../api/query/useRefetchOnScreenFocus';
import { useAuth } from '../../../providers';
import { homeQuery } from '../api/homeQueries';
import type { HomeData } from '../model/home';

export type HomeLoad =
  | { status: 'loading' }
  /** `retry` asks again; the screen says so and keeps Continue and Documents (Q09). */
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; home: HomeData };

/**
 * The home view when the person is signed in; asked again whenever the screen comes back into focus. A failed
 * repeat keeps the view already shown.
 */
export function useHome(signedIn: boolean): HomeLoad {
  const { api } = useAuth();
  const query = useQuery({ ...homeQuery(api), enabled: signedIn });
  useRefetchOnScreenFocus(query.refetch, signedIn);
  if (query.data) return { status: 'ready', home: query.data };
  return query.isError
    ? { status: 'error', retry: () => void query.refetch() }
    : { status: 'loading' };
}
