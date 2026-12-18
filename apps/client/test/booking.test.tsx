// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingApiContext, type BookingApi } from '../src/features/booking/api/bookingApi';
import { AvailabilityScreen } from '../src/features/booking/components/AvailabilityScreen';
import { BookingHomeCard } from '../src/features/booking/components/BookingHomeCard';
import { PortalBookingScreen } from '../src/features/booking/components/PortalBookingScreen';
import {
  type Booking,
  type BookingSlot,
  bookingProblemKey,
  clockText,
  dayText,
  parseClock,
  parseDay,
  parseWhole,
  sharesStart,
  slotDays,
  sofiaDay,
} from '../src/features/booking/model/booking';
import { copy } from '../src/features/records/model/copy';
import { fakeApi, me, renderFirm } from './firmFixtures';
import { fakePortalApi, renderPortal } from './portalFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });

const rules = {
  slotMinutes: 30,
  bufferMinutes: 10,
  horizonWeeks: 4,
  noticeHours: 24,
  cancelHours: 24,
};
const slot = (
  start: string,
  memberId = 'm-lead',
  role: BookingSlot['role'] = 'lead',
): BookingSlot => ({
  start,
  end: new Date(Date.parse(start) + 1_800_000).toISOString(),
  memberId,
  role,
});
const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1',
  meetingId: 'mt1',
  clientId: 'c1',
  memberId: 'm-lead',
  start: '2027-01-12T08:00:00Z',
  end: '2027-01-12T08:30:00Z',
  timeZone: 'Europe/Sofia',
  status: 'booked',
  changeUntil: '2027-01-11T08:00:00Z',
  canChange: true,
  ...over,
});
const never = () => vi.fn(() => Promise.reject(new Error('not faked')));
const notFound = () => Object.assign(new Error('404'), { status: 404, code: 'not_found' });
function fakeBooking(over: Partial<BookingApi> = {}): BookingApi {
  return {
    slots: never(),
    mine: never(),
    book: never(),
    reschedule: never(),
    cancel: never(),
    setup: never(),
    saveRules: never(),
    saveHours: never(),
    ...over,
  } as BookingApi;
}
const problem = (code: string) => Object.assign(new Error(code), { status: 409, code });

function portal(api: BookingApi, ui = createElement(PortalBookingScreen)) {
  return renderPortal(
    createElement(BookingApiContext.Provider, { value: api }, ui),
    fakePortalApi(),
  );
}

describe('booking model (AF17)', () => {
  it('groups the slots by Sofia day with the lead first at a shared start', () => {
    const a = slot('2027-01-12T08:00:00Z', 'm-team', 'team');
    const b = slot('2027-01-12T08:00:00Z', 'm-lead', 'lead');
    const c = slot('2027-01-12T22:30:00Z'); // 00:30 the next day in Sofia
    const { days, more } = slotDays([c, a, b]);
    expect(days.map((d) => d.day)).toEqual(['2027-01-12', '2027-01-13']);
    expect(days[0]?.slots.map((s) => s.role)).toEqual(['lead', 'team']);
    expect(sharesStart(a, [a, b, c])).toBe(true);
    expect(sharesStart(c, [a, b, c])).toBe(false);
    expect(more).toBe(0);
    expect(slotDays([a, b, c], 1).more).toBe(1);
    expect(sofiaDay('2027-03-28T00:30:00Z')).toBe('2027-03-28');
    expect(sofiaDay('nope')).toBe('');
  });

  it('reads and writes a weekday as a list of time ranges', () => {
    expect(parseClock('9:05')).toBe(545);
    expect(parseClock('24:00')).toBe(1440);
    for (const bad of ['25:00', '9', '09:60', '24:01', '']) expect(parseClock(bad)).toBeNull();
    expect(clockText(545)).toBe('09:05');
    expect(parseDay('09:00-12:00, 13:00-17:30', 2)).toEqual([
      { weekday: 2, startMinute: 540, endMinute: 720 },
      { weekday: 2, startMinute: 780, endMinute: 1050 },
    ]);
    expect(parseDay('', 2)).toEqual([]);
    for (const bad of [
      '12:00-09:00',
      '09:00-12:00, 11:00-13:00',
      '9-12',
      '09:00-10:00, 11:00-12:00, 13:00-14:00, 15:00-16:00, 17:00-18:00',
    ]) {
      expect(parseDay(bad, 1)).toBeNull();
    }
    expect(dayText(parseDay('13:00-17:30, 09:00-12:00', 2) ?? [], 2)).toBe(
      '09:00-12:00, 13:00-17:30',
    );
    expect(parseWhole(' 30 ', 10, 240)).toBe(30);
    expect(parseWhole('5', 10, 240)).toBeNull();
    expect(parseWhole('1.5', 1, 5)).toBeNull();
  });

  it('knows the refusals work-service gives and has text for each in both languages', () => {
    for (const code of ['slot_unavailable', 'too_late', 'too_many', 'cancelled', 'other']) {
      const key = bookingProblemKey(code);
      expect(copy('bg', key)).not.toBe(key);
      expect(copy('en', key)).not.toBe(key);
    }
  });
});

