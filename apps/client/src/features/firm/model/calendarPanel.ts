/** What the calendar's side panel shows: a new meeting on a day, an open meeting, or nothing. */
export type Panel = { kind: 'new'; day: string } | { kind: 'meeting'; id: string } | null;
