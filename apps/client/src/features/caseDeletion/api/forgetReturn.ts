import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import type { CaseInfo } from '../../../interview/types';
import { getUploadQueue } from '../../documents';
import { dropCase, getAnswerQueue } from '../../questionnaire';

/**
 * Drops everything the device still holds about a deleted return: answers waiting to be saved, files waiting to
 * upload, the remembered choice and what the queries loaded; then the lists are read again.
 */
export async function forgetReturn(queries: QueryClient, caseId: string): Promise<void> {
  dropCase(caseId);
  await getAnswerQueue().discardCase(caseId);
  await getUploadQueue().forgetCase(caseId);
  queries.removeQueries({ queryKey: queryKeys.documents.list(caseId) });
  queries.removeQueries({ queryKey: queryKeys.cases.detail(caseId) });
  queries.setQueryData<CaseInfo[]>(queryKeys.cases.list(), (list) =>
    list?.filter((c) => c.id !== caseId),
  );
  void queries.invalidateQueries({ queryKey: queryKeys.cases.all });
  void queries.resetQueries({ queryKey: queryKeys.home.all });
}
