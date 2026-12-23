import type { RecordCall } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import { passCall, type RecordProxy } from './records.js';

/** A reference to a firm file in document-service as an AML file keeps it (compliance.yaml `AmlDocumentRef`). */
export interface AmlDocumentRef {
  documentId: string;
  kind: 'id_card' | 'register_extract' | 'ownership_declaration' | 'funds_evidence' | 'other';
  /** AF33: the day an identity document expires (`id_card` only). */
  expiresOn?: string | undefined;
}

const ok = (status: number) => status >= 200 && status < 300;

/**
 * V23, no tipping-off (ЗМИП чл. 80 [verify]): a firm file attached to an AML file is marked confidential in
 * document-service (`aml_evidence`: unshared, never to a portal contact, never in the client export, the mark cannot be
 * taken away) before compliance-service keeps the reference. Both calls carry the member's token, so each service
 * decides for itself (`job.write` on the file, `aml.write` on the AML file). When the mark is refused (an unknown file,
 * another firm's, a restricted client's) its answer comes back and no reference is added; when the reference is refused
 * the file stays confidential, which errs on the safe side. Services never call each other here: compliance-service is
 * reached only through the BFF, so this is the one path by which a reference is made.
 */
export async function attachAmlEvidence(
  records: RecordProxy,
  token: string,
  amlFileId: string,
  body: AmlDocumentRef,
  headers: Record<string, string>,
): Promise<UpstreamResponse> {
  const mark: RecordCall = {
    method: 'POST',
    path: `/v1/files/${body.documentId}/confidential`,
    body: { reason: 'aml_evidence' },
    headers: {},
  };
  const marked = await passCall(records, 'document', token, mark);
  if (!ok(marked.status)) return marked;
  const attach: RecordCall = {
    method: 'POST',
    path: `/v1/aml-files/${amlFileId}/documents`,
    body,
    headers,
  };
  return passCall(records, 'compliance', token, attach);
}
