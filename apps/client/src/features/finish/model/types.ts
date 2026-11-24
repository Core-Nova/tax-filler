/** Shapes of the BFF `finish` routes (contracts/openapi/bff.yaml, tag finish). Money is a decimal string. */
import type {
  EditTarget as ApiEditTarget,
  MissingPage as ApiMissingPage,
  Preparation as ApiPreparation,
  PrepareResult as ApiPrepareResult,
  Review as ApiReview,
  ReviewLine as ApiReviewLine,
} from '@taxfiller/api-types';
import type { CaseInfo } from '../../../interview/types';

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
}

export interface DetailsResponse {
  case: CaseInfo;
  stored: DetailsFields;
  suggested?: DetailsFields | null;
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
