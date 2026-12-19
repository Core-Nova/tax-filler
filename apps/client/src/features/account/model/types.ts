import type { AccountSessions } from '@taxfiller/api-types';

/** The signed-in devices; `device` is a coarse "Browser on System" label, `current` marks the asking device. */
export type SessionList = AccountSessions;
export type SessionRow = SessionList['sessions'][number];

export type { ExportDownload } from '../../../api/client';

/** What `saveTextFile` did: wrote a file (web), opened the share sheet (phone), or the person closed it. */
export type SaveResult = 'saved' | 'shared' | 'cancelled';
