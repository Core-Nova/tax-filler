import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback } from 'react';
import type { Api } from '../../../api/client';
import { backTarget } from '../../../interview/logic';
import type { InterviewResponse } from '../../../interview/types';
import { pathOf, redirectFor } from '../model/routing';
import { putHandoff } from '../model/stepMemory';

export interface StepNavigationDeps {
  api: Api;
  data: InterviewResponse | null;
  busy: boolean;
  routeKey: string | undefined;
  show: (res: InterviewResponse) => void;
  recover: (e: unknown, caseId: string) => Promise<void>;
  setBusy: (busy: boolean) => void;
  setServerError: (code: string | undefined) => void;
}

/** Moving between question addresses: forward to a fresh step, and Back (server-driven). */
export function useStepNavigation(d: StepNavigationDeps) {
  const { api, data, busy, routeKey, show, recover, setBusy, setServerError } = d;
  const router = useRouter();

  /** Moves to the screen of a fresh step; stays and refreshes when it is this very screen. */
  const go = useCallback(
    (res: InterviewResponse) => {
      if (redirectFor(res.step, routeKey) === null) {
        show(res);
        return;
      }
      putHandoff(res);
      router.push(toHref(pathOf(res.step)));
    },
    [routeKey, router, show],
  );

  /** Opens an answered question by key (the server's `?at=`), so it also works after a reload. */
  const goTo = useCallback(
    async (at: string | undefined) => {
      if (!data || !at || busy) return;
      setBusy(true);
      setServerError(undefined);
      try {
        go(await api.interview(data.case.id, at));
      } catch (e) {
        await recover(e, data.case.id);
      }
    },
    [api, data, busy, go, recover, setBusy, setServerError],
  );

  /** Back is server-driven: ask for the previous question. */
  const goBack = useCallback(() => goTo(data ? backTarget(data.step) : undefined), [data, goTo]);

  return { go, goBack, goTo };
}
