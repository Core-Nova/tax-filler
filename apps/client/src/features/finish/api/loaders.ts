import type { Api } from '../../../api/client';
import { finishRoute } from '../model/targets';
import type { DetailsResponse } from '../../../api/finishTypes';

export const fetchMissing = (api: Api, caseId: string) => api.missing(caseId);
export const fetchReview = (api: Api, caseId: string) => api.review(caseId);
/** The stored details with the questionnaire answers that say whether children are expected (a failed read leaves them out). */
export async function fetchDetails(api: Api, caseId: string): Promise<DetailsResponse> {
  const [resp, interview] = await Promise.all([
    api.details(caseId),
    api.interview(caseId).catch(() => null),
  ]);
  return { ...resp, answers: interview?.answers ?? null };
}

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
