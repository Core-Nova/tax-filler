import type { DueDate, PayrollLayout, RunView } from './types';

export const RUN_SECTIONS = [
  'overview',
  'inputs',
  'payslips',
  'checks',
  'declarations',
  'payments',
  'compare',
  'history',
] as const;
export type RunSection = (typeof RUN_SECTIONS)[number];

export const parseSection = (value: unknown): RunSection =>
  RUN_SECTIONS.find((s) => s === value) ?? 'overview';

/** A place in the month: a section, one payslip in it, and which close is read (none: as it stands now). */
export interface RunPlace {
  section: RunSection;
  ref?: string;
  revision?: number;
}

/** What every part of a month works on. */
export interface RunWork {
  view: RunView;
  /** The names, codes and calendar of the year; null when its rules do not answer. The month is still shown. */
  layout: PayrollLayout | null;
  due: DueDate[];
  place: RunPlace;
  go: (place: RunPlace) => void;
  reload: () => void;
  /** Goes up with every read, so the parts that load on their own follow. */
  stamp: number;
}
