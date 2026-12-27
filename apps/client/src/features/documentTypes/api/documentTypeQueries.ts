import type { DocumentPlacement, DocumentTypesPage } from '@taxfiller/api-types';
import { queryOptions } from '@tanstack/react-query';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { type Requester, apiGet, apiRequest } from '../../../api/typed';
import type { DocumentFieldsResponse } from '../../../documents/types';

/** Who asks: a person for their return, or a member of a firm (the answer is the same, the gate is not). */
export type TypesAudience = 'person' | 'firm';

const FIRM_PATH = '/api/firm/v1/document-types';

/** The registry of document types; 404 while its flag is off for the caller. */
export const documentTypesQuery = (api: Requester, audience: TypesAudience) =>
  queryOptions({
    queryKey: queryKeys.documentTypes.registry(audience),
    queryFn: () =>
      audience === 'firm'
        ? api.request<DocumentTypesPage>('GET', FIRM_PATH, undefined, { retries: 0 })
        : apiGet(api, '/api/v1/document-types'),
    staleTime: STALE_MS.reference,
  });

/** What the person's return does with a type: the app reads its values, the person types them, or it is only kept. */
type ReturnUse = 'reads' | 'types' | 'keeps';

/**
 * Asked of the year's rule pack, which decides it; a type the pack does not have is only kept. The registry cannot tell:
 * it says what a document is, not what this year's return takes from it.
 */
export const returnUseQuery = (
  api: { documentFields(caseId: string, docType: string): Promise<DocumentFieldsResponse> },
  caseId: string,
  docType: string,
) =>
  queryOptions({
    queryKey: queryKeys.documentTypes.returnUse(caseId, docType),
    queryFn: async (): Promise<ReturnUse> => {
      try {
        const def = await api.documentFields(caseId, docType);
        return def.scanned ? 'reads' : 'types';
      } catch (e) {
        if (errorCodeOf(e) === 'document_type_unknown') return 'keeps';
        throw e;
      }
    },
    staleTime: STALE_MS.reference,
  });

/** Keeps a document of the return under this type: the tile it is on, or another one. */
export const placeDocument = (
  api: Requester,
  caseId: string,
  documentId: string,
  docType: string,
): Promise<DocumentPlacement> =>
  apiRequest(api, 'put', '/api/v1/cases/{id}/documents/{documentId}/placement', {
    params: { id: caseId, documentId },
    body: { docType },
  });
