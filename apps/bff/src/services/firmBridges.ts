import type { RecordCall } from '../clients/records.js';

/** The query string of the defined values only. */
function queryOf(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

const get = (path: string): RecordCall => ({ method: 'GET', path, headers: {} });

/** The upstream call that reads a file's bank statement view. */
export function statementCall(id: string): RecordCall {
  return get(`/v1/files/${id}/statement`);
}

/** The upstream call that exports a statement as CSV (the delimiter only when given). */
export function statementExportCall(id: string, delimiter: string | undefined): RecordCall {
  return get(`/v1/files/${id}/statement/export${queryOf({ delimiter })}`);
}

/** The upstream call for the bookkeeping files index CSV, with the validated filters. */
export function filesIndexCall(filters: Record<string, string | number | undefined>): RecordCall {
  return get(`/v1/bookkeeping/files-index${queryOf(filters)}`);
}

/** The upstream call that checks SAF-T readiness with the validated body. */
export function saftReadinessCall(body: unknown): RecordCall {
  return { method: 'POST', path: '/v1/bookkeeping/saft-readiness', body, headers: {} };
}
