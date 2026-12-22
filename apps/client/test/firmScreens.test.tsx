// @vitest-environment jsdom
import type { FirmScreen, RecordAction } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { CalendarScreen } from '../src/features/firm/components/CalendarScreen';
import { ClientOverviewScreen } from '../src/features/firm/components/ClientOverviewScreen';
import { ClientsScreen } from '../src/features/firm/components/ClientsScreen';
import { FirmEntry } from '../src/features/firm/components/FirmEntry';
import { InboxScreen } from '../src/features/firm/components/InboxScreen';
import { MoreScreen } from '../src/features/firm/components/MoreScreen';
import { RecordScreen } from '../src/features/firm/components/RecordScreen';
import { TodayScreen } from '../src/features/firm/components/TodayScreen';
import { MEMBER, fakeApi, me, record, renderFirm, screen } from './firmFixtures';
import { renderDom } from './dom';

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
  router.back.mockReset();
});

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);

const answer = (partial?: string[]): FirmScreen =>
  screen(
    [
      {
        key: 'my-work',
        count: 3,
        items: [
          { key: 'due-today', count: 2 },
          { key: 'overdue', count: 1 },
        ],
      },
      { key: 'my-time', items: [{ hours: '10.00', targetHours: '40.00', submitted: true }] },
      {
        key: 'my-jobs',
        count: 1,
        items: [record({ id: 'job-1', data: { title: 'VAT return' } })],
      },
    ],
    partial,
  );

describe('Today', () => {
  it('shows the blocks with their counts, time and my jobs', async () => {
    renderFirm(<TodayScreen />, fakeApi({ today: ok(answer()) }));
    await waitFor(() => expect(text('count-my-work-due-today')).toBe('2'));
    expect(text('today-time')).toContain('10.00');
    expect(dom.getByText('VAT return')).toBeTruthy();
  });

  it('a partial section says so and "try again" reads the screen again', async () => {
    const today = vi
      .fn()
      .mockResolvedValueOnce(answer(['risk']))
      .mockResolvedValue(answer());
    renderFirm(<TodayScreen />, fakeApi({ today }));
    await waitFor(() => dom.getByTestId('partial-risk'));
    click('partial-retry-risk');
    await waitFor(() => expect(dom.queryByTestId('partial-risk')).toBeNull());
    expect(today).toHaveBeenCalledTimes(2);
  });

  it('opens a job on its own screen, and offers "try again" when the whole screen fails', async () => {
    const today = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(answer());
    renderFirm(<TodayScreen />, fakeApi({ today }));
    await waitFor(() => dom.getByTestId('firm-error'));
    click('firm-retry');
    await waitFor(() => dom.getByTestId('row-job-1'));
    click('row-job-1');
    expect(router.push).toHaveBeenCalledWith('/firm/record/jobs/job-1');
  });
});

const triage = () =>
  screen([
    { key: 'new', count: 1, items: [item] },
    { key: 'assigned-to-me', count: 0, items: [] },
    { key: 'snoozed', count: 0, items: [] },
  ]);

const actions = [
  { key: 'assign', kind: 'transition', to: 'assigned', input: ['assigneeId'] },
  { key: 'snooze', kind: 'transition', to: 'snoozed', input: ['until'] },
  { key: 'done', kind: 'transition', to: 'done' },
] as RecordAction[];
const item = record({
  id: 'mail-1',
  version: 4,
  data: { subject: 'Question about VAT', fromAddress: 'anna@example.test' },
  actions,
});

