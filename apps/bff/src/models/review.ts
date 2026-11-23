import type { EditTarget, Issue, Localized } from './finish.js';

export interface ReviewLine {
  code: string;
  label: Localized;
  value: string;
  edit: EditTarget | null;
}

export interface ReviewCard {
  id: string;
  title: Localized;
  lines: ReviewLine[];
}

export interface ReviewWarning {
  code: string;
  severity: Issue['severity'];
  text: Localized;
  ackRequired: boolean;
  blocking: boolean;
  edit: EditTarget | null;
}

export interface ReviewResult {
  kind: 'refund' | 'pay' | 'zero';
  amount: string;
  discount: { eligible: boolean; amount: string };
}

/**
 * Something the person's answers led to that this return does not contain: the interview ended in a
 * handoff stop screen (only an accountant can file it). The review lists it as "not included".
 */
export interface NotIncluded {
  /** The rule pack outcome's key. */
  outcomeKey: string;
  reason: 'handoff';
  /** The outcome's own title when the engine still returns the same outcome; else null (the client has a generic line). */
  title: Localized | null;
  /** Where "Change my answer" goes: the question that decided it; null when the case did not save one. */
  edit: EditTarget | null;
}
