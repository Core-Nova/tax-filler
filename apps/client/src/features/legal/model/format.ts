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

/** The name of a saved legal text: `terms-2026-12.bg.md` (only letters, digits and dashes from the version). */
export function legalFileName(document: string, version: string, language: string): string {
  const safe = version.replace(/[^0-9A-Za-z-]/g, '-');
  return `${document}-${safe}.${language === 'en' ? 'en' : 'bg'}.md`;
}
