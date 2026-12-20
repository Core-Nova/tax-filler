// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { RespondScreen } from '../src/features/calendarLink/RespondScreen';
import { activeFilters } from '../src/features/firm/components/CalendarFilters';
import { CalendarScreen } from '../src/features/firm/components/CalendarScreen';
import {
  type CalendarItem,
  type CalendarMeeting,
  type CalendarView,
  CALENDAR_LAYERS,
  blankForm,
  bodyOfForm,
  daysWithItems,
  formOf,
  itemsOfDay,
  parseReminders,
  sofiaParts,
  sofiaToInstant,
  toggleLayer,
  weekDays,
} from '../src/features/firm/model/calendar';
import { renderDom } from './dom';
import { MEMBER, fakeApi, me, renderFirm, screen } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const NOW = () => new Date('2026-12-09T10:00:00Z');
const MEETING = '00000000-0000-4000-8000-0000000000c1';
const COLLEAGUE = '00000000-0000-4000-8000-0000000000a2';

const items: CalendarItem[] = [
  {
    layer: 'meetings',
    id: MEETING,
    date: '2026-12-09',
    start: '2026-12-09T08:00:00Z',
    end: '2026-12-09T09:00:00Z',
    timeZone: 'Europe/Sofia',
    title: 'Sample planning',
    status: 'scheduled',
    organiserId: MEMBER,
    response: 'needs_action',
    hasVideo: true,
  },
  { layer: 'deadlines', id: 'd1', date: '2026-12-10', title: 'Sample return', status: 'upcoming' },
  { layer: 'absences', id: 'a1', date: '2026-12-10', endDate: '2026-12-11', memberId: COLLEAGUE },
];
const view = (list: CalendarItem[] = items): CalendarView => ({
  scope: 'firm',
  from: '2026-12-07',
  to: '2026-12-13',
  layers: [...CALENDAR_LAYERS],
  items: list,
});
const meeting = (over: Partial<CalendarMeeting> = {}): CalendarMeeting => ({
  id: MEETING,
  organiserId: COLLEAGUE,
  title: 'Sample planning',
  start: '2026-12-09T08:00:00Z',
  end: '2026-12-09T09:00:00Z',
  timeZone: 'Europe/Sofia',
  videoUrl: 'https://meet.example.test/room',
  reminders: [15],
  status: 'scheduled',
  sequence: 0,
  version: 1,
  attendees: [{ accountId: MEMBER, kind: 'member', response: 'needs_action' }],
  myResponse: 'needs_action',
  ...over,
});

describe('calendar model (AF16)', () => {
  it('turns a Sofia wall-clock time into an instant, in winter and in summer, and back', () => {
    expect(sofiaToInstant('2026-12-09', '10:00')).toBe('2026-12-09T08:00:00Z');
    expect(sofiaToInstant('2027-07-01', '10:00')).toBe('2027-07-01T07:00:00Z');
    expect(sofiaParts('2027-07-01T07:00:00Z')).toEqual({ day: '2027-07-01', time: '10:00' });
    expect(sofiaParts('2026-12-09T22:30:00Z')).toEqual({ day: '2026-12-10', time: '00:30' });
    expect(sofiaToInstant('2026-02-30', '10:00')).toBeNull();
    expect(sofiaToInstant('2026-12-09', '25:00')).toBeNull();
  });

  it('puts items on their days (an absence on each day of its span) and lists the days that have something', () => {
    expect(itemsOfDay(items, '2026-12-11').map((i) => i.id)).toEqual(['a1']);
    expect(
      itemsOfDay(items, '2026-12-10')
        .map((i) => i.layer)
        .sort(),
    ).toEqual(['absences', 'deadlines']);
    expect(daysWithItems(items, weekDays('2026-12-07')).map((d) => d.day)).toEqual([
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
    ]);
  });

  it('keeps at least one layer on and the layers in their order', () => {
    expect(toggleLayer(['meetings'], 'meetings')).toEqual(['meetings']);
    expect(toggleLayer(['meetings', 'deadlines', 'absences'], 'deadlines')).toEqual([
      'meetings',
      'absences',
    ]);
    expect(toggleLayer(['absences'], 'meetings')).toEqual(['meetings', 'absences']);
  });

  it('reads reminders and refuses what the service would', () => {
    expect(parseReminders('15, 60')).toEqual([15, 60]);
    expect(parseReminders('')).toEqual([]);
    expect(parseReminders('1,2,3,4,5,6')).toBeNull();
    expect(parseReminders('20000')).toBeNull();
    expect(parseReminders('soon')).toBeNull();
  });

  it('builds the body of a form, names the first problem, and fills a form from a meeting', () => {
    const form = {
      ...blankForm('2026-12-09'),
      title: ' Sample planning ',
      videoUrl: 'https://meet.example.test/room',
    };
    expect(bodyOfForm(form)).toEqual({
      body: {
        title: 'Sample planning',
        start: '2026-12-09T07:00:00Z',
        end: '2026-12-09T08:00:00Z',
        timeZone: 'Europe/Sofia',
        reminders: [15],
        videoUrl: 'https://meet.example.test/room',
      },
    });
    expect(bodyOfForm({ ...form, title: ' ' })).toEqual({ problem: 'title' });
    expect(bodyOfForm({ ...form, day: 'x' })).toEqual({ problem: 'when' });
    expect(bodyOfForm({ ...form, endTime: '08:30' })).toEqual({ problem: 'order' });
    expect(bodyOfForm({ ...form, videoUrl: 'http://meet.example.test' })).toEqual({
      problem: 'video',
    });
    expect(bodyOfForm({ ...form, reminders: 'x' })).toEqual({ problem: 'reminders' });
    expect(formOf(meeting()).startTime).toBe('10:00');
  });
});