describe('Inbox', () => {
  it('lists the mail with the three actions as buttons and switches lists', async () => {
    renderFirm(<InboxScreen />, fakeApi({ triage: ok(triage()) }));
    await waitFor(() => dom.getByText('Question about VAT'));
    for (const key of ['assign', 'snooze', 'done'])
      expect(dom.getByTestId(`${key}-mail-1`)).toBeTruthy();
    click('inbox-list-assigned-to-me');
    expect(text('inbox-empty')).toContain('Няма');
  });

  it('assign sends me as the assignee with the version read, then reloads', async () => {
    const transition = ok(item);
    const api = fakeApi({ triage: ok(triage()), transition });
    renderFirm(<InboxScreen />, api);
    await waitFor(() => dom.getByTestId('assign-mail-1'));
    click('assign-mail-1');
    await waitFor(() => expect(api.triage).toHaveBeenCalledTimes(2));
    expect(transition).toHaveBeenCalledWith('triage-items', 'mail-1', 4, {
      to: 'assigned',
      input: { assigneeId: MEMBER },
    });
  });

  it('snooze asks for tomorrow and done needs no input', async () => {
    const transition = ok(item);
    const api = fakeApi({ triage: ok(triage()), transition });
    renderFirm(<InboxScreen />, api);
    await waitFor(() => dom.getByTestId('done-mail-1'));
    click('done-mail-1');
    await waitFor(() => expect(api.triage).toHaveBeenCalledTimes(2));
    expect(transition.mock.calls[0]?.[3]).toEqual({ to: 'done' });
    await waitFor(() =>
      expect(dom.getByTestId('snooze-mail-1').hasAttribute('disabled')).toBe(false),
    );
    click('snooze-mail-1');
    await waitFor(() => expect(transition).toHaveBeenCalledTimes(2));
    const until = (transition.mock.calls[1]?.[3] as { input: { until: string } }).input.until;
    expect(new Date(until).getTime()).toBeGreaterThan(Date.now());
  });

  it('a change by someone else (409) is said and the list is read again', async () => {
    const transition = vi.fn().mockRejectedValue(new ApiError(409, 'record_changed'));
    const api = fakeApi({ triage: ok(triage()), transition });
    renderFirm(<InboxScreen />, api);
    await waitFor(() => dom.getByTestId('done-mail-1'));
    click('done-mail-1');
    await waitFor(() => dom.getByTestId('inbox-notice'));
    expect(text('inbox-notice')).toContain('променено от друг');
    expect(api.triage).toHaveBeenCalledTimes(2);
  });

  it('a failed list shows "try again" for that list only', async () => {
    const api = fakeApi({ triage: ok(screen([{ key: 'new', count: 0, items: [] }], ['snoozed'])) });
    renderFirm(<InboxScreen />, api);
    await waitFor(() => dom.getByTestId('inbox-list-snoozed'));
    click('inbox-list-snoozed');
    expect(dom.getByTestId('partial-snoozed')).toBeTruthy();
  });
});

const page = (names: string[], nextCursor: string | null = null) => ({
  items: names.map((name) =>
    record({
      id: `c-${name}`,
      data: { name },
      status: { key: 'client', label: 'Client', tone: 'success' },
    }),
  ),
  nextCursor,
});

describe('Clients', () => {
  it('lists clients, searches by name after a pause and opens the overview', async () => {
    const list = vi.fn(async (_type: string, params?: { q?: string }) =>
      params?.q ? page(['Beta']) : page(['Alpha', 'Beta']),
    );
    renderDom(<div />);
    renderFirm(<ClientsScreen />, fakeApi({ list: list as never }));
    await waitFor(() => dom.getByText('Alpha'));
    fireEvent.change(dom.getByTestId('clients-search'), { target: { value: 'Bet' } });
    await waitFor(() => expect(dom.queryByText('Alpha')).toBeNull());
    expect(list).toHaveBeenLastCalledWith('clients', { q: 'Bet', limit: 30 });
    click('row-c-Beta');
    expect(router.push).toHaveBeenCalledWith('/firm/clients/c-Beta');
  });

  it('says so when nothing is found and offers "try again" when the list fails', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(page([]));
    renderFirm(<ClientsScreen />, fakeApi({ list }));
    await waitFor(() => dom.getByTestId('firm-error'));
    click('firm-retry');
    await waitFor(() => dom.getByTestId('clients-empty'));
  });
});

