import { useCallback, useEffect, useMemo } from 'react';
import type { Step } from '../../../interview/types';
import { useI18n } from '../../../providers';
import { type StageEntry, stageEntries } from '../model/frameLayout';
import { provisionalAmount } from '../model/reliefs';
import { blockEntryOf, rememberBlockEntry } from '../model/stepMemory';
import { useReviewPeek } from './useReviewPeek';

/**
 * What the stage list and the side panel need, from data the screen already has: the blocks of
 * the step, the question in view (to remember where its stage starts) and one read of the review
 * for the running amount, read again after each answer.
 */
export function useFrameSide(
  step: Step,
  caseId: string | undefined,
  inView: { block: string; key: string } | undefined,
  active: boolean,
  goToQuestion: ((key: string) => void) | undefined,
) {
  const { lang } = useI18n();
  const block = inView?.block;
  const key = inView?.key;
  useEffect(() => {
    if (caseId && block && key) rememberBlockEntry(caseId, block, key);
  }, [caseId, block, key]);

  const peek = useReviewPeek(active ? caseId : undefined, step.progress.answered);
  const estimate = peek.status === 'ready' ? provisionalAmount(peek.review) : null;
  const entries = useMemo(
    () =>
      stageEntries(step, lang, (b) =>
        caseId && goToQuestion ? blockEntryOf(caseId, b) : undefined,
      ),
    [step, lang, caseId, goToQuestion],
  );
  const open = useCallback(
    (entry: StageEntry) => {
      if (entry.openAt) goToQuestion?.(entry.openAt);
    },
    [goToQuestion],
  );
  return { entries, estimate, open, loaded: peek.status !== 'loading' && peek.status !== 'idle' };
}
