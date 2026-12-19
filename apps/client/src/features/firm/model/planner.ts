import type { FirmScreen } from '@taxfiller/api-types';
import { addDays, isoWeekOf, mondayOf } from '../../../i18n/dates';
import { itemsOf, str } from './screens';

export interface AgendaItem {
  kind: string;
  refId: string;
  state?: string;
  startsAt?: string;
  /** Meetings: when the event names an end. */
  endsAt?: string;
  clientId?: string;
}

export interface AgendaDay {
  date: string;
  items: AgendaItem[];
}

export interface Capacity {
  capacityHours: string;
  plannedHours: string;
  absenceHours: string;
}

function itemOf(row: Record<string, unknown>): AgendaItem {
  const item: AgendaItem = { kind: str(row, 'kind') ?? '', refId: str(row, 'refId') ?? '' };
  const state = str(row, 'stateLabel') ?? str(row, 'state');
  const startsAt = str(row, 'startsAt');
  const endsAt = str(row, 'endsAt');
  const clientId = str(row, 'clientId');
  if (state) item.state = state;
  if (startsAt) item.startsAt = startsAt;
  if (endsAt) item.endsAt = endsAt;
  if (clientId) item.clientId = clientId;
  return item;
}

/** Timed items (meetings) first, by time; the rest keep their order. */
function byTime(a: AgendaItem, b: AgendaItem): number {
  if (a.startsAt && b.startsAt) return a.startsAt.localeCompare(b.startsAt);
  return Number(Boolean(b.startsAt)) - Number(Boolean(a.startsAt));
}

/** Planner items as an agenda: days in order, each with its items (meetings by time first). */
export function agenda(screen: FirmScreen): AgendaDay[] {
  const days = new Map<string, AgendaItem[]>();
  for (const row of itemsOf(screen, 'items')) {
    const date = str(row, 'date');
    if (!date) continue;
    days.set(date, [...(days.get(date) ?? []), itemOf(row)]);
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, items]) => ({
      date,
      items: [...items].sort(byTime),
    }));
}

/** The caller's own capacity row of the week, if the planner sent one. */
export function capacityOf(screen: FirmScreen, memberId: string): Capacity | undefined {
  const row = itemsOf(screen, 'capacity').find((r) => r.memberId === memberId);
  if (!row) return undefined;
  return {
    capacityHours: str(row, 'capacityHours') ?? '0.00',
    plannedHours: str(row, 'plannedHours') ?? '0.00',
    absenceHours: str(row, 'absenceHours') ?? '0.00',
  };
}

/** The week `offset` weeks from the one that holds `today`: its ISO name and its Monday. */
export function weekAt(today: string, offset: number): { week: string; monday: string } {
  const monday = addDays(mondayOf(today), offset * 7);
  return { week: isoWeekOf(monday), monday };
}
