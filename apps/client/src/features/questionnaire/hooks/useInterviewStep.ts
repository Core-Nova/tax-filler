import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorCodeOf, fetchStep, isConflict } from '../api/interviewLoader';
import { backTarget } from '../../../interview/logic';
import type { AnswerValue, InterviewResponse } from '../../../interview/types';
import { useAuth } from '../../../providers';
import { atFor, pathOf, redirectFor } from '../model/routing';
import { forgetCase, putHandoff, takeHandoff } from '../model/stepMemory';

export type Load = { status: 'loading' } | { status: 'error'; code: string } | { status: 'ready' };

/**
 * The questionnaire screen's state for one address (/interview/<key>): loads the step the
 * server gives for it, redirects to the current question when the address is not reachable,
 * and moves to the next address after an answer. The server stays the only authority.
 */
export function useInterviewStep(routeKey: string | undefined) {
  const { api, state } = useAuth();
  const router = useRouter();
  const userId = state.status === 'signedIn' ? state.me.id : undefined;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [data, setData] = useState<InterviewResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const latest = useRef(0);

  const fail = useCallback((e: unknown) => {
    const code = errorCodeOf(e);
    if (code === 'case_not_found') forgetCase();
    setLoad({ status: 'error', code });
  }, []);

  const show = useCallback(
    (res: InterviewResponse) => {
      const to = redirectFor(res.step, routeKey);
      if (to) {
        putHandoff(res);
        router.replace(to as Href);
        return;
      }
      setData(res);
      setBusy(false);
      setLoad({ status: 'ready' });
    },
    [routeKey, router],
  );

  const open = useCallback(async () => {
    if (!userId) return;
    const mine = ++latest.current;
    setLoad({ status: 'loading' });
    setServerError(undefined);
    try {
      const res = takeHandoff(routeKey) ?? (await fetchStep(api, userId, routeKey));
      if (mine === latest.current) show(res);
    } catch (e) {
      if (mine === latest.current) fail(e);
    }
  }, [api, userId, routeKey, show, fail]);

  useEffect(() => {
    if (state.status === 'signedIn') void open();
    else if (state.status === 'signedOut') router.replace('/');
  }, [state.status, open, router]);

  const recover = useCallback(
    async (e: unknown, caseId: string) => {
      if (isConflict(e)) {
        // someone else changed the case: show what the server has now
        try {
          show(await api.interview(caseId, atFor(routeKey)));
          setServerError('case_changed');
        } catch (e2) {
          fail(e2);
        }
      } else if (errorCodeOf(e) === 'case_not_found') fail(e);
      else setServerError(errorCodeOf(e));
      setBusy(false);
    },
    [api, routeKey, show, fail],
  );

  /** Moves to the screen of a fresh step; stays and refreshes when it is this very screen. */
  const go = useCallback(
    (res: InterviewResponse) => {
      if (redirectFor(res.step, routeKey) === null) {
        show(res);
        return;
      }
      putHandoff(res);
      router.push(pathOf(res.step) as Href);
    },
    [routeKey, router, show],
  );

  const submit = useCallback(
    async (value: AnswerValue) => {
      const shown = data?.step.question;
      if (!data || !shown || busy) return;
      setBusy(true);
      setServerError(undefined);
      try {
        const res = await api.putAnswer(data.case.id, shown.key, value, data.case.version);
        go(res);
      } catch (e) {
        await recover(e, data.case.id);
      }
    },
    [api, data, busy, go, recover],
  );

  /** Back is server-driven: ask for the previous question, so it also works after a reload. */
  const goBack = useCallback(async () => {
    const at = data ? backTarget(data.step) : undefined;
    if (!data || !at || busy) return;
    setBusy(true);
    setServerError(undefined);
    try {
      const res = await api.interview(data.case.id, at);
      go(res);
    } catch (e) {
      await recover(e, data.case.id);
    }
  }, [api, data, busy, go, recover]);

  return { load, data, busy, serverError, reload: open, submit, goBack };
}
