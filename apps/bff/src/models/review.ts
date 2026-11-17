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
