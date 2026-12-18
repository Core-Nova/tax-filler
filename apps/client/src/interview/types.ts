import type {
  AnswerValue as ApiAnswerValue,
  Case,
  InterviewBlock,
  InterviewBlockPage,
  InterviewOption,
  InterviewOutcome,
  InterviewQuestion,
  InterviewResponse as ApiInterviewResponse,
  InterviewStep,
  LocalText as ContractLocalText,
} from '@taxfiller/api-types';

/**
 * Shapes of the question contract (contracts/questions/README.md; `InterviewStep` in contracts/openapi/bff.yaml).
 * They are the generated types; only the narrowing of `QuestionType` below is the app's own.
 */
export type KnownQuestionType =
  'SINGLE' | 'MULTI' | 'MONEY' | 'NUMBER' | 'PERCENT' | 'COUNTRY' | 'TEXT' | 'DATE' | 'IDENTIFIER';

/** Unknown strings are allowed on purpose (the contract's `QuestionType` is open): the renderer falls back to a text field. */
export type QuestionType = KnownQuestionType | (string & {});

/** A server text per language (contract `LocalText`, CY19); show it with `localText` (interview/logic.ts). */
export type LocalText = ContractLocalText;
export type Option = InterviewOption;
export type Question = InterviewQuestion;
export type Block = InterviewBlock;
/** The end-of-interview screen the server chose (contract section "Outcome (QX09)"); `reason` is open (J20). */
export type Outcome = Omit<InterviewOutcome, 'reason'> & Pick<Partial<InterviewOutcome>, 'reason'>;
/** Desktop block page (contract "Block pages (desktop)"): all applicable questions of one block. */
export type BlockPage = InterviewBlockPage;
/** Keys a server of an older pack format may leave out; the app does not rely on them. */
type StepOptionalKey = 'previous' | 'obsolete' | 'packVersion' | 'packChecksum' | 'blockStart';
export type Step = Omit<InterviewStep, StepOptionalKey | 'outcome'> &
  Pick<Partial<InterviewStep>, StepOptionalKey> & { outcome?: Outcome | null };
export type AnswerValue = ApiAnswerValue;
export type InterviewResponse = Omit<ApiInterviewResponse, 'step'> & { step: Step };

/** The case as the BFF sends it (`Case` in contracts/openapi/bff.yaml). */
export type CaseInfo = Case;