describe('Calendar screen (AF16)', () => {
  beforeEach(() => {
    router.push.mockReset();
    // a desktop-wide window (jsdom has none, which reads as a phone: the agenda is then the first view, see firmPhone.test.tsx)
    Object.defineProperty(document.documentElement, 'clientWidth', {
      value: 1280,
      configurable: true,
    });
    window.dispatchEvent(new Event('resize'));
  });

  it('falls back to the planner agenda while the calendar flag is off', async () => {
    const planner = vi.fn(async (_w?: string) => screen([{ key: 'items', items: [] }]));
    const calendar = vi.fn(async () => {
      throw new ApiError(404, 'not_found');
    });
    renderFirm(<CalendarScreen now={NOW} />, fakeApi({ calendar, planner }));
    await waitFor(() => dom.getByTestId('agenda-empty'));
    expect(planner).toHaveBeenCalledWith('2026-W50');
  });

  it('shows the week with its layers, switches layers and weeks, and keeps one layer on', async () => {
    const calendar = vi.fn(async (_q: unknown) => view());
    renderFirm(<CalendarScreen now={NOW} />, fakeApi({ calendar }));
    await waitFor(() => dom.getByTestId('cal-week'));
    expect(calendar).toHaveBeenCalledTimes(1);
    expect(dom.getByTestId(`cal-item-${MEETING}`).textContent).toContain('Sample planning');
    expect(dom.getByTestId('cal-item-deadlines-d1').textContent).toContain('Sample return');
    expect(dom.getByTestId('cal-day-2026-12-11').textContent).toContain('Отсъства');

    click('cal-layer-deadlines');
    await waitFor(() =>
      expect(calendar).toHaveBeenLastCalledWith(
        expect.objectContaining({
          layers: ['meetings', 'absences'],
          scope: 'firm',
          from: '2026-12-07',
        }),
      ),
    );
    click('cal-scope-me');
    await waitFor(() =>
      expect(calendar).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'me' })),
    );
    click('week-next');
    await waitFor(() =>
      expect(calendar).toHaveBeenLastCalledWith(
        expect.objectContaining({ from: '2026-12-14', to: '2026-12-20' }),
      ),
    );
    expect(dom.getByTestId('cal-layer-meetings').getAttribute('aria-pressed') ?? 'x').toBeDefined();
    click('cal-mode-agenda');
    await waitFor(() => dom.getByTestId('cal-empty'));
  });

  it('opens a meeting, answers it, and the answer is sent and the calendar read again', async () => {
    const calendar = vi.fn(async (_q: unknown) => view());
    const answerMeeting = vi.fn(async (_id: string, _r: string) =>
      meeting({ myResponse: 'accepted' }),
    );
    renderFirm(
      <CalendarScreen now={NOW} />,
      fakeApi({ calendar, calendarMeeting: vi.fn(async () => meeting()), answerMeeting }),
      me({ memberId: MEMBER }),
    );
    await waitFor(() => dom.getByTestId(`cal-item-${MEETING}`));
    click(`cal-item-${MEETING}`);
    await waitFor(() => dom.getByTestId('meeting-detail'));
    expect(dom.getByTestId('meeting-video-link').textContent).toBe(
      'https://meet.example.test/room',
    );
    click('meeting-answer-accepted');
    await waitFor(() => expect(answerMeeting).toHaveBeenCalledWith(MEETING, 'accepted'));
    await waitFor(() => expect(calendar).toHaveBeenCalledTimes(2));
  });

  it('books a meeting from the form: checks it first, then sends the body and says what the service refused', async () => {
    const calendar = vi.fn(async (_q: unknown) => view());
    const saveMeeting = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(400, 'not_member'))
      .mockResolvedValue(meeting());
    renderFirm(<CalendarScreen now={NOW} />, fakeApi({ calendar, saveMeeting }));
    await waitFor(() => dom.getByTestId('cal-new'));
    click('cal-new');
    click('meeting-save');
    expect(dom.getByTestId('meeting-problem').textContent).toContain('заглавие');
    expect(saveMeeting).not.toHaveBeenCalled();
    type('meeting-title', 'Sample call');
    click('meeting-save');
    await waitFor(() => dom.getByTestId('meeting-error'));
    expect(saveMeeting).toHaveBeenCalledWith(
      null,
      expect.objectContaining({
        title: 'Sample call',
        timeZone: 'Europe/Sofia',
        start: '2026-12-09T07:00:00Z',
      }),
    );
    click('meeting-save');
    await waitFor(() => expect(calendar).toHaveBeenCalledTimes(2));
    expect(dom.queryByTestId('meeting-form')).toBeNull();
  });
});

