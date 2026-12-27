import type { RecordEnvelope } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';

/** The part of `Api` these calls use; tests pass a fake. */
type Requester = Pick<Api, 'request' | 'downloadBlob'>;

const BASE = '/api/firm/v1/files';
const fileOf = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

/** Asks for a paper with health or criminal data by name: without it document-service answers 428 (TX21). */
const SHOW = '?show=special';

/** The calls about what a firm file is (TX21): its type, and opening a paper with special data. */
export const fileTypeCalls = (api: Requester, language: string) => ({
  /** Gives a waiting file its folder and type, or corrects the rules; the service keeps the decision as an example. */
  sort: (id: string, version: number, body: { kind: string; docType: string }) =>
    api.request<RecordEnvelope>('POST', `${fileOf(id)}/sort`, body, {
      ifMatch: `"${String(version)}"`,
      language,
    }),
  setType: (id: string, version: number, body: { kind?: string; docType: string }) =>
    api.request<RecordEnvelope>('PATCH', fileOf(id), body, {
      ifMatch: `"${String(version)}"`,
      contentType: 'application/merge-patch+json',
      language,
    }),
  /** The file with what was read in it; the service records who opened it, and refuses when it cannot. */
  openSpecial: (id: string) =>
    api.request<RecordEnvelope>('GET', `${fileOf(id)}${SHOW}`, undefined, { retries: 0, language }),
  downloadSpecial: (id: string, version?: number) =>
    api.downloadBlob(
      version === undefined
        ? `${fileOf(id)}/content${SHOW}`
        : `${fileOf(id)}/versions/${String(version)}/content${SHOW}`,
      'document',
    ),
});
