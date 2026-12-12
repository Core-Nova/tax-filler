import type { FileData, RecordEnvelope, RecordPage } from '@taxfiller/api-types';

/** The folders of a client under each year; `to_sort` holds what has no kind yet. */
export const FILE_KINDS = [
  'sales_invoices',
  'purchase_invoices',
  'bank_statements',
  'payroll',
  'contracts',
  'nra_letters',
  'filings',
  'other',
] as const;

/** What the firm store accepts (PDF, JPEG, PNG), at most 20 MB. */
export const UPLOAD_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export interface Folder {
  year: number;
  kind: string;
  count: number;
}

/** The years offered in the picker: this year and the two before. */
export function yearChoices(today: string): number[] {
  const year = Number(today.slice(0, 4));
  return [year, year - 1, year - 2];
}

/** The folders of the first page of a list (year and kind with counts); empty when the service sent none. */
export function foldersOf(page: RecordPage): Folder[] {
  const folders = (page as { folders?: unknown }).folders;
  if (!Array.isArray(folders)) return [];
  return folders
    .filter((f): f is Folder => typeof f?.year === 'number' && typeof f?.kind === 'string')
    .map((f) => ({ year: f.year, kind: f.kind, count: typeof f.count === 'number' ? f.count : 0 }))
    .sort((a, b) => b.year - a.year || a.kind.localeCompare(b.kind));
}

export const folderKey = (f: Pick<Folder, 'year' | 'kind'>) => `${f.year}/${f.kind}`;

export interface FileRow {
  id: string;
  version: number;
  name: string;
  kind: string;
  year: number | undefined;
  period: string | undefined;
  size: number;
  shared: boolean;
  inBin: boolean;
  statusKey: string;
  statusLabel: string;
  failure: string | undefined;
  record: RecordEnvelope;
}

/** A row of the file list. */
export function fileRow(record: RecordEnvelope): FileRow {
  const d = record.data as Partial<FileData>;
  return {
    id: record.id,
    version: record.version,
    name: d.name ?? record.id.slice(0, 8),
    kind: d.kind ?? 'to_sort',
    year: d.year,
    period: d.period,
    size: d.size ?? 0,
    shared: d.shared === true,
    inBin: Boolean(d.deletedAt),
    statusKey: record.status.key,
    statusLabel: record.status.label ?? record.status.key,
    failure: d.failureReason,
    record,
  };
}

/** `2.4 MB`, `310 KB`; sizes under 1 KB in bytes. */
export function sizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** Why a chosen file is refused before any call: its type, or its size (and 0 bytes). */
export function uploadProblem(file: { type: string; size: number }): 'type' | 'size' | null {
  if (!UPLOAD_TYPES.includes(file.type)) return 'type';
  return file.size < 1 || file.size > MAX_FILE_BYTES ? 'size' : null;
}

export interface UploadPlace {
  clientId: string;
  entityId?: string;
  year: number;
  kind?: string;
  period?: string;
}

/** The body that registers a firm file; no kind puts it "to sort". */
export function createFileBody(
  place: UploadPlace,
  file: { name: string; type: string; size: number },
): Record<string, unknown> {
  return {
    clientId: place.clientId,
    ...(place.entityId ? { entityId: place.entityId } : {}),
    year: place.year,
    ...(place.kind ? { kind: place.kind } : {}),
    ...(place.period ? { period: place.period } : {}),
    name: file.name.slice(0, 200),
    contentType: file.type,
    size: file.size,
  };
}

/** The pre-signed address in the answer to a file's creation, or undefined when the service sent none. */
export function uploadTargetOf(
  created: RecordEnvelope,
): { uploadUrl: string; method?: string; headers?: Record<string, string> } | undefined {
  const upload = (
    created as { upload?: { uploadUrl?: unknown; method?: unknown; headers?: unknown } }
  ).upload;
  if (!upload || typeof upload.uploadUrl !== 'string') return undefined;
  return {
    uploadUrl: upload.uploadUrl,
    ...(typeof upload.method === 'string' ? { method: upload.method } : {}),
    ...(upload.headers && typeof upload.headers === 'object'
      ? { headers: upload.headers as Record<string, string> }
      : {}),
  };
}
