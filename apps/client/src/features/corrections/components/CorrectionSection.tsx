import type { Case } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';
import { useI18n } from '../../../providers';
import { useCorrection } from '../hooks/useCorrection';
import { panelOf } from '../model/correction';
import { CorrectionPanel } from './CorrectionPanel';

/**
 * The correction panel of a return with its data and actions (PV20), for the review screen. A started correction
 * becomes the return of the year, so [onStarted] opens the questions; [onOpenOriginal] shows the filed return.
 */
export function CorrectionSection({
  api,
  theCase,
  hasPreparation,
  onStarted,
  onChanged,
  onContinue,
  onOpenOriginal,
}: {
  api: Api;
  theCase: Case;
  hasPreparation: boolean;
  onStarted: (correction: Case) => void;
  onChanged: () => void;
  onContinue: () => void;
  onOpenOriginal: (caseId: string) => void;
}) {
  const { errorText } = useI18n();
  const { state, busy, errorCode, start, mark } = useCorrection(api, theCase, onStarted, onChanged);
  return (
    <CorrectionPanel
      model={panelOf(theCase, state, hasPreparation)}
      busy={busy}
      error={errorCode ? errorText(errorCode) : undefined}
      onMarkFiled={() => void mark()}
      onStart={() => void start()}
      onContinue={onContinue}
      onOpenOriginal={onOpenOriginal}
    />
  );
}
