import { addDays } from '../../../i18n/dates';

export type CalendarLayer = 'meetings' | 'deadlines' | 'absences';
export type CalendarScope = 'firm' | 'me';
export type MeetingAnswer = 'accepted' | 'declined' | 'tentative';

export const CALENDAR_LAYERS: readonly CalendarLayer[] = ['meetings', 'deadlines', 'absences'];

/** One entry of the merged calendar (`GET /api/firm/v1/calendar`, AF16); which fields are set depends on the layer. */
export interface CalendarItem {
  layer: CalendarLayer;
  id: string;
  date: string;
  endDate?: string;
  start?: string;
  end?: string;
  timeZone?: string;
  title?: string;
  status?: string;
  clientId?: string;
  memberId?: string;
  organiserId?: string;
  response?: string;
  hasVideo?: boolean;
  ruleKey?: string;
}

export interface CalendarView {
  scope: CalendarScope;
  from: string;
  to: string;
  layers: CalendarLayer[];
  items: CalendarItem[];
}

export interface MeetingAttendee {
  accountId: string;
  kind: 'member' | 'contact';
  response: string;
  respondedAt?: string;
}

export interface CalendarMeeting {
  id: string;
  organiserId: string;
  clientId?: string;
  title: string;
  start: string;
  end: string;
  timeZone: string;
  location?: string;
  videoUrl?: string;
  reminders: number[];
  status: 'scheduled' | 'cancelled';
  sequence: number;
  version: number;
  attendees: MeetingAttendee[];
  myResponse?: string;
}

export interface MeetingBody {
  title: string;
  start: string;
  end: string;
  timeZone?: string;
  location?: string;
  videoUrl?: string;
  clientId?: string;
  attendees?: { accountId: string; kind: 'member' | 'contact' }[];
  reminders?: number[];
}

export interface CalendarQuery {
  from: string;
  to: string;
  scope: CalendarScope;
  layers: CalendarLayer[];
}

/** The seven days of the week from a Monday. */
export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** The items of one day: a meeting or deadline on its date, an absence on each day of its span; meetings in time order. */
export function itemsOfDay(items: CalendarItem[], day: string): CalendarItem[] {
  return items
    .filter((item) => day >= item.date && day <= (item.endDate ?? item.date))
    .sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.id.localeCompare(b.id));
}

/** The days that have something, in order (the agenda). */
export function daysWithItems(
  items: CalendarItem[],
  days: string[],
): { day: string; items: CalendarItem[] }[] {
  return days
    .map((day) => ({ day, items: itemsOfDay(items, day) }))
    .filter((entry) => entry.items.length > 0);
}

/** Switches one layer on or off; the last one cannot be switched off (an empty calendar would explain nothing). */
export function toggleLayer(layers: CalendarLayer[], layer: CalendarLayer): CalendarLayer[] {
  if (layers.includes(layer))
    return layers.length === 1 ? layers : layers.filter((l) => l !== layer);
  return CALENDAR_LAYERS.filter((l) => l === layer || layers.includes(l));
}

const SOFIA = 'Europe/Sofia';

function partOf(parts: Intl.DateTimeFormatPart[], type: string): number {
  return Number(parts.find((p) => p.type === type)?.value ?? '0');
}

/** The offset of Europe/Sofia from UTC, in minutes, at a moment. */
function sofiaOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: SOFIA,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const local = Date.UTC(
    partOf(parts, 'year'),
    partOf(parts, 'month') - 1,
    partOf(parts, 'day'),
    partOf(parts, 'hour'),
    partOf(parts, 'minute'),
  );
  return Math.round((local - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

const DAY_OK = /^\d{4}-\d{2}-\d{2}$/;
const TIME_OK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A wall-clock day and time in Europe/Sofia as an instant (`...Z`); null when either is not valid. */
export function sofiaToInstant(day: string, time: string): string | null {
  if (!DAY_OK.test(day) || !TIME_OK.test(time)) return null;
  const asUtc = new Date(`${day}T${time}:00Z`);
  if (Number.isNaN(asUtc.getTime()) || asUtc.toISOString().slice(0, 10) !== day) return null;
  const first = new Date(asUtc.getTime() - sofiaOffsetMinutes(asUtc) * 60_000);
  const settled = new Date(asUtc.getTime() - sofiaOffsetMinutes(first) * 60_000);
  return settled.toISOString().replace('.000Z', 'Z');
}

/** The day and `HH:MM` of an instant in Europe/Sofia (to fill the form of an existing meeting). */
export function sofiaParts(instant: string): { day: string; time: string } {
  const at = new Date(instant);
  const shifted = new Date(at.getTime() + sofiaOffsetMinutes(at) * 60_000);
  const iso = shifted.toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export interface MeetingForm {
  title: string;
  day: string;
  startTime: string;
  endTime: string;
  location: string;
  videoUrl: string;
  reminders: string;
  clientId: string;
  attendees: { accountId: string; kind: 'member' | 'contact' }[];
}

export type FormProblem = 'title' | 'when' | 'order' | 'video' | 'reminders';

/** Reminder minutes from "15, 60": up to five whole numbers from 0 to 10080; null when the text is not that. */
export function parseReminders(text: string): number[] | null {
  const parts = text
    .split(/[,;\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 5) return null;
  const minutes = parts.map((p) => (/^\d{1,5}$/.test(p) ? Number(p) : Number.NaN));
  return minutes.every((m) => m >= 0 && m <= 10080) ? minutes : null;
}

/** The request body of a form, or the first thing wrong with it (the service checks everything again). */
export function bodyOfForm(form: MeetingForm): { body: MeetingBody } | { problem: FormProblem } {
  if (form.title.trim() === '') return { problem: 'title' };
  const start = sofiaToInstant(form.day, form.startTime);
  const end = sofiaToInstant(form.day, form.endTime);
  if (!start || !end) return { problem: 'when' };
  if (end <= start) return { problem: 'order' };
  const video = form.videoUrl.trim();
  if (video !== '' && !/^https:\/\/[^\s/@]+(\/\S*)?$/i.test(video)) return { problem: 'video' };
  const reminders = parseReminders(form.reminders);
  if (!reminders) return { problem: 'reminders' };
  const body: MeetingBody = { title: form.title.trim(), start, end, timeZone: SOFIA, reminders };
  if (form.location.trim() !== '') body.location = form.location.trim();
  if (video !== '') body.videoUrl = video;
  if (form.clientId !== '') body.clientId = form.clientId;
  if (form.attendees.length > 0) body.attendees = form.attendees;
  return { body };
}

/** A form for a new meeting on a day, an hour long from 09:00. */
export function blankForm(day: string, clientId = ''): MeetingForm {
  return {
    title: '',
    day,
    startTime: '09:00',
    endTime: '10:00',
    location: '',
    videoUrl: '',
    reminders: '15',
    clientId,
    attendees: [],
  };
}

/** A form holding what a meeting has now. */
export function formOf(meeting: CalendarMeeting): MeetingForm {
  const start = sofiaParts(meeting.start);
  const end = sofiaParts(meeting.end);
  return {
    title: meeting.title,
    day: start.day,
    startTime: start.time,
    endTime: end.day === start.day ? end.time : '23:59',
    location: meeting.location ?? '',
    videoUrl: meeting.videoUrl ?? '',
    reminders: meeting.reminders.join(', '),
    clientId: meeting.clientId ?? '',
    attendees: meeting.attendees.map((a) => ({ accountId: a.accountId, kind: a.kind })),
  };
}
