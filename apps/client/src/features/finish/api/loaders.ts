import type { Api } from '../../../api/client';
import { finishRoute } from '../model/targets';

export const fetchMissing = (api: Api, caseId: string) => api.missing(caseId);
export const fetchReview = (api: Api, caseId: string) => api.review(caseId);
export const fetchDetails = (api: Api, caseId: string) => api.details(caseId);

/**
 * Where "continue" leads: the to-finish list while something is missing, else the review. When the
 * list cannot be read the to-finish screen opens, which shows the problem and offers a retry.
 */
export async function nextAfter(
  api: Pick<Api, 'missing'>,
  caseId: string,
): Promise<'/finish' | '/review'> {
  try {
    return finishRoute((await api.missing(caseId)).missing.length);
  } catch {
    return '/finish';
  }
}
