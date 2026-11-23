import { backTarget } from '../../../interview/logic';
import type { Outcome, Step } from '../../../interview/types';
import {
  GenericStopScreen,
  HandoffScreen,
  NoReturnScreen,
  NotCoveredScreen,
  type StopScreenProps,
} from './StopScreens';

/** The key "Change my answer" opens: the question that decided the outcome, else the one before. */
export function changeTarget(step: Pick<Step, 'previous' | 'outcomeQuestion'>): string | undefined {
  return step.outcomeQuestion ? step.outcomeQuestion : backTarget(step);
}

/**
 * End of the interview with a message instead of more questions ("you do not need to file").
 * The title and text come from the server's outcome; its `reason` picks one of four screens
 * (noReturn, notCovered, handoff, and a generic one for anything else). The client only draws them and
 * never decides which outcome applies. "Change my answer" opens the deciding question.
 */
export function OutcomeScreen({
  step,
  outcome,
  onChangeAnswer,
  onHome,
  onFindAccountant,
  onNotifyMe,
}: {
  step: Pick<Step, 'previous' | 'outcomeQuestion'>;
  outcome: Outcome;
  /** Called with the key to open (`/interview/<key>`, the server's `?at=`). */
  onChangeAnswer: (key: string) => void;
  onHome: () => void;
  onFindAccountant?: () => void;
  onNotifyMe?: () => void;
}) {
  const target = changeTarget(step);
  const props: StopScreenProps = {
    outcome,
    onHome,
    onChangeAnswer: target === undefined ? undefined : () => onChangeAnswer(target),
    onFindAccountant,
    onNotifyMe,
  };
  switch (outcome.reason) {
    case 'noReturn':
      return <NoReturnScreen {...props} />;
    case 'notCovered':
      return <NotCoveredScreen {...props} />;
    case 'handoff':
      return <HandoffScreen {...props} />;
    default:
      return <GenericStopScreen {...props} />;
  }
}
