/** Shapes the finish routes read from filing-service and submission-service (contracts/openapi). */

export interface Localized {
  bg: string;
  en: string;
}

export interface EditTarget {
  screen: 'interview' | 'documents' | 'details';
  key: string;
}

export interface CaseSummary {
  id: string;
  taxYear: number;
  currency: string;
  status: string;
  version: number;
  /** Why the client sent the return back (PV11), until the next status change; absent otherwise. */
  statusNote?: string;
}

/** The stop screen a case's interview ended in, as filing-service saves it (keys only). */
export interface SavedOutcome {
  key: string;
  reason: 'noReturn' | 'notCovered' | 'handoff';
  questionKey: string | null;
  packVersion: string | null;
}

export interface MissingEntry {
  kind: 'QUESTION' | 'DOCUMENT' | 'DETAIL';
  key: string;
  reason: Localized;
  refs?: string[];
}

export interface Issue {
  severity: 'ERROR' | 'WARNING';
  code: string;
  refs?: string[];
  text: Localized;
}

/** The parts of tax-engine's Computation the review reads. Money is always a decimal string. */
export interface Computation {
  incomes?: { id: string; category: string; refs?: string[] }[];
  reliefs?: { key: string }[];
  tax: { result: string; discount: { eligible: boolean; amount: string } };
  steps?: { id: string; label: Localized; value: string; refs?: string[] }[];
  issues?: Issue[];
  verify?: string[];
}

export interface Preparation {
  id: string;
  caseId: string;
  caseVersion: number;
  createdAt: string;
}

/** Why a finish operation did not succeed; the route turns it into a problem response. */
export interface Failure {
  ok: false;
  status: number;
  code: string;
  /** Field errors (`details` save, `computation_has_errors`): field and code only, never values. */
  errors?: { field: string; code: string }[];
  /** Warning codes still to acknowledge. */
  codes?: string[];
  /** Set on 429: seconds until the caller may try again. */
  retryAfterSeconds?: number;
  /** The data export: which services could not be read (their names only). */
  parts?: string[];
}

export type Outcome<T> = { ok: true; status: number; value: T } | Failure;

export const ok = <T>(value: T, status = 200): Outcome<T> => ({ ok: true, status, value });

export type StageId = 'questions' | 'documents' | 'details' | 'review' | 'prepared';
export type StageState = 'not_started' | 'in_progress' | 'done';

/** The place "Continue" leads to; the client maps it to a route. */
export interface HomeNext {
  screen: 'interview' | 'documents' | 'details' | 'review' | 'prepared';
  /** The question, document or detail to open; absent means "where you left off". */
  key?: string;
}

/** `GET /api/v1/home`: where the person stands, from what filing-service already reports. */
export interface HomeView {
  case: CaseSummary | null;
  stages: { id: StageId; state: StageState }[];
  progress: { answered: number; total: number } | null;
  missingCount: number;
  next: HomeNext;
}
