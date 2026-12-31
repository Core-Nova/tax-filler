import type { Language } from '../../../i18n/messages';

/** "24 ноември 2026, 10:15" in the person's language and time zone; the raw text when the date is not one. */
export function formatWhen(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(date);
}

/** The current device first, then the most recently used. */
export function orderSessions<T extends { current: boolean; lastSeenAt: string }>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt.localeCompare(a.lastSeenAt),
  );
}

export const EXPORT_PARTS = [
  'identity',
  'filing',
  'documents',
  'submission',
  'notifications',
  'support',
  'billing',
] as const;

export type ExportPartName = (typeof EXPORT_PARTS)[number];

export const isExportPart = (name: string): name is ExportPartName =>
  (EXPORT_PARTS as readonly string[]).includes(name);
