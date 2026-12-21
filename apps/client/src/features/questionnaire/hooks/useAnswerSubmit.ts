import { useCallback } from 'react';
import type { RefObject } from 'react';
import { ApiError, type Api } from '../../../api/client';
import type { AnswerValue, InterviewResponse } from '../../../interview/types';
import { useConsentLagRetry } from '../../account';
import { isRetryable } from '../model/answerQueue';
import { useOfflineSave } from './useOfflineSave';

export interface AnswerSubmitDeps {
  api: Api;
  userId: string | undefined;
  data: InterviewResponse | null;
  busy: boolean;
  /** Key of the question on screen (a ref, so a fast replay never sees a stale one). */
  shownKey: RefObject<string | undefined>;
  setBusy: (busy: boolean) => void;
  setServerError: (code: string | undefined) => void;
  /** Moves to the screen of a fresh step. */
  go: (res: InterviewResponse) => void;
  recover: (e: unknown, caseId: string) => Promise<void>;
  reload: () => Promise<void>;
  reloadAfterConflict: (caseId: string, code: string) => Promise<void>;
}

/**
 * Saving the answer of the question on screen. When the device is offline or the call times
 * out, the person stays on the question (the server picks the next one, so the client cannot),
 * the answer is queued on the device, and the screen moves on once a retry succeeds.
 */
export function useAnswerSubmit(d: AnswerSubmitDeps) {
  const { api, userId, data, busy, go, recover, setBusy, setServerError } = d;
  const retryLag = useConsentLagRetry();
  const offline = useOfflineSave(api, userId, {
    onSaved: (key, res) => (key === d.shownKey.current ? go(res) : void d.reload()),
    onConflict: (caseId) => void d.reloadAfterConflict(caseId, 'case_changed_queued'),
    onRejected: (code) => setServerError(code),
  });

  /** The offline queue is full: the answer was not kept, so the person sees the "no connection" message. */
  const refuse = useCallback(
    async (caseId: string) => {
      offline.stop();
      await recover(new ApiError(0, 'network'), caseId);
    },
    [offline, recover],
  );

  const submit = useCallback(
    async (value: AnswerValue) => {
      const shown = data?.step.question;
      if (!data || !shown || !userId || busy) return;
      setBusy(true);
      setServerError(undefined);
      offline.begin();
      const item = {
        userId,
        caseId: data.case.id,
        key: shown.key,
        value,
        version: data.case.version,
      };
      try {
        if (await offline.hasWaitingOthers(item.caseId, item.key)) {
          // an earlier answer is still waiting: keep the order
          if (await offline.park(item)) await offline.retry();
          else await refuse(item.caseId);
          setBusy(false);
          return;
        }
        const res = await retryLag(() => api.putAnswer(item.caseId, item.key, value, item.version));
        await offline.saved(item.caseId, item.key);
        go(res);
      } catch (e) {
        if (!isRetryable(e)) {
          offline.stop();
          await recover(e, item.caseId);
          return;
        }
        if (!(await offline.park(item))) await refuse(item.caseId);
        setBusy(false);
      }
    },
    [api, data, userId, busy, go, recover, refuse, offline, retryLag, setBusy, setServerError],
  );

  return {
    submit,
    restore: offline.restore,
    saveState: offline.status,
    pendingValue: offline.pendingValue,
    retrySave: offline.retry,
  };
}
