/**
 * The broker CSV import on the documents screen (K19, flag `documents.broker_csv`): what is checked before the file
 * leaves the phone or browser, the problems a refused file comes back with, and the bulk confirm in slices. Pure: the
 * card (BrokerCsvCard) and its hook do the calls.
 */
import type { ConfirmManyResult } from '@taxfiller/api-types';
import type { CsvIssue } from '../../../i18n/csvIssues';

/** document-service's limit (2 MiB); the BFF refuses a larger body too. */
export const MAX_BROKER_CSV_BYTES = 2 * 1024 * 1024;
/** filing-service confirms at most this many documents per call. */
export const CONFIRM_SLICE = 500;
export const TEMPLATE_NAME = 'taxfiller-trades-template.csv';
/** What the picker offers: some systems call a CSV file Excel or plain text. */
export const CSV_TYPES = ['text/csv', 'application/vnd.ms-excel', 'text/plain'] as const;

export type BrokerFileProblem = 'type' | 'size' | 'empty';

/** A file the service would refuse anyway, told before it is sent; null when it may go. */
export function brokerFileProblem(file: {
  name: string;
  type: string;
  size: number;
}): BrokerFileProblem | null {
  const csv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
  if (!csv) return 'type';
  if (file.size === 0) return 'empty';
  return file.size > MAX_BROKER_CSV_BYTES ? 'size' : null;
}

/** The columns of our layout, as the file has them (document-service, `docscan.pipeline.brokercsv`). */
export const BROKER_COLUMNS = {
  required: ['trade_date', 'instrument', 'asset_kind', 'currency', 'proceeds', 'cost'],
  optional: ['isin', 'venue', 'regulated_market', 'income_code'],
} as const;

/** The issues a 422 `broker_csv_invalid` carries (`ApiError.details.issues`), kept to their three parts. */
export function issuesOf(details: Record<string, unknown> | undefined): CsvIssue[] {
  const raw = details?.issues;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((i: unknown) => {
    const v = i as Partial<CsvIssue> | null;
    const ok =
      typeof v?.row === 'number' && typeof v.column === 'string' && typeof v.code === 'string';
    return ok ? [{ row: v.row as number, column: v.column as string, code: v.code as string }] : [];
  });
}

/** The ids in slices the bulk confirm takes. */
export function slices(ids: readonly string[], size: number = CONFIRM_SLICE): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/** What the bulk confirm did over all slices: counts only. */
export interface ConfirmTally {
  confirmed: number;
  waiting: string[];
  refused: number;
}

export const EMPTY_TALLY: ConfirmTally = { confirmed: 0, waiting: [], refused: 0 };

/** Adds one slice's answer; confirmed before counts as confirmed. */
export function addSlice(tally: ConfirmTally, result: ConfirmManyResult): ConfirmTally {
  return {
    confirmed: tally.confirmed + result.confirmed.length + result.alreadyConfirmed.length,
    waiting: [...tally.waiting, ...result.waiting],
    refused: tally.refused + result.refused.length,
  };
}
