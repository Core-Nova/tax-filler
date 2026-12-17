import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Api, ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import { chosenCase } from '../../questionnaire/model/stepMemory';

export type Load<T> =
  { status: 'loading' } | { status: 'error'; code: string } | { status: 'ready'; data: T };

export function codeOf(e: unknown): string {
  return e instanceof ApiError ? e.code : 'generic';
}

/**
 * Loads one screen's data for the current return: the one picked on Home, else the default jurisdiction's (created on first use), and
 * loads it again when the person comes back from another screen. Signed-out visitors go home.
 * [fixedCaseId] opens that case instead (PV20: the filed return a correction links to).
 */
export function useCaseData<T>(
  fetcher: (api: Api, caseId: string) => Promise<T>,
  refetchOnFocus: boolean,
  fixedCaseId?: string,
) {
  const { api, state } = useAuth();
  const router = useRouter();
  const userId = state.status === 'signedIn' ? state.me.id : undefined;
  const [load, setLoad] = useState<Load<T>>({ status: 'loading' });
  const caseId = useRef<string | undefined>(fixedCaseId);

  const reload = useCallback(
    async (silent = false) => {
      try {
        caseId.current ??= chosenCase(userId) ?? (await api.createCase()).id;
        setLoad({ status: 'ready', data: await fetcher(api, caseId.current) });
      } catch (e) {
        // a failed background refresh keeps what is on screen
        if (!silent) setLoad({ status: 'error', code: codeOf(e) });
      }
    },
    [api, fetcher, userId],
  );

  useEffect(() => {
    if (state.status === 'signedIn') void reload();
    else if (state.status === 'signedOut') router.replace('/');
  }, [state.status, reload, router]);

  useFocusEffect(
    useCallback(() => {
      if (refetchOnFocus && caseId.current) void reload(true);
    }, [refetchOnFocus, reload]),
  );

  return { load, caseId: caseId.current, reload };
}
