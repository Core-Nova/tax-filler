/** One signed-in device as identity-service reports it. `device` is a coarse "Browser on System" label. */
export interface SessionRow {
  id: string;
  device: string | null;
  createdAt: string;
  lastSeenAt: string;
  /** True for the device this request came from. */
  current: boolean;
}

export interface SessionList {
  sessions: SessionRow[];
}

/** The finished export: the text of the JSON file and the name to save it under. */
export interface ExportDownload {
  text: string;
  fileName: string;
}

/** What `saveTextFile` did: wrote a file (web), opened the share sheet (phone), or the person closed it. */
export type SaveResult = 'saved' | 'shared' | 'cancelled';
