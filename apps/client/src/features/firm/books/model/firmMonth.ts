import type { FirmMonthRow } from './types';

/** The steps of a month across the firm; companies with no books and months nobody opened come first. */
export const GROUPS = ['not_started', 'none', 'open', 'checked', 'approved', 'closed'] as const;
export type Group = (typeof GROUPS)[number];

export const groupOf = (row: FirmMonthRow): Group =>
  row.started ? (GROUPS.find((g) => g === row.status?.key) ?? 'none') : 'not_started';
