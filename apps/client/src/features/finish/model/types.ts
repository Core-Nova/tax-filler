/** Shapes of the BFF `finish` routes (contracts/openapi/bff.yaml, tag finish). Money is a decimal string. */
import type { CaseInfo, LocalText } from '../../../interview/types';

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

export interface EditTarget {
  screen: 'interview' | 'documents' | 'details';
  key: string;
}

export interface MissingItem {
  kind: 'QUESTION' | 'DOCUMENT' | 'DETAIL';
  key: string;
  reason: LocalText;
  target: EditTarget;
}

export interface MissingPage {
  case: CaseInfo;
  missing: MissingItem[];
}

export interface ReviewLine {
  code: string;
  label: LocalText;
  value: string;
  edit?: EditTarget | null;
}

export interface ReviewCard {
  id: string;
  title: LocalText;
  lines: ReviewLine[];
}

export interface ReviewWarning {
  code: string;
  severity: 'WARNING' | 'ERROR';
  text: LocalText;
  ackRequired: boolean;
  blocking: boolean;
  edit?: EditTarget | null;
}

export interface Preparation {
  id: string;
  caseId: string;
  caseVersion: number;
  createdAt: string;
}

/** Something the answers led to that this return does not contain (a handoff stop screen). */
export interface NotIncluded {
  outcomeKey: string;
  reason: 'handoff';
  /** The outcome's title when the server could name it, else null: the screen has a generic line. */
  title: LocalText | null;
  /** The deciding question, so "Change my answer" opens it. */
  edit: EditTarget | null;
}

export interface Review {
  case: CaseInfo;
  result: {
    kind: 'refund' | 'pay' | 'zero';
    amount: string;
    discount: { eligible: boolean; amount: string };
  };
  cards: ReviewCard[];
  warnings: ReviewWarning[];
  verify: string[];
  /** Absent from an older BFF. */
  notIncluded?: NotIncluded[];
  missingCount: number;
  canPrepare: boolean;
  preparation: Preparation | null;
  previousPreparations: Preparation[];
}

export interface PrepareResult {
  case: CaseInfo;
  preparation: Preparation;
}
