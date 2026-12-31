import type { FileData, RecordEnvelope, RecordPage } from '@taxfiller/api-types';
import type { PickedFile } from '../../../platform/types';
import { type Folder, uploadProblem } from './documents';

/** The views of the document store (AF11): entity, year and kind; by period; new since my last visit; still to sort (TX21). */
export const DOC_VIEWS = ['folders', 'periods', 'new', 'sort'] as const;
export type DocView = (typeof DOC_VIEWS)[number];

export const DOC_STATUSES = ['new', 'processed', 'archived'] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];

export interface PeriodCount {
  period: string;
  count: number;
}

/** The periods of the first page of a list (months with counts, newest first); empty when the service sent none. */
export function periodsOf(page: RecordPage): PeriodCount[] {
  const periods = (page as { periods?: unknown }).periods;
  if (!Array.isArray(periods)) return [];
  return periods
    .filter((p): p is PeriodCount => typeof p?.period === 'string' && typeof p?.count === 'number')
    .sort((a, b) => b.period.localeCompare(a.period));
}

/** How many files are new since the member's last visit (first page of a list with a client). */
export function newCountOf(page: RecordPage): number {
  const n = (page as { newCount?: unknown }).newCount;
  return typeof n === 'number' ? n : 0;
}

type Extras = {
  isNew?: boolean;
  docStatus?: string;
  visibility?: string;
  revision?: number;
  retention?: { keepUntil?: string | null; held?: boolean; verify?: boolean; rule?: string };
};

const dataOf = (record: RecordEnvelope) => record.data as Partial<FileData> & Extras;

export const isNewFile = (record: RecordEnvelope) => dataOf(record).isNew === true;
export const docStatusOf = (record: RecordEnvelope): DocStatus => {
  const s = dataOf(record).docStatus;
  return DOC_STATUSES.find((d) => d === s) ?? 'new';
};
export const revisionOf = (record: RecordEnvelope) => dataOf(record).revision ?? 1;
export const isShared = (record: RecordEnvelope) => dataOf(record).visibility === 'shared';

/**
 * "Keep until" of a file: the day, whether the rule still holds it and whether the rule is unconfirmed. A file on hold
 * with no end date has no day (V43); what holds it is never said.
 */
export function retentionOf(
  record: RecordEnvelope,
): { keepUntil: string | null; held: boolean; verify: boolean } | null {
  const r = dataOf(record).retention;
  if (!r) return null;
  if (r.keepUntil === null && r.held) {
    return { keepUntil: null, held: true, verify: false };
  }
  if (typeof r.keepUntil !== 'string') return null;
  return { keepUntil: r.keepUntil, held: r.held !== false, verify: r.verify === true };
}

/** The merge patch that re-files a file: only what differs from where it is now. `kind: null` is "to sort". */
export function moveBody(
  record: RecordEnvelope,
  target: { year?: number; kind?: string | null; period?: string | null },
): Record<string, unknown> {
  const d = dataOf(record);
  const patch: Record<string, unknown> = {};
  if (target.year !== undefined && target.year !== d.year) patch['year'] = target.year;
  if (target.kind !== undefined && (target.kind ?? undefined) !== d.kind) {
    patch['kind'] = target.kind;
  }
  if (target.period !== undefined && (target.period ?? undefined) !== d.period) {
    patch['period'] = target.period;
  }
  return patch;
}

/** What dropping a file on a folder chip does: its year, and its kind (`to_sort` takes the kind away). */
export function dropTarget(folder: Pick<Folder, 'year' | 'kind'>) {
  return { year: folder.year, kind: folder.kind === 'to_sort' ? null : folder.kind };
}

/** A period typed by the person: `YYYY-MM`, or nothing (the file has no period). Null when it is neither. */
export function periodInput(text: string): string | null | undefined {
  const t = text.trim();
  if (t === '') return null;
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(t) ? t : undefined;
}

/** The files of a bulk pick split into those the store takes and those it refuses before any call. */
export function splitPicked(
  files: PickedFile[],
  statements = false,
): {
  accepted: PickedFile[];
  refused: { name: string; reason: 'type' | 'size' }[];
} {
  const accepted: PickedFile[] = [];
  const refused: { name: string; reason: 'type' | 'size' }[] = [];
  for (const file of files) {
    const reason = uploadProblem(file, statements);
    if (reason) refused.push({ name: file.name, reason });
    else accepted.push(file);
  }
  return { accepted, refused };
}

/** The version line: number, name and size. */
export const versionTitle = (v: { number: number; name: string }) => `v${v.number} · ${v.name}`;
