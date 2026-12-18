import type { RecordType } from '@taxfiller/api-types';

/** One text in both languages: Bulgarian first, then English. */
export type Copy = readonly [bg: string, en: string];

/** What one record kind is for, the screen it lives on and what each of its statuses means. */
export interface KindGuide {
  /** The workflow's name (`Jobs`). */
  name: Copy;
  what: Copy;
  /** Where its records are worked on (`/firm/pipelines`). */
  screen: string;
  /** Every status the server serves for the kind; test/workflowGuide.test.ts fails on a missing one. */
  statuses: Record<string, Copy>;
}

export type KindGuides = Partial<Record<RecordType, KindGuide>>;

/** The text of a copy in the member's language. */
export function textOf(copy: Copy, lang: string): string {
  return lang === 'en' ? copy[1] : copy[0];
}
