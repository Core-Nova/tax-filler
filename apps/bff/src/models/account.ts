/** Shapes of the account and privacy routes: the export parts and the failure that names which part broke. */

/** The parts of the export, one per service that holds the user's data, in the order they appear in the file. */
export const EXPORT_PARTS = [
  'identity',
  'filing',
  'documents',
  'submission',
  'notifications',
  'support',
  'billing',
] as const;

export type ExportPart = (typeof EXPORT_PARTS)[number];

/** What one service answered to `GET /v1/users/me/export`. */
export interface PartResult {
  part: ExportPart;
  status: number;
  body: unknown;
}

/** The finished export file: `exportVersion` 1, one section per part, nothing else. */
export type ExportFile = {
  exportVersion: 1;
  generatedAt: string;
  userId: string;
} & Record<ExportPart, unknown>;

/** The file name offered for the download: `taxfiller-export-2026-11-24.json`. */
export function exportFileName(now: Date): string {
  return `taxfiller-export-${now.toISOString().slice(0, 10)}.json`;
}

/** Where a consent was given: the phone app (`X-Client-Platform` ios or android) or the web (anything else). */
export type ConsentChannel = 'web' | 'app';

/** One consent decision passed to identity-service (D15); the channel comes from the BFF, never from the body. */
export interface ConsentDecision {
  purpose: string;
  version: string;
  decision: 'given' | 'withdrawn';
  channel: ConsentChannel;
}

const APP_PLATFORMS = new Set(['ios', 'android']);

/** The channel of a request from its `X-Client-Platform` header; the web app sends none or `web`. */
export function consentChannel(platformHeader: string | string[] | undefined): ConsentChannel {
  return typeof platformHeader === 'string' && APP_PLATFORMS.has(platformHeader) ? 'app' : 'web';
}
