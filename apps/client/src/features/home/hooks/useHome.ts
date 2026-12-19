import { useQuery } from '@tanstack/react-query';
import { useRefetchOnScreenFocus } from '../../../api/query/useRefetchOnScreenFocus';
import { useAuth } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { homeQuery } from '../api/homeQueries';
import { homeFromGraphql } from '../model/homeGraphql';
import type { HomeData } from '../model/home';
import { useHomeScreen } from './useHomeScreen';

export type HomeLoad =
  | { status: 'loading' }
  /** `retry` asks again; the screen says so and keeps Continue and Documents (Q09). */
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; home: HomeData };

/**
 * The home view when the person is signed in; asked again whenever the screen comes back into focus. A failed
 * repeat keeps the view already shown. With flag `bff.graphql` on it is read through GraphQL (GQ04), which gives the
 * same view and the same three states; a refused `home` part is the error state, as a failed REST read is.
 */
export function useHome(signedIn: boolean): HomeLoad {
  const graphql = useFlag('bff.graphql');
  const rest = useRestHome(signedIn && !graphql);
  const viaGraphql = useGraphqlHome(signedIn && graphql);
  return graphql ? viaGraphql : rest;
}

function useRestHome(enabled: boolean): HomeLoad {
  const { api } = useAuth();
  const query = useQuery({ ...homeQuery(api), enabled });
  useRefetchOnScreenFocus(query.refetch, enabled);
  if (query.data) return { status: 'ready', home: query.data };
  return query.isError
    ? { status: 'error', retry: () => void query.refetch() }
    : { status: 'loading' };
}

function useGraphqlHome(enabled: boolean): HomeLoad {
  const read = useHomeScreen(enabled);
  useRefetchOnScreenFocus(read.refresh, enabled);
  const home = homeFromGraphql(read.data);
  if (home) return { status: 'ready', home };
  const answered = read.data !== undefined || read.error !== undefined;
  return answered ? { status: 'error', retry: read.refresh } : { status: 'loading' };
}
