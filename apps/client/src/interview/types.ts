import type { Case, LocalText as ContractLocalText } from '@taxfiller/api-types';

/** Shapes of the question contract (contracts/questions/README.md). */
export type KnownQuestionType =
  'SINGLE' | 'MULTI' | 'MONEY' | 'NUMBER' | 'PERCENT' | 'COUNTRY' | 'TEXT' | 'DATE' | 'IDENTIFIER';

/** Unknown strings are allowed on purpose: the renderer falls back to a text field. */
export type QuestionType = KnownQuestionType | (string & {});

/** A server text per language (contract `LocalText`, CY19); show it with `localText` (interview/logic.ts). */
export type LocalText = ContractLocalText;

export interface Option {
  value: string;
  label: LocalText;
  exclusive?: boolean;
}

export interface Question {
  key: string;
  block: string;
  type: QuestionType;
  text: LocalText;
  help?: LocalText;
  placeholder?: LocalText;
  options?: Option[];
  min?: number;
  max?: number;
  maxLength?: number;
  /** Only for IDENTIFIER: which of EGN, LNCH, EIK are accepted (all three when absent). */
  kinds?: string[];
  /** The guide's own line above the question (additive in the contract). */
  guide?: LocalText;
}

export interface Block {
  key: string;
  title: LocalText;
  state: 'done' | 'current' | 'todo';
  /** The guide's intro line for the block. */
  guide?: LocalText;
}

/** The end-of-interview screen the server chose (contract section "Outcome (QX09)"). */
export interface Outcome {
  key: string;
  /** False: no return is needed; true: a return is needed and the text says why. */
  needsReturn: boolean;
  /**
   * Why the interview stops: `noReturn`, `notCovered` or `handoff` (closed set, J20). Typed as a string
   * because a newer server may send another one; the app then draws the generic stop screen.
   */
  reason?: string;
  title: LocalText;
  text: LocalText;
  /** The rule is marked [verify]: the app adds the "not legal advice" line. */
  verify?: boolean;
}

/** Desktop block page (contract "Block pages (desktop)"): all applicable questions of one block. */
export interface BlockPage {
  block: string;
  questions: Question[];
  /** Stored answers of those questions, by key. */
  values: Record<string, AnswerValue>;
}

export interface Step {
  schemaVersion: number;
  question: Question | null;
  done: boolean;
  /** Key of the question to go Back to, or null/absent on the first one. */
  previous?: string | null;
  /** True on the first question of a block: show that block's guide line. */
  blockStart?: boolean;
  progress: { answered: number; total: number };
  blocks: Block[];
  obsolete?: string[];
  packVersion?: string;
  /** Set only when no question is left and a rule pack outcome holds. */
  outcome?: Outcome | null;
  /** Only with `outcome`: the question that decided it; "Change my answer" opens it. */
  outcomeQuestion?: string;
  /** Only with `view=block` while a question is shown. */
  page?: BlockPage;
}

/** The case as the BFF sends it (`Case` in contracts/openapi/bff.yaml). */
export type CaseInfo = Case;

export type AnswerValue = string | number | string[];

export interface InterviewResponse {
  case: CaseInfo;
  step: Step;
  currentValue: AnswerValue | null;
  answers: Record<string, AnswerValue>;
}
