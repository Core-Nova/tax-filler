import type { Language } from '../../../i18n/messages';

const MINUTE_MS = 60_000;

/**
 * The last day of a grant as a date in the person's language. A grant ends at the start of the day after its
 * last day (Europe/Sofia), so one minute is taken off before the date is read. The raw text when it is no date.
 */
export function formatLastDay(iso: string, lang: Language): string {
  const end = new Date(iso);
  if (Number.isNaN(end.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'Europe/Sofia',
  }).format(new Date(end.getTime() - MINUTE_MS));
}

/** A moment (the code of an invitation stops working) as date and time in Sofia. */
export function formatMoment(iso: string, lang: Language): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Sofia',
  }).format(at);
}

/** "2025, 2026" */
export const joinYears = (years: readonly number[]): string =>
  [...years].sort((a, b) => a - b).join(', ');
