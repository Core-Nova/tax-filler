import { type ReactNode, useState } from 'react';
import type { Question, Step } from '../../../interview/types';
import { useReviewPeek } from '../hooks/useReviewPeek';
import { blockOfQuestion, finishedBlock, showsSectionBreak } from '../model/sections';
import { markSectionSeen, sectionSeen } from '../model/stepMemory';
import { SectionBreakScreen } from './SectionBreakScreen';

/**
 * Shows the break screen before the first question of a block once something is done, then the
 * question itself. The review is only read while the break is on screen.
 */
export function SectionBreakGate({
  step,
  question,
  caseId,
  currency,
  children,
}: {
  step: Step;
  question: Question;
  caseId: string;
  currency: string;
  children: ReactNode;
}) {
  const [, setCleared] = useState('');
  const show = showsSectionBreak(step, question, sectionSeen);
  const peek = useReviewPeek(show ? caseId : undefined);
  const finished = finishedBlock(step, question);
  if (!show || !finished) return <>{children}</>;
  return (
    <SectionBreakScreen
      finished={finished}
      next={blockOfQuestion(step, question)}
      peek={peek}
      currency={currency}
      onContinue={() => {
        markSectionSeen(question.key);
        setCleared(question.key);
      }}
    />
  );
}
