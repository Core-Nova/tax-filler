import type { BffFirmApi } from '@taxfiller/api-types';

export type FirmHandBack = BffFirmApi.components['schemas']['FirmHandBack'];
export type FirmHandBackSummary = BffFirmApi.components['schemas']['FirmHandBackSummary'];

/** What the hand-back card shows: counts, and the first open task or inbox item to start from. */
export interface HandBackLines {
  from: string;
  to: string;
  tasks: number;
  tasksOpen: number;
  items: number;
  itemsOpen: number;
  /** The tasks the cover has not finished, then the rest: where "open the tasks" goes. */
  firstTask: string | undefined;
  firstItem: string | undefined;
  /** A service did not answer, so its counts may be short. */
  partial: boolean;
}

/**
 * The hand-back card of the Today screen (AF05): null when there is nothing to hand back (no recent absence, or the
 * cover took nothing), so a quiet absence shows no card. `dismissed` is the end date of the absence the member hid.
 */
export function handBackLines(
  answer: FirmHandBack | undefined,
  dismissed: string | null,
): HandBackLines | null {
  const summary = answer?.summary;
  if (!summary || summary.to === dismissed) return null;
  const tasks = summary.taskIds.length;
  const items = summary.triageItemIds.length;
  if (tasks + items === 0) return null;
  return {
    from: summary.from,
    to: summary.to,
    tasks,
    tasksOpen: summary.tasksOpen,
    items,
    itemsOpen: summary.itemsOpen,
    firstTask: summary.taskIds[0],
    firstItem: summary.triageItemIds[0],
    partial: answer.partial.length > 0,
  };
}

/** How many tasks and inbox items the detail screen resolves into titles; the rest is only counted. */
export const HAND_BACK_LIST_LIMIT = 50;

export interface HandBackRow {
  type: 'tasks' | 'triage-items';
  id: string;
  /** The record's title, or a short id when it could not be read (nothing is invented). */
  title: string;
}

/** The ids the detail screen lists (tasks first, then inbox items), at most [HAND_BACK_LIST_LIMIT] of each. */
export function handBackTargets(summary: FirmHandBackSummary): Pick<HandBackRow, 'type' | 'id'>[] {
  return [
    ...summary.taskIds.slice(0, HAND_BACK_LIST_LIMIT).map((id) => ({ type: 'tasks' as const, id })),
    ...summary.triageItemIds
      .slice(0, HAND_BACK_LIST_LIMIT)
      .map((id) => ({ type: 'triage-items' as const, id })),
  ];
}