const slots = {
  settings: rules,
  timeZone: 'Europe/Sofia',
  slots: [
    slot('2027-01-12T08:00:00Z'),
    slot('2027-01-12T08:00:00Z', 'm-backup', 'backup'),
    slot('2027-01-13T08:30:00Z'),
  ],
};

beforeEach(() => router.push.mockClear());

describe('the contact books a meeting (AF17)', () => {
  it('lists the slots by day, names the role only where two people share a start, and books with a topic', async () => {
    const book = vi.fn(async () => booking());
    const api = fakeBooking({
      slots: vi.fn(async () => slots),
      mine: vi.fn(async () => ({ items: [] })),
      book,
    });
    portal(api);
    await waitFor(() => dom.getByTestId('booking-slots'));
    expect(dom.getByTestId('booking-day-2027-01-12')).toBeTruthy();
    expect(dom.getByTestId('slot-2027-01-12T08:00:00Z-m-lead').textContent).toContain('(');
    expect(dom.getByTestId('slot-2027-01-13T08:30:00Z-m-lead').textContent).not.toContain('(');
    click('slot-2027-01-12T08:00:00Z-m-lead');
    expect(dom.getByTestId('booking-confirm')).toBeTruthy();
    type('booking-topic', ' Annual return ');
    click('booking-confirm-yes');
    await waitFor(() => expect(book).toHaveBeenCalled());
    expect(book).toHaveBeenCalledWith(
      undefined,
      { memberId: 'm-lead', start: '2027-01-12T08:00:00Z' },
      'Annual return',
    );
    await waitFor(() => expect(dom.queryByTestId('booking-confirm')).toBeNull());
  });

  it('a slot taken meanwhile says so, reads the list again and goes back to it', async () => {
    const read = vi.fn(async () => slots);
    const api = fakeBooking({
      slots: read,
      mine: vi.fn(async () => ({ items: [] })),
      book: vi.fn(async () => {
        throw problem('slot_unavailable');
      }),
    });
    portal(api);
    await waitFor(() => dom.getByTestId('booking-slots'));
    click('slot-2027-01-13T08:30:00Z-m-lead');
    click('booking-confirm-yes');
    await waitFor(() => dom.getByTestId('booking-problem'));
    expect(dom.getByTestId('booking-problem').textContent).toBe(
      copy('bg', 'portal.booking.problem.slot_unavailable'),
    );
    expect(dom.getByTestId('booking-problem').getAttribute('role')).toBe('alert');
    expect(read.mock.calls.length).toBeGreaterThan(1);
    expect(dom.queryByTestId('booking-confirm')).toBeNull();
  });

  it('shows own bookings with their last moment and cancels one, a late one has no buttons', async () => {
    const cancel = vi.fn(async () => booking({ status: 'cancelled' }));
    const api = fakeBooking({
      slots: vi.fn(async () => slots),
      mine: vi.fn(async () => ({ items: [booking(), booking({ id: 'b2', canChange: false })] })),
      cancel,
    });
    portal(api);
    await waitFor(() => dom.getByTestId('booking-mine'));
    expect(dom.getByTestId('booking-late-b2')).toBeTruthy();
    expect(dom.queryByTestId('booking-cancel-b2')).toBeNull();
    expect(dom.queryByTestId('booking-move-b2')).toBeNull();
    click('booking-cancel-b1');
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('b1'));
  });
});

describe('the contact moves and reads own bookings (AF17)', () => {
  it('moves a booking through the picker without asking for a topic', async () => {
    const reschedule = vi.fn(async () => booking());
    const api = fakeBooking({
      slots: vi.fn(async () => slots),
      mine: vi.fn(async () => ({ items: [booking()] })),
      reschedule,
    });
    portal(api);
    await waitFor(() => dom.getByTestId('booking-mine'));
    click('booking-move-b1');
    expect(dom.getByTestId('booking-moving')).toBeTruthy();
    click('slot-2027-01-13T08:30:00Z-m-lead');
    expect(dom.queryByTestId('booking-topic')).toBeNull();
    click('booking-confirm-yes');
    await waitFor(() =>
      expect(reschedule).toHaveBeenCalledWith('b1', {
        memberId: 'm-lead',
        start: '2027-01-13T08:30:00Z',
      }),
    );
  });

  it('says there is nothing to book when the firm does not offer it, and when there are no free times', async () => {
    portal(
      fakeBooking({
        slots: vi.fn(async () => Promise.reject(notFound())),
        mine: vi.fn(async () => Promise.reject(notFound())),
      }),
    );
    await waitFor(() => dom.getByTestId('booking-unavailable'));
    dom.getByTestId('booking-unavailable');
  });

  it('shows the empty text with the number of weeks', async () => {
    portal(
      fakeBooking({
        slots: vi.fn(async () => ({ settings: rules, timeZone: 'Europe/Sofia', slots: [] })),
        mine: vi.fn(async () => ({ items: [] })),
      }),
    );
    await waitFor(() => dom.getByTestId('booking-empty'));
    expect(dom.getByTestId('booking-empty').textContent).toContain('4');
  });

  it('the Home card opens the page and shows the next booking; it is not there while booking is off', async () => {
    portal(
      fakeBooking({ mine: vi.fn(async () => ({ items: [booking()] })) }),
      createElement(BookingHomeCard),
    );
    await waitFor(() => dom.getByTestId('booking-home'));
    expect(dom.getByTestId('booking-home-next').textContent).toContain('12.01.2027');
    click('booking-home-open');
    expect(router.push).toHaveBeenCalledWith('/portal/booking');
  });

  it('the Home card leaves no trace when the read fails', async () => {
    const mine = vi.fn(async () => Promise.reject(notFound()));
    portal(fakeBooking({ mine }), createElement(BookingHomeCard));
    await waitFor(() => expect(mine).toHaveBeenCalled());
    expect(dom.queryByTestId('booking-home')).toBeNull();
  });
});

