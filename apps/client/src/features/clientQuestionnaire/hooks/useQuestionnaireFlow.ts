import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { AnswerValue } from '../../../interview/types';
import { useAuth } from '../../../providers';
import { usePortal } from '../../portal';
import { HttpQuestionnaireApi, type QuestionnaireApi } from '../api/questionnaireApi';
import {
  LOCKED,
  NOT_STARTED,
  lockReasonOf,
  type LockReason,
  type QuestionnaireInterview,
} from '../model/questionnaire';

/** Where her questionnaire is: not started, a question, or locked (with why); loading and failure besides. */
export type Phase =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'intro' }
  | { kind: 'locked'; reason: LockReason }
  | { kind: 'question'; data: QuestionnaireInterview };

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');

/** The questionnaire API for the portal's chosen client group, over the app's request layer. */
export function useHttpQuestionnaireApi(): QuestionnaireApi {
  const { api } = useAuth();
  const { client } = usePortal();
  return useMemo(() => new HttpQuestionnaireApi(api, client), [api, client]);
}

/**
 * Her questionnaire, section by section: the progress decides the first screen (start, locked) and the interview gives
 * the question to show. Opening it again continues at the current question (the server keeps the answers); `at` opens
 * one question to change it. An answer refused because the return went for approval turns the screen locked.
 */
export function useQuestionnaireFlow(api: QuestionnaireApi, at?: string) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const [startError, setStartError] = useState<string | undefined>(undefined);
  const generation = useRef(0);

  const show = useCallback(
    async (target?: string) => {
      const mine = ++generation.current;
      try {
        const data = await api.interview(target);
        if (mine === generation.current) setPhase({ kind: 'question', data });
      } catch {
        if (mine === generation.current) setPhase({ kind: 'error' });
      }
    },
    [api],
  );

  const load = useCallback(async () => {
    const mine = ++generation.current;
    setPhase({ kind: 'loading' });
    try {
      const progress = await api.progress();
      if (mine !== generation.current) return;
      if (progress.locked) setPhase({ kind: 'locked', reason: lockReasonOf(progress.lockReason) });
      else await show(at);
    } catch (e) {
      if (mine === generation.current)
        setPhase(codeOf(e) === NOT_STARTED ? { kind: 'intro' } : { kind: 'error' });
    }
  }, [api, at, show]);

  useEffect(() => {
    void load();
    return () => {
      generation.current += 1;
    };
  }, [load]);

  const start = useCallback(
    async (year: number, country?: string) => {
      setBusy(true);
      setStartError(undefined);
      try {
        await api.start(year, country);
        await load();
      } catch (e) {
        setStartError(codeOf(e));
      } finally {
        setBusy(false);
      }
    },
    [api, load],
  );

  const answer = useCallback(
    async (data: QuestionnaireInterview, value: AnswerValue) => {
      const key = data.step.question?.key;
      if (!key) return;
      setBusy(true);
      setServerError(undefined);
      try {
        setPhase({ kind: 'question', data: await api.answer(key, value, data.case.version) });
      } catch (e) {
        if (e instanceof ApiError && e.code === LOCKED) {
          setPhase({ kind: 'locked', reason: lockReasonOf(e.details.reason) });
        } else if (codeOf(e) === 'case_changed') {
          await show(key);
        } else {
          setServerError(codeOf(e));
        }
      } finally {
        setBusy(false);
      }
    },
    [api, show],
  );

  return { phase, busy, serverError, startError, start, answer, show, reload: load };
}
