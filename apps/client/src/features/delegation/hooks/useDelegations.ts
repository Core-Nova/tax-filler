import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useAuth } from '../../../providers';
import { delegationsQuery } from '../api/delegationQueries';
import type { MyDelegations } from '../model/delegation';

export type DelegationsState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: MyDelegations };

/** My grants and open invitations; `reload` fetches them again (after an invitation or a revoke). */
export function useDelegations() {
  const { api } = useAuth();
  const query = useQuery(delegationsQuery(api));
  const reload = useCallback(() => void query.refetch(), [query.refetch]);
  const state: DelegationsState = query.data
    ? { status: 'ready', data: query.data }
    : query.isError
      ? { status: 'error' }
      : { status: 'loading' };
  return { state, reload };
}
