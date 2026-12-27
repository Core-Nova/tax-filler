import type { Language } from './messages';

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` of a moment in UTC. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` of a moment in Europe/Sofia. */
export function sofiaDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia' }).format(date);
}

/** A date (`YYYY-MM-DD`) or moment as `dd.mm.yyyy` (bg) or `dd/mm/yyyy` (en); the raw text when it is no date. */
export function formatDate(value: string, lang: Language): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!day) return value;
  return lang === 'bg' ? `${day[3]}.${day[2]}.${day[1]}` : `${day[3]}/${day[2]}/${day[1]}`;
}

/** `HH:MM` of a moment in Europe/Sofia; empty when it is no moment. */
export function formatTime(value: string): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Sofia',
  }).format(at);
}

/** A moment as date and time in Europe/Sofia (`dd.mm.yyyy HH:MM` in bg, `dd/mm/yyyy HH:MM` in en); empty when it is no moment. */
export function formatDateTime(value: string, lang: Language): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return '';
  return `${formatDate(sofiaDay(at), lang)} ${formatTime(value)}`;
}

/** The weekday of a `YYYY-MM-DD` as a name in the person's language. */
export function weekdayName(day: string, lang: Language): string {
  return new Intl.DateTimeFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/** The date `days` after a `YYYY-MM-DD`. */
export function addDays(day: string, days: number): string {
  return isoDay(new Date(new Date(`${day}T00:00:00Z`).getTime() + days * DAY_MS));
}

/** The ISO week (`2026-W50`) of a `YYYY-MM-DD`. */
export function isoWeekOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = new Date(date.getTime() + (3 - weekday) * DAY_MS);
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.floor((thursday.getTime() - yearStart) / (7 * DAY_MS)) + 1;
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** The Monday of the week that holds `day`. */
export function mondayOf(day: string): string {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

/** Tomorrow at 09:00 as a moment in UTC (the quick "snooze" of the inbox). */
export function tomorrowMorning(now: Date): string {
  return `${addDays(isoDay(now), 1)}T09:00:00.000Z`;
}
