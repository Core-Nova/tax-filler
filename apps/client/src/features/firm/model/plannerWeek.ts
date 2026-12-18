import type { PlannerMember } from '../api/plannerTypes';

const DAY_MS = 86_400_000;

/** The ISO week (`2026-W51`) a calendar day falls in; the day is read as UTC so the time zone never moves it. */
export function isoWeekOf(date: Date): string {
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** The week [step] weeks before or after [week] (a negative step goes back). */
export function shiftWeek(week: string, step: number): string {
  const [year = 0, number = 1] = week.split('-W').map(Number);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() || 7) - 1) * DAY_MS);
  const target = new Date(monday.getTime() + ((number - 1) * 7 + step * 7) * DAY_MS);
  return isoWeekOf(new Date(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate()));
}

/** Planned hours as a share of capacity, in whole per cent; none when there is no capacity to compare with. */
export function loadPercent(member: Pick<PlannerMember, 'capacityHours' | 'plannedHours'>) {
  const capacity = Number(member.capacityHours);
  if (!(capacity > 0)) return null;
  return Math.round((Number(member.plannedHours) / capacity) * 100);
}

/** True when more is planned than the member's capacity: the week needs work moved to someone else. */
export function overCapacity(member: Pick<PlannerMember, 'capacityHours' | 'plannedHours'>) {
  return Number(member.plannedHours) > Number(member.capacityHours);
}
