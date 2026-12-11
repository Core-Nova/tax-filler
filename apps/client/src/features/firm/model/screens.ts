import type { FirmScreen, RecordEnvelope } from '@taxfiller/api-types';

export type Row = Record<string, unknown>;

/** The rows of one named section of a composed screen; empty when the section is absent. */
export function itemsOf(screen: FirmScreen, key: string): Row[] {
  return (screen.sections.find((s) => s.key === key)?.items ?? []) as Row[];
}

/** The record envelopes of a section that holds one page of records. */
export function envelopesOf(screen: FirmScreen, key: string): RecordEnvelope[] {
  return itemsOf(screen, key) as unknown as RecordEnvelope[];
}

/** The count of a section, or the number of its rows when the service sent no count. */
export function countOf(screen: FirmScreen, key: string): number {
  const section = screen.sections.find((s) => s.key === key);
  return section?.count ?? section?.items?.length ?? 0;
}

/** True when one of the named sections failed or timed out: the screen then shows "try again" for it. */
export function isPartial(screen: FirmScreen, ...names: string[]): boolean {
  return names.some((name) => screen.partial?.includes(name));
}

/** A number from an open row; 0 when it is missing or not a number. */
export function num(row: Row | undefined, key: string): number {
  const value = row?.[key];
  return typeof value === 'number' ? value : 0;
}

/** A string from an open row, or undefined. */
export function str(row: Row | undefined, key: string): string | undefined {
  const value = row?.[key];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
