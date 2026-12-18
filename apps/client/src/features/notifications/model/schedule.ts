import type { AccountNotificationPreferences } from '@taxfiller/api-types';

/** The hours (Europe/Sofia) the daily digest can be sent from. */
export const DIGEST_HOURS = [7, 8, 9, 12, 18] as const;

export const DEFAULT_DIGEST_HOUR = 8;

export interface DigestForm {
  enabled: boolean;
  hour: number;
}

/** The digest as saved; the hour is the default while it is off, so switching it on has a value. */
export function digestFormOf(prefs: Pick<AccountNotificationPreferences, 'digest'>): DigestForm {
  const d = prefs.digest;
  return { enabled: d?.enabled === true, hour: d?.hour ?? DEFAULT_DIGEST_HOUR };
}

/** The change to send, or undefined when the form equals what is saved. */
export function digestChange(
  prefs: Pick<AccountNotificationPreferences, 'digest'>,
  form: DigestForm | null,
): { enabled: boolean; hour?: number } | undefined {
  if (!form) return undefined;
  const saved = digestFormOf(prefs);
  if (form.enabled === saved.enabled && (!form.enabled || form.hour === saved.hour))
    return undefined;
  return form.enabled ? { enabled: true, hour: form.hour } : { enabled: false };
}

export interface QuietHoursForm {
  enabled: boolean;
  start: string;
  end: string;
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export const quietFormOf = (
  prefs: Pick<AccountNotificationPreferences, 'quietHours'>,
): QuietHoursForm => ({
  enabled: prefs.quietHours.enabled,
  start: prefs.quietHours.start ?? '22:00',
  end: prefs.quietHours.end ?? '07:00',
});

/** Two different times of the day, or off. */
export const quietValid = (f: QuietHoursForm) =>
  !f.enabled || (CLOCK.test(f.start) && CLOCK.test(f.end) && f.start !== f.end);

export const quietBody = (f: QuietHoursForm) =>
  f.enabled ? { enabled: true, start: f.start, end: f.end } : { enabled: false };

/** The label of a mute: its kind and the first eight characters of its id (an id, never a name). */
export const shortId = (id: string) => id.slice(0, 8);
