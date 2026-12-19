// @vitest-environment jsdom
import type { FirmScreen } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarScreen } from '../src/features/firm/components/CalendarScreen';
import { TodayScreen } from '../src/features/firm/components/TodayScreen';
import { fakeApi, record, renderFirm, screen } from './firmFixtures';

// Only the date is fixed, so a test gives the same result at any hour; timers stay real.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => {
  router.push.mockReset();
});

const CLIENT = '7b1d9c3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent;
const answers = (value: unknown) => vi.fn().mockResolvedValue(value);

const clients = () =>
  answers({
    items: [record({ id: CLIENT, type: 'client', data: { name: 'Sample Client Ltd' } })],
    nextCursor: null,
  });

const base = (partial?: string[]): FirmScreen =>
  screen(
    [
      { key: 'my-work', count: 0, items: [{ key: 'due-today', count: 0 }] },
      { key: 'my-time', items: [{ hours: '10.00', targetHours: '40.00', submitted: true }] },
    ],
    partial,
  );

function withMeetings(items: Record<string, unknown>[], partial?: string[]): FirmScreen {
  const today = base(partial);
  return {
    ...today,
    sections: [...today.sections, { key: 'meetings', count: items.length, items }],
  };
}

describe('Today: meetings', () => {
  it('lists the meetings with time range, client and status, and opens one', async () => {
    const today = withMeetings([
      {
        meetingId: 'm1',
        clientId: CLIENT,
        start: '2026-12-19T07:00:00Z',
        end: '2026-12-19T07:30:00Z',
        status: 'scheduled',
        statusLabel: 'Scheduled',
      },
    ]);
    renderFirm(<TodayScreen />, fakeApi({ today: answers(today), list: clients() }));
    await waitFor(() => dom.getByTestId('today-meeting-m1'));
    await waitFor(() => {
      expect(text('today-meeting-m1')).toContain('Sample Client Ltd');
    });
    expect(text('today-meeting-m1')).toContain('09:00–09:30');
    expect(text('today-meeting-m1')).toContain('Scheduled');
    expect(dom.getByRole('heading', { name: /Срещи днес|Meetings today/ })).toBeTruthy();
    expect(dom.getByTestId('today-meeting-m1').getAttribute('role')).toBe('button');
    click('today-meeting-m1');
    expect(router.push).toHaveBeenCalledWith('/firm/record/meetings/m1');
  });

  it('says so when there are no meetings', async () => {
    renderFirm(<TodayScreen />, fakeApi({ today: answers(withMeetings([])) }));
    expect(await dom.findByTestId('today-meetings-empty')).toBeTruthy();
  });

  it('a failed part offers "try again" and reads the screen again', async () => {
    const today = vi
      .fn()
      .mockResolvedValueOnce(base(['meetings']))
      .mockResolvedValue(withMeetings([]));
    renderFirm(<TodayScreen />, fakeApi({ today }));
    await waitFor(() => dom.getByTestId('partial-meetings'));
    click('partial-retry-meetings');
    await waitFor(() => dom.getByTestId('today-meetings-empty'));
    expect(today).toHaveBeenCalledTimes(2);
  });
});

describe('Calendar: meetings', () => {
  it('shows a meeting with its time range, client and state', async () => {
    const planner = screen([
      {
        key: 'items',
        items: [
          {
            date: '2026-12-09',
            kind: 'meeting',
            refId: 'm1',
            clientId: CLIENT,
            stateLabel: 'Scheduled',
            startsAt: '2026-12-09T07:00:00Z',
            endsAt: '2026-12-09T07:30:00Z',
          },
        ],
      },
    ]);
    renderFirm(
      <CalendarScreen now={() => new Date('2026-12-11T10:00:00Z')} />,
      fakeApi({ planner: answers(planner), list: clients() }),
    );
    await waitFor(() => {
      expect(text('agenda-m1')).toContain('Sample Client Ltd');
    });
    expect(text('agenda-m1')).toContain('09:00–09:30');
    expect(text('agenda-m1')).toContain('Scheduled');
  });
});
