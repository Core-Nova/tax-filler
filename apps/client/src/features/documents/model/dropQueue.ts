/**
 * State of the files given to the drop area (dropped or chosen): one row per file with its own
 * state, so a wrong type, a file that is too large or a failed upload is shown on that file and
 * the others carry on. Pure: no React, no I/O. The upload and the checks are the ones the file
 * input of the capture sheet uses (`fileProblem`, `uploadDocument`).
 */
import type { PickedFile } from '../../../documents/io';
import { fileProblem } from '../../../documents/logic';

export type DropState = 'waiting' | 'uploading' | 'done' | 'failed';

export interface DropItem {
  id: number;
  name: string;
  state: DropState;
  /** 0 to 100 while uploading. */
  percent: number;
  /** Error code of a failed file, shown with `errorText`. */
  code?: string;
  /** Automatic repeats made so far (0 on the first try). */
  attempt?: number;
  /** Why the last automatic repeat happened (shown in the row while it waits). */
  reason?: 'network' | 'busy';
  /** A file given to a document tile: the tile's type ('other' when none); absent for the drop area. */
  slot?: string;
  /** The unreadable document a good new file replaces (tile path). */
  replaceId?: string;
  /** What the queue needs to send the file again after a reload (metadata only). */
  type?: string;
  size?: number;
  caseId?: string;
}

export type DropAction =
  | { type: 'add'; items: DropItem[] }
  | { type: 'progress'; id: number; percent: number }
  | { type: 'state'; id: number; state: DropState; code?: string }
  | { type: 'patch'; id: number; change: Partial<DropItem> }
  | { type: 'remove'; id: number }
  | { type: 'clear' };

/** Starting rows for new files: a file that fails the checks is failed at once with its reason. */
export function itemsFor(files: PickedFile[], firstId: number): DropItem[] {
  return files.map((file, i) => {
    const problem = fileProblem(file);
    const base = { id: firstId + i, name: file.name, percent: 0, type: file.type, size: file.size };
    return problem
      ? { ...base, state: 'failed' as const, code: problem }
      : { ...base, state: 'waiting' as const };
  });
}

function patch(items: DropItem[], id: number, change: Partial<DropItem>): DropItem[] {
  return items.map((item) => (item.id === id ? { ...item, ...change } : item));
}

/** Done rows go on clearing; rows still working stay. */
export function dropReducer(items: DropItem[], action: DropAction): DropItem[] {
  switch (action.type) {
    case 'add':
      return [...items, ...action.items];
    case 'progress':
      return patch(items, action.id, { percent: Math.round(action.percent) });
    case 'state': {
      const { id, state, code } = action;
      return patch(
        items,
        id,
        code ? { state, code } : { state, percent: state === 'done' ? 100 : 0 },
      );
    }
    case 'patch':
      return patch(items, action.id, action.change);
    case 'remove':
      return items.filter((i) => i.id !== action.id);
    case 'clear':
      return items.filter((i) => i.state === 'waiting' || i.state === 'uploading');
  }
}

/** The tiles that have a file on its way (waiting, repeating or sending), with the percent of each. */
export function uploadingTiles(items: DropItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of items) {
    if (i.slot !== undefined && (i.state === 'waiting' || i.state === 'uploading')) {
      out[i.slot] = i.percent;
    }
  }
  return out;
}

export interface DropSummary {
  total: number;
  done: number;
  failed: number;
  working: number;
}

function countIn(items: DropItem[], states: DropState[]): number {
  return items.filter((i) => states.includes(i.state)).length;
}

export function summarize(items: DropItem[]): DropSummary {
  return {
    total: items.length,
    done: countIn(items, ['done']),
    failed: countIn(items, ['failed']),
    working: countIn(items, ['waiting', 'uploading']),
  };
}

/**
 * One percentage for the whole list: the mean of the rows that are still going or went through.
 * Failed rows are left out (they would hold the bar back for good); 0 when nothing is left.
 */
export function overallPercent(items: DropItem[]): number {
  const live = items.filter((i) => i.state !== 'failed');
  if (live.length === 0) return 0;
  const sum = live.reduce((total, i) => total + (i.state === 'done' ? 100 : i.percent), 0);
  return Math.round(sum / live.length);
}
