import type { PanelProblem } from './types';

export interface ConflictMessage {
  key: string;
  /** The record changed under the person: offer "Reload". */
  reload: boolean;
}

const KNOWN = [
  'record_changed',
  'record_locked',
  'transition_not_allowed',
  'delete_not_allowed',
  'duplicate',
  'send_needs_check',
  'send_in_progress',
  'send_accepted',
  'clearance_required',
  'firm_details_incomplete',
];

/** Copy for a 409 or 428 answer; anything else gets a generic line. */
export function conflictMessage(problem: PanelProblem): ConflictMessage {
  const code = problem.code ?? '';
  if (problem.status === 428 || code === 'if_match_required') {
    return { key: 'record.conflict.if_match_required', reload: true };
  }
  if (KNOWN.includes(code)) {
    return { key: `record.conflict.${code}`, reload: code === 'record_changed' };
  }
  return { key: 'record.conflict.generic', reload: false };
}
