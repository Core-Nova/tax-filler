import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../providers';
import type { MyDelegations } from '../model/delegation';

export type DelegationsState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: MyDelegations };

/** My grants and open invitations; `reload` fetches them again (after an invitation or a revoke). */
export function useDelegations() {
  const { api } = useAuth();
  const [state, setState] = useState<DelegationsState>({ status: 'loading' });
  const reload = useCallback(() => {
    api
      .delegations()
      .then((data) => setState({ status: 'ready', data }))
      .catch(() => setState((prev) => (prev.status === 'ready' ? prev : { status: 'error' })));
  }, [api]);
  useEffect(reload, [reload]);
  return { state, reload };
}
