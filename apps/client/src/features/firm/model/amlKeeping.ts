import type { AmlFileData, RecordEnvelope } from '@taxfiller/api-types';
import { validDay } from './reports';

/** Why a file is held: neutral codes of the service, so nothing on the screen says what led to it. */
export const HOLD_REASONS = ['firm_decision', 'legal_claim'] as const;
export type HoldReason = (typeof HOLD_REASONS)[number];

/** A later end date, or the year from whose start the period is counted; the service never takes an earlier end. */
export type AmlRetentionBody =
  { reason: 'longer_term'; keepUntil: string } | { reason: 'calendar_year'; countFrom: string };

/** An earlier review round of an AML file, as it stood when the next review began (read only). */
export interface AmlRound {
  round: number;
  closedAt: string;
  closedBy: string;
  data: AmlFileData;
}

export interface Keeping {
  keepUntil: string | undefined;
  /** The ordinary end, when a partner has set a later one. */
  baseUntil: string | undefined;
  hold: string | undefined;
}

/** How long a file is kept, from its record. */
export function keepingOf(record: RecordEnvelope): Keeping {
  const d = record.data as Partial<AmlFileData>;
  return { keepUntil: d.keepUntil, baseUntil: d.retention?.baseUntil, hold: d.hold?.reason };
}

/** The body of a later end date, or the message key of what is wrong with it. */
export function longerBody(
  day: string,
  keepUntil: string | undefined,
): { body: AmlRetentionBody } | { error: string } {
  const value = day.trim();
  if (!validDay(value)) return { error: 'firm.aml.keep.dayInvalid' };
  if (keepUntil !== undefined && value <= keepUntil) return { error: 'firm.aml.keep.dayEarlier' };
  return { body: { reason: 'longer_term', keepUntil: value } };
}

/** The body of a period counted from the start of [year], or the message key of what is wrong with it. */
export function yearBody(year: string): { body: AmlRetentionBody } | { error: string } {
  const value = year.trim();
  if (!/^20\d{2}$/.test(value)) return { error: 'firm.aml.keep.yearInvalid' };
  return { body: { reason: 'calendar_year', countFrom: `${value}-01-01` } };
}
