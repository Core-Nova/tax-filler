import type { Case, CorrectionState } from '@taxfiller/api-types';

/** What the correction panel shows for one case (PV20). Pure: decided from the case and the server's state. */
export type CorrectionPanelModel =
  | { kind: 'none' }
  /** A prepared or approved return the person may mark as filed once they filed it with the NRA. */
  | { kind: 'markFiled' }
  /** A filed return: start a correction, or continue the open one. */
  | {
      kind: 'filed';
      action: 'start' | 'continue' | 'none';
      notice: boolean;
      window: CorrectionState['window'];
    }
  /** A corrective return: a banner linking the return it corrects. */
  | {
      kind: 'corrective';
      originalCaseId: string;
      originalVersion: number | null;
      notice: boolean;
      window: CorrectionState['window'];
    };

const MARKABLE: readonly Case['status'][] = ['prepared', 'approved'];

/** True when the panel needs the server's correction state (a filed or a corrective return). */
export function needsState(theCase: Pick<Case, 'status' | 'kind'>): boolean {
  return theCase.status === 'filed' || theCase.kind === 'corrective';
}

/**
 * The panel for [theCase]. A corrective case shows its banner whatever its status; a filed one its actions once the
 * state has loaded ([state] null while loading or when it failed: the actions wait, nothing is guessed).
 */
export function panelOf(
  theCase: Pick<Case, 'status' | 'kind' | 'originalCaseId' | 'originalVersion'>,
  state: CorrectionState | null,
  hasPreparation: boolean,
): CorrectionPanelModel {
  if (theCase.kind === 'corrective' && theCase.originalCaseId) {
    return {
      kind: 'corrective',
      originalCaseId: theCase.originalCaseId,
      originalVersion: theCase.originalVersion ?? null,
      notice: state?.noticeRequired ?? true,
      window: state?.window ?? null,
    };
  }
  if (theCase.status === 'filed') {
    if (!state) return { kind: 'none' };
    const action = state.canStart ? 'start' : state.openCorrectionId ? 'continue' : 'none';
    return { kind: 'filed', action, notice: state.noticeRequired, window: state.window ?? null };
  }
  if (MARKABLE.includes(theCase.status) && hasPreparation) return { kind: 'markFiled' };
  return { kind: 'none' };
}

/** A date of the rule pack (`2027-09-30`) as the person reads it (`30.09.2027`); the pack's text is not parsed further. */
export function shortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return y && m && d ? `${d}.${m}.${y}` : isoDate;
}
