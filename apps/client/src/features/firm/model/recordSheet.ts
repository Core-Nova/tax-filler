import type { RecordAction, RecordEnvelope, RecordType } from '@taxfiller/api-types';
import { itemRef } from './inbox';
import { jobRef } from './jobReview';
import { openableType } from '../../../api/openableTypes';

/** The search parameter that carries the open record of the side sheet: `record=<type>:<id>` (AF45). */
export const SHEET_PARAM = 'record';

export const SHEET_TABS = ['details', 'comments', 'history', 'how'] as const;
export type SheetTab = (typeof SHEET_TABS)[number];

export interface SheetTarget {
  type: RecordType;
  id: string;
}

const ID = /^[A-Za-z0-9-]{1,64}$/;

/** The record a `record` parameter names, or null when it is missing, malformed or a type with no screen. */
export function parseSheet(value: string | string[] | undefined): SheetTarget | null {
  const text = Array.isArray(value) ? value[0] : value;
  if (!text) return null;
  const [type, id, ...rest] = text.split(':');
  const known = openableType(type);
  if (!known || !id || rest.length > 0 || !ID.test(id)) return null;
  return { type: known, id };
}

/** The address of a list with the sheet open on one record. */
export function sheetHref(pathname: string, type: string, id: string): string {
  return `${pathname}?${SHEET_PARAM}=${encodeURIComponent(`${type}:${id}`)}`;
}

/** Where a record opens: over the list in the wide frame, on its own full screen everywhere else. */
export function recordHref(framed: boolean, pathname: string, type: string, id: string): string {
  return framed ? sheetHref(pathname, type, id) : `/firm/record/${type}/${id}`;
}

/** Record types with a comment thread the client already reads (a job's, an inbox item's); the others have none. */
export function commentRef(type: RecordType, id: string): string | null {
  if (type === 'jobs') return jobRef(id);
  if (type === 'triage-items') return itemRef(id);
  return null;
}

/** The moves the server allows now, for the "How it works" tab: transitions and commands, in the server's order. */
export function nextSteps(record: RecordEnvelope): RecordAction[] {
  return record.actions.filter((a) => a.kind === 'transition' || a.kind === 'command');
}
