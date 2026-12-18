import { useCallback, useEffect, useRef, useState } from 'react';
import type { Api } from '../../../api/client';
import type { AnswerValue, InterviewResponse } from '../../../interview/types';
import { getAnswerQueue } from '../api/answerQueueInstance';
import { subscribeOnline } from '../api/connectivity';
import { QueueFullError, type FlushResult, type PendingAnswer } from '../model/answerQueue';
import { RETRY_EVERY_MS, SAVED_VISIBLE_MS, type SaveState } from '../model/saveStatus';

export interface OfflineSaveHandlers {
  /** A queued answer went through; `response` is the server's next step. */
  onSaved: (key: string, response: InterviewResponse) => void;
  /** The case changed elsewhere; the queued answers were dropped. */
  onConflict: (caseId: string) => void;
  /** The server refused a queued answer (problem code only). */
  onRejected: (code: string) => void;
}

/**
 * Keeps an answer that could not be sent: the answer stays on screen, is stored on the device,
 * and is sent again when the connection returns, every 15 seconds, or on "Retry".
 * Replaying never moves the person on its own: the server decides the next question, so
 * [OfflineSaveHandlers.onSaved] does that once the server has answered.
 */
export function useOfflineSave(
  api: Api,
  userId: string | undefined,
  handlers: OfflineSaveHandlers,
) {
  const [status, setStatus] = useState<SaveState>('idle');
  const [pending, setPending] = useState<PendingAnswer | null>(null);
  const latest = useRef(handlers);
  latest.current = handlers;
  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(savedTimer.current), []);

  const markSaved = useCallback(() => {
    clearTimeout(savedTimer.current);
    setPending(null);
    setStatus('saved');
    savedTimer.current = setTimeout(() => setStatus('idle'), SAVED_VISIBLE_MS);
  }, []);

  const applyFlush = useCallback(
    (r: FlushResult) => {
      if (r.conflictCaseId) {
        setPending(null);
        setStatus('idle');
        latest.current.onConflict(r.conflictCaseId);
        return;
      }
      if (r.stillQueued > 0) setStatus('queued');
      else if (r.last) {
        markSaved();
        latest.current.onSaved(r.last.key, r.last.response);
      } else {
        setPending(null);
        setStatus('idle');
      }
      if (r.rejectedCode) latest.current.onRejected(r.rejectedCode);
    },
    [markSaved],
  );

  const flush = useCallback(
    async (manual = false) => {
      if (!userId) return;
      if (manual) setStatus('saving');
      const done = await getAnswerQueue().flush(
        (item) => api.putAnswer(item.caseId, item.key, item.value, item.version),
        userId,
      );
      applyFlush(done);
    },
    [api, userId, applyFlush],
  );

  /** Stores the answer on the device and waits for the connection; false when the queue is full. */
  const park = useCallback(async (item: PendingAnswer): Promise<boolean> => {
    try {
      await getAnswerQueue().enqueue(item);
    } catch (e) {
      if (e instanceof QueueFullError) return false;
      throw e;
    }
    setPending(item);
    setStatus('queued');
    return true;
  }, []);

  /** Answers of this person that wait for an earlier one: sending directly would break the order. */
  const hasWaitingOthers = useCallback(
    async (caseId: string, key: string): Promise<boolean> => {
      if (!userId) return false;
      const items = await getAnswerQueue().pendingFor(userId, caseId);
      return items.some((p) => p.key !== key);
    },
    [userId],
  );

  /** After a direct save went through: forget a queued older answer to the same question. */
  const saved = useCallback(
    async (caseId: string, key: string) => {
      await getAnswerQueue().discard(caseId, key);
      markSaved();
    },
    [markSaved],
  );

  /** On opening a case: pick up what a closed app left behind and send it. */
  const restore = useCallback(
    async (caseId: string, shownKey: string | undefined) => {
      if (!userId) return;
      const items = await getAnswerQueue().pendingFor(userId, caseId);
      if (items.length === 0) return;
      setPending(items.find((p) => p.key === shownKey) ?? null);
      setStatus('queued');
      await flush();
    },
    [userId, flush],
  );

  const waiting = status === 'queued';
  useEffect(() => {
    if (!waiting) return undefined;
    const off = subscribeOnline(() => void flush());
    const timer = setInterval(() => void flush(), RETRY_EVERY_MS);
    return () => {
      off();
      clearInterval(timer);
    };
  }, [waiting, flush]);

  const begin = useCallback(() => {
    clearTimeout(savedTimer.current);
    setStatus('saving');
  }, []);
  const stop = useCallback(() => setStatus('idle'), []);
  const retry = useCallback(() => flush(true), [flush]);
  const pendingValue: AnswerValue | undefined = pending?.value;

  return { status, pendingValue, begin, stop, saved, park, hasWaitingOthers, restore, retry };
}
