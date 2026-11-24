import type { AccountSessions } from '@taxfiller/api-types';

/** The signed-in devices; `device` is a coarse "Browser on System" label, `current` marks the asking device. */
export type SessionList = AccountSessions;
export type SessionRow = SessionList['sessions'][number];

/** The finished export: the text of the JSON file and the name to save it under. */
export interface ExportDownload {
  text: string;
  fileName: string;
}

/** What `saveTextFile` did: wrote a file (web), opened the share sheet (phone), or the person closed it. */
export type SaveResult = 'saved' | 'shared' | 'cancelled';
