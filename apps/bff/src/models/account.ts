/** Shapes of the account and privacy routes: the export parts and the failure that names which part broke. */

/** The five services that hold the user's data, in the order they appear in the export file. */
export const EXPORT_PARTS = [
  'identity',
  'filing',
  'documents',
  'submission',
  'notifications',
] as const;

export type ExportPart = (typeof EXPORT_PARTS)[number];

/** What one service answered to `GET /v1/users/me/export`. */
export interface PartResult {
  part: ExportPart;
  status: number;
  body: unknown;
}

/** The finished export file: `exportVersion` 1, one section per service, nothing else. */
export interface ExportFile {
  exportVersion: 1;
  generatedAt: string;
  userId: string;
  identity: unknown;
  filing: unknown;
  documents: unknown;
  submission: unknown;
  notifications: unknown;
}

/** The file name offered for the download: `taxfiller-export-2026-11-24.json`. */
export function exportFileName(now: Date): string {
  return `taxfiller-export-${now.toISOString().slice(0, 10)}.json`;
}