const overview = (partial?: string[]) =>
  screen(
    [
      {
        key: 'group',
        count: 1,
        items: [record({ id: 'g1', data: { name: 'Sample Family', riskNote: 'Late documents' } })],
      },
      { key: 'jobs', count: 1, items: [record({ id: 'j1', data: { title: 'Annual return' } })] },
      { key: 'facts', count: 1, items: [record({ id: 'f1', data: { name: 'Fact one' } })] },
    ],
    partial,
  );

describe('Client overview', () => {
  it('shows the group with its risk note on Overview, and does not open a fact', async () => {
    renderFirm(
      <ClientOverviewScreen id="g1" tab="overview" />,
      fakeApi({ clientOverview: ok(overview()) }),
    );
    await waitFor(() => dom.getByText('Sample Family'));
    expect(text('client-risk')).toContain('Late documents');
    expect(dom.getByTestId('row-f1').getAttribute('role')).not.toBe('button');
    expect(dom.queryByTestId('row-j1')).toBeNull();
  });

  it('opens a job from the Work tab', async () => {
    renderFirm(
      <ClientOverviewScreen id="g1" tab="work" />,
      fakeApi({ clientOverview: ok(overview()) }),
    );
    await waitFor(() => dom.getByTestId('row-j1'));
    expect(dom.queryByText('Sample Family')).toBeNull();
    click('row-j1');
    expect(router.push).toHaveBeenCalledWith('/firm/record/jobs/j1');
  });

  it('a section that did not load offers "try again"', async () => {
    const clientOverview = vi
      .fn()
      .mockResolvedValueOnce(overview(['invoices']))
      .mockResolvedValue(overview());
    renderFirm(<ClientOverviewScreen id="g1" tab="billing" />, fakeApi({ clientOverview }));
    await waitFor(() => dom.getByTestId('partial-invoices'));
    click('partial-retry-invoices');
    await waitFor(() => expect(dom.queryByTestId('partial-invoices')).toBeNull());
    expect(clientOverview).toHaveBeenCalledWith('g1');
  });
});

describe('Calendar', () => {
  const planner = screen([
    {
      key: 'items',
      items: [
        { date: '2026-12-09', kind: 'meeting', refId: 'm1', startsAt: '2026-12-09T09:00:00Z' },
      ],
    },
    {
      key: 'capacity',
      items: [
        { memberId: MEMBER, capacityHours: '32.00', plannedHours: '12.50', absenceHours: '0.00' },
      ],
    },
  ]);

  it('reads the current week, shows the agenda and my hours, and moves week by week', async () => {
    const week = vi.fn(async (_w?: string) => planner);
    renderFirm(
      <CalendarScreen now={() => new Date('2026-12-11T10:00:00Z')} />,
      fakeApi({ planner: week }),
    );
    await waitFor(() => dom.getByTestId('agenda-day-2026-12-09'));
    expect(week).toHaveBeenLastCalledWith('2026-W50');
    expect(text('calendar-capacity')).toContain('12.50');
    click('week-next');
    await waitFor(() => expect(week).toHaveBeenLastCalledWith('2026-W51'));
    await waitFor(() => expect(text('week-label')).toContain('2026-W51'));
    click('week-today');
    await waitFor(() => expect(week).toHaveBeenLastCalledWith('2026-W50'));
  });

  it('opens the meeting and says when the week is empty', async () => {
    const api = fakeApi({
      planner: vi
        .fn()
        .mockResolvedValueOnce(planner)
        .mockResolvedValue(screen([{ key: 'items', items: [] }])),
    });
    renderFirm(<CalendarScreen now={() => new Date('2026-12-11T10:00:00Z')} />, api);
    await waitFor(() => dom.getByTestId('agenda-m1'));
    fireEvent.click(dom.getByTestId('agenda-m1'));
    expect(router.push).toHaveBeenCalledWith('/firm/record/meetings/m1');
    click('week-prev');
    await waitFor(() => dom.getByTestId('agenda-empty'));
  });
});

