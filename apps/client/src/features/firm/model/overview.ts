import type { FirmScreen, RecordEnvelope, RecordType } from '@taxfiller/api-types';
import { filterByEntity } from './clientFile';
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
export const ENTITY_FILTERED = ['people', 'facts', 'jobs', 'requests', 'invoices'];

/** With an entity chosen, the lists of people, facts, jobs, requests and invoices show that entity's records. */
export function overviewSections(screen: FirmScreen, entityId?: string): OverviewSection[] {
  return ['group', ...OVERVIEW_SECTIONS].map((key) => ({
    key,
    partial: isPartial(screen, key),
    items: ENTITY_FILTERED.includes(key)
      ? filterByEntity(envelopesOf(screen, key), entityId)
      : envelopesOf(screen, key),
    type: OVERVIEW_TYPES[key],
  }));
}
