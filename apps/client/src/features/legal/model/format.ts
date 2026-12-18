import type { Language } from '../../../i18n/messages';

/** "1 декември 2026" or "1 December 2026" from a date `2026-12-01`; the raw text when it is not one. */
export function formatDay(day: string, lang: Language): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(date);
}
