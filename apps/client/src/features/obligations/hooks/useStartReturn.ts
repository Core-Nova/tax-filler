import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { chooseCase } from '../../questionnaire';
import type { PackRef } from '../api/obligationQueries';

/** Starts the yearly return of the pack's country and year (or opens the one there is) and goes to its questions. */
export function useStartReturn(pack: PackRef) {
  const { api, state } = useAuth();
  const router = useRouter();
  const create = useApiMutation({
    mutationFn: () => api.createCase(pack.year, pack.country),
    invalidates: [queryKeys.cases.all, queryKeys.home.all],
  });
  const userId = state.status === 'signedIn' ? state.me.id : null;
  const start = useCallback(() => {
    create.mutate(undefined, {
      onSuccess: (created) => {
        if (userId) chooseCase(userId, created.id);
        router.push('/interview');
      },
    });
  }, [create, router, userId]);
  return { start, starting: create.isPending, failed: create.isError };
}