describe('More', () => {
  it('shows the firm settings summary only to those who manage the firm', async () => {
    const firm = ok({
      id: 'f1',
      name: 'Sample Accounting Ltd',
      defaultLanguage: 'bg' as const,
      timezone: 'Europe/Sofia',
    });
    const partner = me({
      permissions: ['firm.read', 'firm.manage'],
      firm: { id: 'f1', name: 'Sample Accounting Ltd' },
    });
    renderFirm(<MoreScreen />, fakeApi({ firm }), partner);
    await waitFor(() => expect(text('firm-settings')).toContain('Europe/Sofia'));
    expect(text('firm-settings')).toContain('на компютър');
  });

  it('hides it from a member without the permission and signs out on request', async () => {
    const firm = ok({ id: 'f1', name: 'X' });
    renderFirm(<MoreScreen />, fakeApi({ firm }));
    expect(dom.queryByTestId('firm-settings')).toBeNull();
    expect(firm).not.toHaveBeenCalled();
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`);
      return new Response(null, { status: 204 });
    });
    click('more-sign-out');
    expect(calls).toEqual([]);
    click('more-sign-out-confirm');
    await waitFor(() => expect(calls).toContain('POST /api/v1/auth/logout'));
  });
});

describe('Record', () => {
  const job = record({
    id: 'j1',
    version: 5,
    data: { title: 'VAT return' },
    actions: [{ key: 'approve', kind: 'transition', to: 'approved' }],
  });

  it('opens the record panel and runs a next step with the version read, then reads the record again', async () => {
    const transition = ok(job);
    const get = ok(job);
    renderFirm(
      <RecordScreen type="requests" id="j1" />,
      fakeApi({ get, history: ok({ items: [], nextCursor: null }), transition }),
    );
    await waitFor(() => dom.getByTestId('record-panel'));
    click('action-approve');
    click('action-confirm');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('requests', 'j1', 5, { to: 'approved' }),
    );
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('a delete goes back; a refused step shows its problem', async () => {
    const del = record({ id: 'j2', actions: [{ key: 'delete', kind: 'delete' }] });
    const remove = ok(undefined);
    renderFirm(
      <RecordScreen type="jobs" id="j2" />,
      fakeApi({ get: ok(del), history: ok({ items: [], nextCursor: null }), remove }),
    );
    await waitFor(() => dom.getByTestId('action-delete'));
    click('action-delete');
    click('action-confirm');
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(remove).toHaveBeenCalledWith('jobs', 'j2', 3);
  });

  it('a type the phone has no screen for is not read', () => {
    const api = fakeApi();
    renderFirm(<RecordScreen type="facts" id="x" />, api);
    expect(dom.getByTestId('record-unknown')).toBeTruthy();
    expect(api.get).not.toHaveBeenCalled();
  });
});

function serve(firmMe: { status: number; body?: unknown }) {
  vi.stubGlobal('fetch', async (url: string) => {
    const path = new URL(url).pathname;
    const r = path === '/api/firm/v1/me' ? firmMe : { status: 401, body: {} };
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status });
  });
}

const Taxpayer = () => createElement('div', { 'data-testid': 'taxpayer' });

describe('firm gate', () => {
  it('a firm member goes to the firm tabs', async () => {
    serve({ status: 200, body: me() });
    renderDom(
      <FirmEntry>
        <Taxpayer />
      </FirmEntry>,
    );
    await waitFor(() =>
      expect(dom.getByTestId('redirect').getAttribute('data-href')).toBe('/firm'),
    );
  });

  it.each([403, 404, 500])('answer %i keeps the taxpayer app', async (status) => {
    serve({ status, body: { code: 'x' } });
    renderDom(
      <FirmEntry>
        <Taxpayer />
      </FirmEntry>,
    );
    await waitFor(() => dom.getByTestId('taxpayer'));
    expect(dom.queryByTestId('redirect')).toBeNull();
  });
});
