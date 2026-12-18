/**
 * The client booking link (AF17): what work-service answers (`/api/portal/v1/booking/...` for the contact,
 * `/api/firm/v1/booking/...` for the firm) and the small pure rules the screens use. Times are Europe/Sofia.
 */

export type SlotRole = 'lead' | 'backup' | 'team';

export interface BookingRules {
  slotMinutes: number;
  bufferMinutes: number;
  horizonWeeks: number;
  noticeHours: number;
  cancelHours: number;
}

export interface BookingSlot {
  start: string;
  end: string;
  memberId: string;
  role: SlotRole;
}

export interface BookingSlots {
  settings: BookingRules;
  timeZone: string;
  slots: BookingSlot[];
}

export interface Booking {
  id: string;
  meetingId: string;
  clientId: string;
  memberId: string;
  start: string;
  end: string;
  timeZone: string;
  status: 'booked' | 'cancelled';
  changeUntil: string;
  canChange: boolean;
}

export interface WorkInterval {
  /** ISO weekday: 1 Monday to 7 Sunday. */
  weekday: number;
  /** Minutes from midnight in Europe/Sofia. */
  startMinute: number;
  endMinute: number;
}

export interface BookingSetup {
  settings: BookingRules;
  custom: boolean;
  members: { memberId: string; intervals: WorkInterval[] }[];
}

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

const SOFIA_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Sofia',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** `YYYY-MM-DD` of a moment in Europe/Sofia; empty when it is no moment. */
export function sofiaDay(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? '' : SOFIA_DAY.format(at);
}

export interface SlotDay {
  day: string;
  slots: BookingSlot[];
}

/**
 * The slots grouped by Sofia day, earliest first; at the same start the lead comes before the backup before the rest.
 * At most [perDay] starts a day are kept (the first ones), so a long list stays readable; [more] is how many were left out.
 */
export function slotDays(slots: BookingSlot[], perDay = 12): { days: SlotDay[]; more: number } {
  const rank: Record<SlotRole, number> = { lead: 0, backup: 1, team: 2 };
  const sorted = [...slots].sort(
    (a, b) => a.start.localeCompare(b.start) || rank[a.role] - rank[b.role],
  );
  const byDay = new Map<string, BookingSlot[]>();
  for (const slot of sorted) {
    const day = sofiaDay(slot.start);
    byDay.set(day, [...(byDay.get(day) ?? []), slot]);
  }
  let more = 0;
  const days = [...byDay.entries()].map(([day, all]) => {
    more += Math.max(0, all.length - perDay);
    return { day, slots: all.slice(0, perDay) };
  });
  return { days, more };
}

/** Whether another member is free at the same start (the slot then needs its role named). */
export function sharesStart(slot: BookingSlot, slots: BookingSlot[]): boolean {
  return slots.filter((s) => s.start === slot.start).length > 1;
}

/** `H:MM` or `HH:MM` as minutes from midnight (`24:00` is 1440); null when it is no time of day. */
export function parseClock(text: string): number | null {
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(text.trim());
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return minutes <= 1440 ? minutes : null;
}

export function clockText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  return `${String(h).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** One weekday as the text the person edits: `09:00-12:00, 13:00-17:00`; empty for a day off. */
export function dayText(intervals: WorkInterval[], weekday: number): string {
  return intervals
    .filter((i) => i.weekday === weekday)
    .sort((a, b) => a.startMinute - b.startMinute)
    .map((i) => `${clockText(i.startMinute)}-${clockText(i.endMinute)}`)
    .join(', ');
}

/**
 * The intervals of one weekday typed as `09:00-12:00, 13:00-17:00`: null when a part is no time range, runs backwards,
 * overlaps another, or there are more than four. An empty text is a day off (an empty list).
 */
export function parseDay(text: string, weekday: number): WorkInterval[] | null {
  const parts = text
    .split(/[,;]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 4) return null;
  const found: WorkInterval[] = [];
  for (const part of parts) {
    const range = /^(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/.exec(part);
    const start = range ? parseClock(range[1] ?? '') : null;
    const end = range ? parseClock(range[2] ?? '') : null;
    if (start === null || end === null || end <= start) return null;
    found.push({ weekday, startMinute: start, endMinute: end });
  }
  found.sort((a, b) => a.startMinute - b.startMinute);
  for (let i = 1; i < found.length; i += 1) {
    if ((found[i]?.startMinute ?? 0) < (found[i - 1]?.endMinute ?? 0)) return null;
  }
  return found;
}

/** A whole number of [min]..[max], or null. */
export function parseWhole(text: string, min: number, max: number): number | null {
  if (!/^\d{1,3}$/.test(text.trim())) return null;
  const n = Number(text.trim());
  return n >= min && n <= max ? n : null;
}

export const LIMITS = {
  slotMinutes: [10, 240],
  bufferMinutes: [0, 120],
  horizonWeeks: [1, 12],
  noticeHours: [0, 168],
  cancelHours: [0, 168],
} as const;

/** The codes work-service gives a refused booking, mapped to the text keys the page shows. */
export function bookingProblemKey(code: string): string {
  switch (code) {
    case 'slot_unavailable':
    case 'too_late':
    case 'too_many':
    case 'cancelled':
      return `portal.booking.problem.${code}`;
    default:
      return 'portal.booking.problem.generic';
  }
}
