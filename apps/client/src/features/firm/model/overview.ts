import type { FirmScreen, RecordEnvelope, RecordType } from '@taxfiller/api-types';
import { OVERVIEW_TYPES } from './rows';
import { envelopesOf, isPartial } from './screens';

export const OVERVIEW_SECTIONS = ['entities', 'people', 'facts', 'jobs', 'requests', 'invoices'];

export interface OverviewSection {
  key: string;
  partial: boolean;
  items: RecordEnvelope[];
  /** The record type its rows open; undefined for rows that have no screen (facts). */
  type: RecordType | undefined;
}

/** The client page: the group first, then each list with its own "try again" when its service failed. */
export function overviewSections(screen: FirmScreen): OverviewSection[] {
  return ['group', ...OVERVIEW_SECTIONS].map((key) => ({
    key,
    partial: isPartial(screen, key),
    items: envelopesOf(screen, key),
    type: OVERVIEW_TYPES[key],
  }));
}