let calls: { url: string; body: unknown }[];
const reply = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });

describe('Calendar controls on a phone (MB15)', () => {
  beforeEach(() => {
    // jsdom has no layout width, which reads as a phone
    Object.defineProperty(document.documentElement, 'clientWidth', {
      value: 390,
      configurable: true,
    });
    window.dispatchEvent(new Event('resize'));
  });

  it('folds scope and layers into one Filters button that opens and closes them', async () => {
    const calendar = vi.fn((_q: unknown) => Promise.resolve(view()));
    renderFirm(<CalendarScreen now={NOW} />, fakeApi({ calendar }));
    await waitFor(() => dom.getByTestId('cal-filters'));
    expect(dom.queryByTestId('cal-layer-deadlines')).toBeNull();
    expect(dom.queryByTestId('cal-scope-me')).toBeNull();
    // the day/week view switch stays outside the panel
    expect(dom.getByTestId('cal-mode-week')).toBeTruthy();
    expect(dom.queryByTestId('cal-filters-count')).toBeNull();
    // the week navigation and the new-meeting button stay in the header
    expect(dom.getByTestId('week-prev')).toBeTruthy();
    expect(dom.getByTestId('cal-new')).toBeTruthy();
    const button = dom.getByTestId('cal-filters');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Филтри');

    click('cal-filters');
    expect(dom.getByTestId('cal-filters').getAttribute('aria-expanded')).toBe('true');
    click('cal-layer-deadlines');
    click('cal-scope-me');
    await waitFor(() => {
      expect(calendar).toHaveBeenLastCalledWith(
        expect.objectContaining({ layers: ['meetings', 'absences'], scope: 'me' }),
      );
    });
    // two filters are active and the count is in the name
    expect(dom.getByTestId('cal-filters-count').textContent).toBe('2');
    expect(dom.getByTestId('cal-filters').getAttribute('aria-label')).toBe('Филтри, активни: 2');
    click('cal-filters');
    expect(dom.queryByTestId('cal-layer-deadlines')).toBeNull();
    expect(dom.getByTestId('cal-filters').getAttribute('aria-expanded')).toBe('false');
  });

  it('counts a hidden layer and a non-default scope, and nothing at the defaults', () => {
    expect(activeFilters('firm', [...CALENDAR_LAYERS])).toBe(0);
    expect(activeFilters('me', [...CALENDAR_LAYERS])).toBe(1);
    expect(activeFilters('firm', ['meetings'])).toBe(2);
    expect(activeFilters('me', ['meetings'])).toBe(3);
  });
});

describe('the answer page of a mailed link (AF16)', () => {
  beforeEach(() => {
    calls = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the token once and says what was recorded', async () => {
    reply(200, { meetingId: MEETING, response: 'declined' });
    renderDom(<RespondScreen token="payload.signature" />);
    await waitFor(() => dom.getByTestId('respond-done'));
    expect(dom.getByTestId('respond-done').textContent).toContain('не идваш');
    const sent = calls.filter((c) => c.url.endsWith('/api/v1/calendar/rsvp'));
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ token: 'payload.signature' });
  });

  it('says why a link does not work, and sends nothing without a token', async () => {
    reply(410, { code: 'link_superseded', status: 410 });
    const first = renderDom(<RespondScreen token="payload.signature" />);
    await waitFor(() => dom.getByTestId('respond-failed'));
    expect(dom.getByTestId('respond-failed').textContent).toContain('променена');
    first.unmount();
    calls = [];
    renderDom(<RespondScreen token={undefined} />);
    await waitFor(() => dom.getByTestId('respond-failed'));
    expect(calls.filter((c) => c.url.endsWith('/calendar/rsvp'))).toHaveLength(0);
  });
});
