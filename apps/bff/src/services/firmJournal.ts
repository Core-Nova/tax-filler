import type { RecordCall } from '../clients/records.js';

/** The preview of a 5 MiB file is parsed and stored in one call: more time than the default deadline. */
const PREVIEW_TIMEOUT_MS = 30_000;

/** The largest journal CSV (document-service's limit; the BFF refuses a larger body before any call). */
export const JOURNAL_BODY_LIMIT = 5 * 1024 * 1024;

type QueryValues = Record<string, string | number | undefined>;

/** The query string of the defined values only. */
function queryOf(values: QueryValues): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

const importPath = (id: string) => `/v1/bookkeeping/journal-imports/${id}`;

/** The upstream call that reads the account mapping of a client (and entity). */
export function mappingGetCall(scope: Record<string, string | undefined>): RecordCall {
  return {
    method: 'GET',
    path: `/v1/bookkeeping/account-mapping${queryOf(scope)}`,
    headers: {},
  };
}

/** The upstream call that replaces the mapping; `ifMatch` is the version the member last read, when there was one. */
export function mappingPutCall(
  scope: Record<string, string | undefined>,
  body: unknown,
  ifMatch: string | undefined,
): RecordCall {
  return {
    method: 'PUT',
    path: `/v1/bookkeeping/account-mapping${queryOf(scope)}`,
    body,
    headers: ifMatch ? { 'if-match': ifMatch } : {},
  };
}

/** The upstream call that stores a CSV as a preview: the bytes as they came, never read here. */
export function previewCall(scope: Record<string, string | undefined>, csv: Buffer): RecordCall {
  return {
    method: 'POST',
    path: `/v1/bookkeeping/journal-imports${queryOf(scope)}`,
    raw: csv,
    headers: { 'content-type': 'text/csv' },
    timeoutMs: PREVIEW_TIMEOUT_MS,
  };
}

/** The upstream call that lists the imports of a client, newest first. */
export function importsListCall(query: QueryValues): RecordCall {
  return { method: 'GET', path: `/v1/bookkeeping/journal-imports${queryOf(query)}`, headers: {} };
}

export const importGetCall = (id: string): RecordCall => ({
  method: 'GET',
  path: importPath(id),
  headers: {},
});

export const importDeleteCall = (id: string): RecordCall => ({
  method: 'DELETE',
  path: importPath(id),
  headers: {},
});

export const importConfirmCall = (id: string): RecordCall => ({
  method: 'POST',
  path: `${importPath(id)}/confirm`,
  headers: {},
});

/** The upstream call that reads one page of an import's lines. */
export function importLinesCall(id: string, query: QueryValues): RecordCall {
  return { method: 'GET', path: `${importPath(id)}/lines${queryOf(query)}`, headers: {} };
}
