/** A date typed as `5.11.2026`, `05/11/2026` or `2026-11-05` as `YYYY-MM-DD`; null when it is no calendar day. */
export function parseDay(typed: string): string | null {
  const text = typed.trim();
  const local = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text);
  const day = local
    ? `${local[3] ?? ''}-${(local[2] ?? '').padStart(2, '0')}-${(local[1] ?? '').padStart(2, '0')}`
    : text;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const at = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : null;
}

/** A stored day as a person types it: `05.11.2026`; empty for none. */
export const typedDay = (day: string | null | undefined): string =>
  day ? `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}` : '';
