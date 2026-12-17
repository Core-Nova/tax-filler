import type { Case, CorrectionState } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';

const base = (caseId: string) => `/api/v1/cases/${encodeURIComponent(caseId)}`;

/** The correction side of a case (PV20): the link, the open correction and the rule pack's deadline phase. */
export function fetchCorrection(api: Api, caseId: string): Promise<CorrectionState> {
  return api.request<CorrectionState>('GET', `${base(caseId)}/correction`);
}

/** Starts the corrective return of a filed return; the answer is the new case, the one to work on from now on. */
export function startCorrection(api: Api, caseId: string): Promise<Case> {
  return api.request<Case>('POST', `${base(caseId)}/corrections`);
}

/** "I have filed it": the taxpayer in person, at the version on screen (If-Match). */
export function markFiled(api: Api, caseId: string, version: number): Promise<Case> {
  return api.request<Case>('POST', `${base(caseId)}/mark-filed`, undefined, {
    ifMatch: `"${version}"`,
  });
}