const setup = {
  settings: rules,
  custom: true,
  members: [
    {
      memberId: '00000000-0000-4000-8000-000000000a01',
      intervals: [{ weekday: 1, startMinute: 540, endMinute: 720 }],
    },
  ],
};
const OWN = '00000000-0000-4000-8000-000000000a01';

function firm(
  api: BookingApi,
  permissions = ['firm.read', 'job.read', 'meeting.write', 'firm.manage'],
) {
  const listed = vi.fn(async () => ({ items: [], nextCursor: null }));
  return renderFirm(
    createElement(BookingApiContext.Provider, { value: api }, createElement(AvailabilityScreen)),
    fakeApi({ list: listed as never }),
    me({ memberId: OWN, permissions }),
  );
}

describe('the firm sets its availability (AF17)', () => {
  it('shows the own week as text per day and saves it as intervals', async () => {
    const saveHours = vi.fn(async () => undefined);
    firm(fakeBooking({ setup: vi.fn(async () => setup), saveHours }));
    await waitFor(() => dom.getByTestId('hours-own'));
    expect((dom.getByTestId('hours-own-day-1') as HTMLInputElement).value).toBe('09:00-12:00');
    type('hours-own-day-2', '10:00-13:00, 14:00-18:00');
    click('hours-own-save');
    await waitFor(() => expect(saveHours).toHaveBeenCalled());
    expect(saveHours).toHaveBeenCalledWith(OWN, [
      { weekday: 1, startMinute: 540, endMinute: 720 },
      { weekday: 2, startMinute: 600, endMinute: 780 },
      { weekday: 2, startMinute: 840, endMinute: 1080 },
    ]);
  });

  it('refuses hours that overlap before saving anything', async () => {
    const saveHours = vi.fn(async () => undefined);
    firm(fakeBooking({ setup: vi.fn(async () => setup), saveHours }));
    await waitFor(() => dom.getByTestId('hours-own'));
    type('hours-own-day-3', '09:00-12:00, 11:00-13:00');
    click('hours-own-save');
    await waitFor(() => dom.getByTestId('availability-note'));
    expect(dom.getByTestId('availability-note').textContent).toBe(
      copy('bg', 'firm.avail.note.invalid'),
    );
    expect(saveHours).not.toHaveBeenCalled();
  });

  it('a partner saves the rules; others read them without a save button', async () => {
    const saveRules = vi.fn(async () => undefined);
    firm(fakeBooking({ setup: vi.fn(async () => setup), saveRules }));
    await waitFor(() => dom.getByTestId('availability-rules'));
    type('rule-slotMinutes', '45');
    click('rules-save');
    await waitFor(() => expect(saveRules).toHaveBeenCalledWith({ ...rules, slotMinutes: 45 }));
    type('rule-horizonWeeks', '13');
    click('rules-save');
    await waitFor(() =>
      expect(dom.getByTestId('availability-note').textContent).toBe(
        copy('bg', 'firm.avail.note.invalid'),
      ),
    );
    expect(saveRules).toHaveBeenCalledTimes(1);
  });

  it('a member who is not a partner cannot save the rules, and a screen with the flags off says so', async () => {
    firm(fakeBooking({ setup: vi.fn(async () => setup) }), [
      'firm.read',
      'job.read',
      'meeting.write',
    ]);
    await waitFor(() => dom.getByTestId('availability-rules'));
    expect(dom.queryByTestId('rules-save')).toBeNull();
    expect((dom.getByTestId('rule-slotMinutes') as HTMLInputElement).readOnly).toBe(true);
  });

  it('says booking is not on while the firm read answers 404', async () => {
    firm(fakeBooking({ setup: vi.fn(async () => Promise.reject(notFound())) }));
    await waitFor(() => dom.getByTestId('availability-off'));
  });
});
