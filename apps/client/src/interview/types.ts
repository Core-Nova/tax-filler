/** Shapes of the question contract (contracts/questions/README.md). */
export type KnownQuestionType =
  'SINGLE' | 'MULTI' | 'MONEY' | 'NUMBER' | 'PERCENT' | 'COUNTRY' | 'TEXT' | 'DATE';

/** Unknown strings are allowed on purpose: the renderer falls back to a text field. */
export type QuestionType = KnownQuestionType | (string & {});

export interface LocalText {
  bg: string;
  en: string;
}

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
}

export interface CaseInfo {
  id: string;
  taxYear: number;
  currency: string;
  status: string;
  version: number;
}

export type AnswerValue = string | number | string[];

export interface InterviewResponse {
  case: CaseInfo;
  step: Step;
  currentValue: AnswerValue | null;
  answers: Record<string, AnswerValue>;
}
