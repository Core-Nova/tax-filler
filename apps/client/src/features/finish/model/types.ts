/** Shapes of the BFF `finish` routes (contracts/openapi/bff.yaml, tag finish). Money is a decimal string. */
import type {
  DetailsChild,
  DetailsFields as ApiDetailsFields,
  DetailsHomeAddress,
  DetailsResponse as ApiDetailsResponse,
  DetailsSpouse,
  EditTarget as ApiEditTarget,
  MissingPage as ApiMissingPage,
  Preparation as ApiPreparation,
  PrepareResult as ApiPrepareResult,
  PutDetailsRequest,
  Review as ApiReview,
  ReviewLine as ApiReviewLine,
} from '@taxfiller/api-types';

/** What is stored or suggested (`DetailsFields` in bff.yaml); `details` holds counts and relief amounts as text, sent back unchanged. */
export type DetailsFields = Omit<ApiDetailsFields, 'children' | 'spouse'> & {
  children?: ChildFields[];
  spouse?: SpouseFields | null;
};
/** The spouse for the young-family relief as filing-service shows it; echoed as it came, so its masked number is kept. */
export type SpouseFields = Omit<DetailsSpouse, 'loanSignedBy'> & {
  /** `self`, `spouse` or `both`: who signed the mortgage contract; a string, so a newer value is echoed. */
  loanSignedBy?: string | null;
};
/** The address of the home whose repair is claimed (Appendix 10 Part VIII т. 3.1 to 3.5). */
export type HomeAddressFields = DetailsHomeAddress;
/** One child of forms 2005 and 2006 as filing-service shows it; echoed as it came, so its masked numbers are kept. */
export type ChildFields = Omit<DetailsChild, 'residence' | 'role'> & {
  /** `BG` or `EU_EEA`; a string, so a newer value is echoed. */
  residence?: string | null;
  role?: string | null;
};

/** `answers` are the questionnaire answers (S3, L2) that say whether children are expected; null when they could not be read. */
export type DetailsResponse = Omit<ApiDetailsResponse, 'stored' | 'suggested'> & {
  stored: DetailsFields;
  suggested?: DetailsFields | null;
};

/** The body of a save: every field is sent (null clears it); `taxResidence` is `BG` or `EU_EEA`. */
export type PutDetailsBody = Required<
  Omit<PutDetailsRequest, 'taxResidence' | 'children' | 'spouse' | 'details'>
> & {
  taxResidence: string | null;
  details: Record<string, string>;
  children: ChildFields[];
  spouse: SpouseFields | null;
  repairedHome: HomeAddressFields | null;
};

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
