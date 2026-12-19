import { SAVE_TIMEOUT_MS } from '../../../api/retryPolicy';

export { SAVE_TIMEOUT_MS };

/** What the "Saved" indicator shows: nothing, saving, just saved, or waiting in the offline queue. */
export type SaveState = 'idle' | 'saving' | 'saved' | 'queued';

/** How long "Saved" stays before it is gone (it fades during the last part of this time). */
export const SAVED_VISIBLE_MS = 3000;

/** How often a waiting answer is tried again when no "back online" signal arrives. */
export const RETRY_EVERY_MS = 15000;
