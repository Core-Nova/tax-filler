import type { Case } from '@taxfiller/api-types';
import { type Api, ApiError } from '../../../api/client';

/** What the confirmation is about: the version on screen (If-Match) and the prepared copy, when there is one. */
export interface DeletionTarget {
  version: number;
  status: string;
  preparationId: string | undefined;
}

const base = (caseId: string) => `/api/v1/cases/${encodeURIComponent(caseId)}`;

/** The return as it is now. A review that cannot be read only means no download is offered. */
export async function fetchDeletionTarget(api: Api, caseId: string): Promise<DeletionTarget> {
  const found = await api.request<Case>('GET', base(caseId));
  const review = await api
    .request<{ preparation?: { id: string } | null }>('GET', `${base(caseId)}/review`)
    .catch(() => null);
  return {
    version: found.version,
    status: found.status,
    preparationId: review?.preparation?.id,
  };
}

/**
 * Deletes the return at [version]. `case_not_found` counts as done: the request layer repeats a DELETE after a lost
 * answer, and the repeat then finds nothing.
 */
export async function deleteReturn(api: Api, caseId: string, version: number): Promise<void> {
  try {
    await api.request('DELETE', base(caseId), undefined, { ifMatch: `"${String(version)}"` });
  } catch (e) {
    if (!(e instanceof ApiError && e.code === 'case_not_found')) throw e;
  }
}
