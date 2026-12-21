import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorCodeOf, fetchStep, isConflict } from '../api/interviewLoader';
import type { InterviewResponse } from '../../../interview/types';
import { useAuth } from '../../../providers';
import { atFor, redirectFor } from '../model/routing';
import { useAnswerSubmit } from './useAnswerSubmit';
import { useStepNavigation } from './useStepNavigation';
import { isCaseAccessLost } from '../model/caseAccess';
import { forgetCase, peekHandoff, putHandoff, takeHandoff } from '../model/stepMemory';

type Restore = (caseId: string, key: string | undefined) => Promise<void>;

export type Load = { status: 'loading' } | { status: 'error'; code: string } | { status: 'ready' };

/**
 * R09: the next question the server already sent (a hand-off) is on screen in the first render,
 * with no spinner frame; without one the screen starts loading.
 */
function useStepState(routeKey: string | undefined) {
  const [kept] = useState(() => peekHandoff(routeKey));
  const [load, setLoad] = useState<Load>({ status: kept ? 'ready' : 'loading' });
  const [data, setData] = useState<InterviewResponse | null>(kept ?? null);
  return { kept, load, setLoad, data, setData };
}

/**
 * The questionnaire screen's state for one address (/interview/<key>): loads the step the
 * server gives for it, redirects to the current question when the address is not reachable,
 * and moves to the next address after an answer. The server stays the only authority.
 */
export function useInterviewStep(routeKey: string | undefined) {
  const { api, state } = useAuth();
  const router = useRouter();
  const userId = state.status === 'signedIn' ? state.me.id : undefined;
  const { kept, load, setLoad, data, setData } = useStepState(routeKey);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const latest = useRef(0);
  const shownKey = useRef<string | undefined>(kept?.step.question?.key);
  const restoreRef = useRef<Restore>(async () => undefined);

  const fail = useCallback((e: unknown) => {
    const code = errorCodeOf(e);
    if (isCaseAccessLost(code)) forgetCase();
    setLoad({ status: 'error', code });
  }, []);

  const show = useCallback(
    (res: InterviewResponse) => {
      const to = redirectFor(res.step, routeKey);
      if (to) {
        putHandoff(res);
        router.replace(toHref(to));
        return;
      }
      shownKey.current = res.step.question?.key;
      setData(res);
      setBusy(false);
      setLoad({ status: 'ready' });
    },
    [routeKey, router],
  );

  const open = useCallback(async () => {
    if (!userId) return;
    const mine = ++latest.current;
    const handed = takeHandoff(routeKey);
    if (!handed) setLoad({ status: 'loading' });
    setServerError(undefined);
    try {
      const res = handed ?? (await fetchStep(api, userId, routeKey));
      if (mine !== latest.current) return;
      show(res);
      void restoreRef.current(res.case.id, res.step.question?.key);
    } catch (e) {
      if (mine === latest.current) fail(e);
    }
  }, [api, userId, routeKey, show, fail]);

  useEffect(() => {
    if (state.status === 'signedIn') void open();
    else if (state.status === 'signedOut') router.replace('/');
  }, [state.status, open, router]);

  /** Someone else changed the case: show what the server has now, with the message `code`. */
  const reloadAfterConflict = useCallback(
    async (caseId: string, code: string) => {
      try {
        show(await api.interview(caseId, atFor(routeKey)));
        setServerError(code);
      } catch (e2) {
        fail(e2);
      }
      setBusy(false);
    },
    [api, routeKey, show, fail],
  );

  const recover = useCallback(
    async (e: unknown, caseId: string) => {
      if (isConflict(e)) {
        await reloadAfterConflict(caseId, 'case_changed');
        return;
      }
      if (isCaseAccessLost(errorCodeOf(e))) fail(e);
      else setServerError(errorCodeOf(e));
      setBusy(false);
    },
    [reloadAfterConflict, fail],
  );

  const { go, ...navigate } = useStepNavigation({
    api,
    data,
    busy,
    routeKey,
    show,
    recover,
    setBusy,
    setServerError,
  });

  const answering = useAnswerSubmit({
    api,
    userId,
    data,
    busy,
    shownKey,
    setBusy,
    setServerError,
    go,
    recover,
    reload: open,
    reloadAfterConflict,
  });
  restoreRef.current = answering.restore;

  return {
    load,
    data,
    busy,
    serverError,
    reload: open,
    submit: answering.submit,
    ...navigate,
    saveState: answering.saveState,
    pendingValue: answering.pendingValue,
    retrySave: answering.retrySave,
  };
}
