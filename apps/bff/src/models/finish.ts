/**
 * Shapes of the finish routes. What the BFF sends is the generated bff.yaml type; what it reads from
 * filing-service and tax-engine (`MissingEntry`, `Issue`, `Computation`) are the parts it uses, kept
 * in step with those contracts by test/contractTypes.test.ts.
 */
import type { components } from '@taxfiller/api-types';

type Bff = components['schemas'];

/** A server text per language (CY19, contract `LocalText`): passed to the client as it is. */
export type LocalText = Bff['LocalText'];
/** @deprecated The name before CY19. */
export type Localized = LocalText;
export type EditTarget = Bff['EditTarget'];

/** A case as the BFF sends it (filing-service `Case`, keys only). */
export type CaseSummary = Bff['Case'];

/** The stop screen a case's interview ended in, as filing-service saves it (keys only). */
export type SavedOutcome = Bff['SavedOutcome'];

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

export type Preparation = Bff['Preparation'];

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

export type HomeView = Bff['HomeView'];
export type StageId = HomeView['stages'][number]['id'];
export type StageState = HomeView['stages'][number]['state'];

/** The place "Continue" leads to; the client maps it to a route. */
export type HomeNext = HomeView['next'];
