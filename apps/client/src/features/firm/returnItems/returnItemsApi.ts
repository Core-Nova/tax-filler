import type { RecordEnvelope } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';

type Requester = Pick<Api, 'request'>;

export type ItemAction = 'accept' | 'reject' | 'reopen';
/** The codes of `POST .../reject`; the client sees the code's text and the optional note. */
export const REJECT_CODES = [
  'unreadable',
  'wrong_document',
  'wrong_year',
  'incomplete',
  'other',
] as const;
export type RejectCode = (typeof REJECT_CODES)[number];

/** `POST /api/firm/v1/requests/{id}/items/{itemId}/accept|reject|reopen` with `If-Match` on the request's version. */
export function itemAction(
  api: Requester,
  target: { requestId: string; itemId: string; version: number },
  action: ItemAction,
  body?: { code: RejectCode; note?: string },
) {
  const path = `/api/firm/v1/requests/${encodeURIComponent(target.requestId)}/items/${encodeURIComponent(target.itemId)}/${action}`;
  return api.request<RecordEnvelope>('POST', path, body, {
    ifMatch: `"${String(target.version)}"`,
    retries: 0,
  });
}
