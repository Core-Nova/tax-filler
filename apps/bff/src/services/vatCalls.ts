import type { RecordCall } from '../models/records.js';

/**
 * The calls behind the firm's accounting routes (TX15): accounting-service for the records, tax-engine for the columns,
 * the due dates, the reading of files and the checks of company tax. The rules of the VAT month, the payroll month and the
 * company tax year are the Bulgarian pack's.
 */
const COUNTRY = 'BG';

/** Calls that compute a month or read a package before they answer: more than the default deadline, first byte included. */
const SLOW = { timeoutMs: 30_000, connectTimeoutMs: 30_000 } as const;

export type QueryValues = Record<string, string | number | boolean | undefined>;

/** A path with the query string of the defined values only. */
function withQuery(path: string, values: QueryValues): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

export const getCall = (path: string, query: QueryValues = {}): RecordCall => ({
  method: 'GET',
  path: withQuery(path, query),
  headers: {},
});

/** One accounting call that computes the month before it answers. */
export const slowCall = (call: RecordCall): RecordCall => ({ ...call, ...SLOW });

export const periodPath = (id: string) => `/v1/vat/periods/${id}`;

/** The month with its ledgers, what is missing and the return as tax-engine computes it. */
export const monthViewCall = (id: string): RecordCall =>
  slowCall(getCall(`${periodPath(id)}/view`));

/** Columns, document types, operation kinds and cells of a year, so no screen holds a code. */
export const layoutCall = (year: number): RecordCall =>
  getCall(`/v1/${COUNTRY}/${String(year)}/vat/layout`);

/** Kinds of insured, professions, pay items, absences and declaration fields of a year (TX18). */
export const payrollLayoutCall = (year: number): RecordCall =>
  getCall(`/v1/${COUNTRY}/${String(year)}/payroll/layout`);

/** Adjustments, asset categories and the other lists the company tax forms are drawn from. */
export const corporateLayoutCall = (year: number): RecordCall =>
  getCall(`/v1/${COUNTRY}/${String(year)}/corporate/layout`);

/** A calculation of the company tax rules that nobody stores. */
export const corporateCheckCall = (
  check: 'advances' | 'withholding' | 'size',
  year: number,
  body: unknown,
): RecordCall => ({
  method: 'POST',
  path: `/v1/${COUNTRY}/${String(year)}/corporate/${check}/compute`,
  body,
  headers: {},
});

export const deadlinesCall = (year: number): RecordCall =>
  getCall(`/v1/${COUNTRY}/${String(year)}/deadlines`);

/** Reads a package of another program; stateless in tax-engine. */
export const readFilesCall = (year: number, files: unknown): RecordCall =>
  slowCall({
    method: 'POST',
    path: `/v1/${COUNTRY}/${String(year)}/vat/files/read`,
    body: { files },
    headers: {},
  });

/** The year of a month `YYYY-MM`. */
export const yearOf = (period: string): number => Number(period.slice(0, 4));
