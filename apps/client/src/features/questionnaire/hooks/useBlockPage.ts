import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useEffect, useRef, useState } from 'react';
import { backTarget } from '../../../interview/logic';
import type { AnswerValue, InterviewResponse } from '../../../interview/types';
import { useAuth } from '../../../providers';
import { useConsentLagRetry } from '../../account';
import { errorCodeOf, fetchBlockStep, isConflict } from '../api/interviewLoader';
import { isSameBlock } from '../model/blockPage';
import { atFor, interviewPath, pathOf, redirectFor } from '../model/routing';
import { isCaseAccessLost } from '../model/caseAccess';
import { forgetCase, putHandoff, takeHandoff } from '../model/stepMemory';
import type { Load } from './useInterviewStep';

/** A handed-over step can be shown here when it carries the page, or when no question is left. */
function usable(res: InterviewResponse | undefined): InterviewResponse | undefined {
  return res && (res.step.page || !res.step.question) ? res : undefined;
}

function without(errors: Record<string, string>, key: string): Record<string, string> {
  return Object.fromEntries(Object.entries(errors).filter(([k]) => k !== key));
}

/**
 * Next and Back between blocks. Next waits for the saves in flight, then asks the server where
 * the interview stands; Back asks for the question before this block's first one.
 */
function useBlockNavigation(
  dataRef: React.RefObject<InterviewResponse | null>,
  queue: React.RefObject<Promise<void>>,
  commit: (res: InterviewResponse) => void,
) {
  const { api } = useAuth();
  const router = useRouter();
  const [pageError, setPageError] = useState<string | undefined>(undefined);
  const [navigating, setNavigating] = useState(false);

  const next = useCallback(async () => {
    if (!dataRef.current || navigating) return;
    setNavigating(true);
    setPageError(undefined);
    try {
      await queue.current;
      const cur = dataRef.current;
      if (!cur) return;
      const res = await api.interview(cur.case.id, undefined, 'block');
      if (isSameBlock(res.step, cur.step.page?.block)) {
        commit(res);
        return;
      }
      putHandoff(res);
      router.push(toHref(pathOf(res.step)));
    } catch (e) {
      setPageError(errorCodeOf(e));
    } finally {
      setNavigating(false);
    }
  }, [api, navigating, commit, router, dataRef, queue]);

  /** Back to the previous block: the server names the question before this block's first one. */
  const back = useCallback(async () => {
    const cur = dataRef.current;
    const first = cur?.step.page?.questions[0];
    if (!cur || !first || navigating) return;
    setNavigating(true);
    setPageError(undefined);
    try {
      const at = backTarget((await api.interview(cur.case.id, first.key, 'block')).step);
      if (at) router.push(toHref(interviewPath(at)));
    } catch (e) {
      setPageError(errorCodeOf(e));
    } finally {
      setNavigating(false);
    }
  }, [api, navigating, router, dataRef]);

  return { pageError, navigating, next, back };
}

/**
 * State of the desktop block page behind /interview/<key>: the page of the block that holds the
 * key, every answer posted at once with the newest case version (one request at a time, so a
 * quick second answer never carries a stale version), and Next / Back between blocks.
 * The server stays the only authority; the page re-renders from each response.
 */
export function useBlockPage(routeKey: string | undefined) {
  const { api, state } = useAuth();
  const retryLag = useConsentLagRetry();
  const router = useRouter();
  const userId = state.status === 'signedIn' ? state.me.id : undefined;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [data, setData] = useState<InterviewResponse | null>(null);
  const [busyKeys, setBusyKeys] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dataRef = useRef<InterviewResponse | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(0);

  const commit = useCallback((res: InterviewResponse) => {
    dataRef.current = res;
    setData(res);
    setLoad({ status: 'ready' });
  }, []);

  const fail = useCallback((e: unknown) => {
    const code = errorCodeOf(e);
    if (isCaseAccessLost(code)) forgetCase();
    setLoad({ status: 'error', code });
  }, []);

  const open = useCallback(async () => {
    if (!userId) return;
    const mine = ++latest.current;
    setLoad({ status: 'loading' });
    setErrors({});
    try {
      const res = usable(takeHandoff(routeKey)) ?? (await fetchBlockStep(api, userId, routeKey));
      if (mine !== latest.current) return;
      const to = redirectFor(res.step, routeKey);
      if (to) {
        putHandoff(res);
        router.replace(toHref(to));
        return;
      }
      commit(res);
    } catch (e) {
      if (mine === latest.current) fail(e);
    }
  }, [api, userId, routeKey, router, commit, fail]);

  useEffect(() => {
    if (state.status === 'signedIn') void open();
    else if (state.status === 'signedOut') router.replace('/');
  }, [state.status, open, router]);

  /** A 409 reloads the page from the server; the field that was being saved says why. */
  const recover = useCallback(
    async (e: unknown, key: string, caseId: string) => {
      if (isConflict(e)) {
        try {
          commit(await api.interview(caseId, atFor(routeKey), 'block'));
          setErrors((prev) => ({ ...prev, [key]: 'case_changed' }));
        } catch (e2) {
          fail(e2);
        }
      } else if (isCaseAccessLost(errorCodeOf(e))) fail(e);
      else setErrors((prev) => ({ ...prev, [key]: errorCodeOf(e) }));
    },
    [api, routeKey, commit, fail],
  );

  const save = useCallback(
    async (key: string, value: AnswerValue) => {
      const cur = dataRef.current;
      if (!cur) return;
      setBusyKeys((prev) => [...prev, key]);
      setErrors((prev) => without(prev, key));
      try {
        let res = await retryLag(() =>
          api.putAnswer(cur.case.id, key, value, cur.case.version, 'block'),
        );
        // the last answer of a block makes the server's next question one of the next block: the
        // page stays until the user presses Next, so ask for the block of the answered question
        if (!isSameBlock(res.step, cur.step.page?.block)) {
          res = await api.interview(cur.case.id, key, 'block');
        }
        commit(res);
      } catch (e) {
        await recover(e, key, cur.case.id);
      } finally {
        setBusyKeys((prev) => prev.filter((k, i) => i !== prev.indexOf(key)));
      }
    },
    [api, commit, recover, retryLag],
  );

  /** Posts one answer now; calls run one after another and each reads the newest case version. */
  const answer = useCallback(
    (key: string, value: AnswerValue) => {
      queue.current = queue.current.then(() => save(key, value));
    },
    [save],
  );

  const nav = useBlockNavigation(dataRef, queue, commit);

  return { load, data, busyKeys, errors, reload: open, answer, ...nav };
}
