import type {
  DocumentRequest,
  DocumentRequestCreate,
  DocumentRequestList,
} from '@taxfiller/api-types';
import type { Api } from '../../../api/client';
import type { DismissReason } from '../model/documentRequests';

const base = (caseId: string) => `/api/v1/cases/${encodeURIComponent(caseId)}/document-requests`;

/** The case's document requests, newest first (the client's own session or an acting one). */
export async function listRequests(api: Api, caseId: string): Promise<DocumentRequest[]> {
  const res = await api.request<DocumentRequestList>('GET', base(caseId));
  return res?.requests ?? [];
}

/** The accountant, acting for the client, asks for documents. */
export function askForDocuments(
  api: Api,
  caseId: string,
  body: DocumentRequestCreate,
): Promise<DocumentRequest> {
  return api.request<DocumentRequest>('POST', base(caseId), body);
}

/** The client says they will not send one item. */
export function dismissItem(
  api: Api,
  ref: { caseId: string; requestId: string; itemId: string },
  reason: DismissReason,
): Promise<DocumentRequest> {
  const path = `${base(ref.caseId)}/${encodeURIComponent(ref.requestId)}/items/${encodeURIComponent(ref.itemId)}/dismiss`;
  return api.request<DocumentRequest>('POST', path, { reason });
}

/** The accountant who asked withdraws an open request. */
export function withdrawRequest(
  api: Api,
  caseId: string,
  requestId: string,
): Promise<DocumentRequest> {
  return api.request<DocumentRequest>(
    'POST',
    `${base(caseId)}/${encodeURIComponent(requestId)}/cancel`,
  );
}
