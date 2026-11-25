/** Shapes of the BFF `finish` routes (contracts/openapi/bff.yaml, tag finish). Money is a decimal string. */
import type {
  EditTarget as ApiEditTarget,
  MissingPage as ApiMissingPage,
  Preparation as ApiPreparation,
  PrepareResult as ApiPrepareResult,
  Review as ApiReview,
  ReviewLine as ApiReviewLine,
} from '@taxfiller/api-types';
import type { AnswerValue, CaseInfo } from '../../../interview/types';

export interface DetailsFields {
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  egn?: string | null;
  iban?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  /** Counts and relief amounts by key, as text. Not edited on the details screen; sent back unchanged. */
  details: Record<string, string>;
  /** `BG` or `EU_EEA`. */
  taxResidence?: string | null;
  /** The children of forms 2005 and 2006 (filing.yaml `Child`), numbers masked. */
  children?: ChildFields[];
}

/** One child of forms 2005 and 2006 as filing-service shows it; echoed as it came, so its masked numbers are kept. */
export interface ChildFields {
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  personalId?: string | null;
  birthDate?: string | null;
  residence?: string | null;
  role?: string | null;
  notInStateCare?: boolean | null;
  disabled?: boolean | null;
  disabilityDecision?: {
    number?: string | null;
    date?: string | null;
    validUntil?: string | null;
  } | null;
  otherParent?: {
    firstName?: string | null;
    middleName?: string | null;
    lastName?: string | null;
    personalId?: string | null;
  } | null;
}

export interface DetailsResponse {
  case: CaseInfo;
  stored: DetailsFields;
  suggested?: DetailsFields | null;
  /** The questionnaire answers (S3, L2) that say whether children are expected; null when they could not be read. */
  answers?: Record<string, AnswerValue> | null;
}

export interface PutDetailsBody {
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  egn: string | null;
  iban: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  details: Record<string, string>;
  taxResidence: string | null;
  children: ChildFields[];
}

export interface FieldError {
  field: string;
  code: string;
}

export type EditTarget = ApiEditTarget;
export type MissingPage = ApiMissingPage;
export type MissingItem = MissingPage['missing'][number];
export type ReviewLine = ApiReviewLine;
export type Preparation = ApiPreparation;
export type Review = ApiReview;
export type ReviewCard = Review['cards'][number];
export type ReviewWarning = Review['warnings'][number];
export type NotIncluded = Review['notIncluded'][number];
export type PrepareResult = ApiPrepareResult;
