// @vitest-environment jsdom
import type { RecordEnvelope, RecordType } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi, ListParams } from '../src/features/firm/api/firmApi';
import { CoveringScreen } from '../src/features/firm/components/CoveringScreen';
import { MoreScreen } from '../src/features/firm/components/MoreScreen';
import { WorkspaceFrame } from '../src/features/firm/components/WorkspaceFrame';
import { coveredParam, coveringHref, coveringRows } from '../src/features/firm/model/covering';
import { absenceRows } from '../src/features/firm/model/team';
import { MEMBER, fakeApi, me, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

const MY_MEMBERSHIP = '10000000-0000-4000-8000-000000000001';
const AWAY_MEMBERSHIP = '10000000-0000-4000-8000-000000000002';
const OTHER_MEMBERSHIP = '10000000-0000-4000-8000-000000000003';
const AWAY_ACCOUNT = '20000000-0000-4000-8000-000000000002';
const OTHER_ACCOUNT = '20000000-0000-4000-8000-000000000003';

const member = (id: string, userId: string, displayName: string) =>
  record({ id, type: 'member', data: { userId, displayName, roles: ['accountant'] } });

const MEMBERS = [
  member(MY_MEMBERSHIP, MEMBER, 'Sample Member'),
  member(AWAY_MEMBERSHIP, AWAY_ACCOUNT, 'Colleague A'),
  member(OTHER_MEMBERSHIP, OTHER_ACCOUNT, 'Colleague B'),
];

const absence = (membershipId: string, startsOn: string, endsOn: string, cover: string | null) =>
  record({
    type: 'absence',
    data: { membershipId, startsOn, endsOn, coverMembershipId: cover },
  });

const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const notFound = () => Object.assign(new Error('not found'), { code: 'not_found' });

/** A list fake: members, absences and leads as given; other types answer an empty page. */
function lists(
  absences: RecordEnvelope[],
  leads: 'on' | 'off' = 'on',
  extra: Partial<Record<RecordType, RecordEnvelope[]>> = {},
) {
  return vi.fn((type: RecordType, _params?: ListParams) => {
    if (type === 'members') return Promise.resolve(page(MEMBERS));
    if (type === 'absences') return Promise.resolve(page(absences));
    if (type === 'leads' && leads === 'off') return Promise.reject(notFound());
    return Promise.resolve(page(type === 'leads' ? [] : (extra[type] ?? [])));
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-05T09:00:00Z'));
  router.push.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

const fallback = (n: number) => `Member ${String(n)}`;

describe('who the member covers (AF05)', () => {
  it('lists the colleagues away today who named the member as cover, soonest return first', () => {
    const rows = coveringRows(
      MEMBERS,
      absenceRows([
        absence(AWAY_MEMBERSHIP, '2026-12-01', '2026-12-10', MY_MEMBERSHIP),
        absence(OTHER_MEMBERSHIP, '2026-12-04', '2026-12-06', MY_MEMBERSHIP),
      ]),
      MEMBER,
      '2026-12-05',
      fallback,
    );
    expect(rows.map((r) => [r.name, r.accountId, r.until])).toEqual([
      ['Colleague B', OTHER_ACCOUNT, '2026-12-06'],
      ['Colleague A', AWAY_ACCOUNT, '2026-12-10'],
    ]);
  });

  it('nothing for another cover, an absence not covering today, or an unknown own membership', () => {
    const absences = absenceRows([
      absence(AWAY_MEMBERSHIP, '2026-12-01', '2026-12-10', OTHER_MEMBERSHIP),
      absence(OTHER_MEMBERSHIP, '2026-12-08', '2026-12-12', MY_MEMBERSHIP),
      absence(OTHER_MEMBERSHIP, '2026-11-20', '2026-11-25', null),
    ]);
    expect(coveringRows(MEMBERS, absences, MEMBER, '2026-12-05', fallback)).toEqual([]);
    const mine = absenceRows([absence(AWAY_MEMBERSHIP, '2026-12-01', '2026-12-10', MY_MEMBERSHIP)]);
    expect(
      coveringRows(MEMBERS, mine, OTHER_ACCOUNT.replace('3', '9'), '2026-12-05', fallback),
    ).toEqual([]);
  });

  it('links to the covering page by account id, and reads only an id back', () => {
    expect(coveringHref(AWAY_ACCOUNT)).toBe(`/firm/covering?for=${AWAY_ACCOUNT}`);
    expect(coveredParam(AWAY_ACCOUNT)).toBe(AWAY_ACCOUNT);
    expect(coveredParam([AWAY_ACCOUNT])).toBe(AWAY_ACCOUNT);
    expect(coveredParam('me')).toBeUndefined();
    expect(coveredParam(undefined)).toBeUndefined();
  });
});

function frame(api: FirmApi, pathname = '/firm/inbox', coveringFor: string | null = null) {
  return renderFirm(
    <WorkspaceFrame pathname={pathname} onNavigate={router.push} coveringFor={coveringFor}>
      <div />
    </WorkspaceFrame>,
    api,
  );
}

describe('the Covering section of the sidebar (AF05)', () => {
  it('names the colleague and the end date and opens the work routed to the member', async () => {
    const list = lists([absence(AWAY_MEMBERSHIP, '2026-12-01', '2026-12-10', MY_MEMBERSHIP)]);
    frame(fakeApi({ list }));
    const row = await waitFor(() => dom.getByTestId(`nav-covering-${AWAY_MEMBERSHIP}`));
    expect(dom.getByTestId('nav-covering').textContent).toContain('Замествате');
    expect(row.textContent).toBe('Colleague A до 10.12.2026');
    fireEvent.click(row);
    expect(router.push).toHaveBeenCalledWith(`/firm/covering?for=${AWAY_ACCOUNT}`);
  });

  it('marks the row of the covering page shown', async () => {
    const list = lists([absence(AWAY_MEMBERSHIP, '2026-12-01', '2026-12-10', MY_MEMBERSHIP)]);
    frame(fakeApi({ list }), '/firm/covering', AWAY_ACCOUNT);
    const row = await waitFor(() => dom.getByTestId(`nav-covering-${AWAY_MEMBERSHIP}`));
    expect(row.getAttribute('aria-current')).toBe('page');
  });

  it('is hidden when there is nothing to cover', async () => {
    const list = lists([absence(AWAY_MEMBERSHIP, '2026-12-01', '2026-12-10', OTHER_MEMBERSHIP)]);
    frame(fakeApi({ list }));
    await waitFor(() => {
      expect(list).toHaveBeenCalledWith('absences', { limit: 100 });
    });
    await waitFor(() => dom.getByTestId('workspace-sidebar'));
    expect(dom.queryByTestId('nav-covering')).toBeNull();
  });
});

describe('More on the phone: Covering and onboarding', () => {
  it('shows Covering while the member covers a colleague, and opens the routed work', async () => {
    const list = lists([absence(AWAY_MEMBERSHIP, '2026-12-01', '2026-12-10', MY_MEMBERSHIP)]);
    renderFirm(<MoreScreen />, fakeApi({ list }), me({ permissions: ['firm.read'] }));
    const row = await waitFor(() => dom.getByTestId(`more-covering-${AWAY_MEMBERSHIP}`));
    expect(dom.getByTestId('more-covering').textContent).toContain('Замествате');
    fireEvent.click(row);
    expect(router.push).toHaveBeenCalledWith(`/firm/covering?for=${AWAY_ACCOUNT}`);
  });

  it('no Covering card when nobody is away', async () => {
    const list = lists([]);
    renderFirm(<MoreScreen />, fakeApi({ list }), me({ permissions: ['firm.read'] }));
    await waitFor(() => {
      expect(list).toHaveBeenCalledWith('absences', { limit: 100 });
    });
    await waitFor(() => dom.getByTestId('more-team'));
    expect(dom.queryByTestId('more-covering')).toBeNull();
  });

  it('lists onboarding with client.read when the CRM answers, and opens the board', async () => {
    const list = lists([]);
    renderFirm(
      <MoreScreen />,
      fakeApi({ list }),
      me({ permissions: ['firm.read', 'client.read'] }),
    );
    fireEvent.click(await waitFor(() => dom.getByTestId('more-onboarding')));
    expect(router.push).toHaveBeenCalledWith('/firm/onboarding');
    expect(list).toHaveBeenCalledWith('leads', { limit: 1 });
  });

  it('no onboarding entry with the firm.crm flag off (404) or without client.read', async () => {
    const off = lists([], 'off');
    const view = renderFirm(
      <MoreScreen />,
      fakeApi({ list: off }),
      me({ permissions: ['firm.read', 'client.read'] }),
    );
    await waitFor(() => {
      expect(off).toHaveBeenCalledWith('leads', { limit: 1 });
    });
    await waitFor(() => dom.getByTestId('more-engagements'));
    expect(dom.queryByTestId('more-onboarding')).toBeNull();
    view.unmount();

    const list = lists([]);
    renderFirm(<MoreScreen />, fakeApi({ list }), me({ permissions: ['firm.read'] }));
    await waitFor(() => dom.getByTestId('more-team'));
    expect(dom.queryByTestId('more-onboarding')).toBeNull();
    expect(list).not.toHaveBeenCalledWith('leads', expect.anything());
  });
});

describe('the covering page (AF05)', () => {
  it('lists the tasks, jobs and inbox items routed to the member for the colleague', async () => {
    const task = record({ type: 'task', data: { title: 'Routed task' } });
    const item = record({ type: 'triage-item', data: { subject: 'Routed mail' } });
    const list = lists(
      [absence(AWAY_MEMBERSHIP, '2026-12-01', '2026-12-10', MY_MEMBERSHIP)],
      'on',
      { tasks: [task], 'triage-items': [item] },
    );
    renderFirm(<CoveringScreen accountId={AWAY_ACCOUNT} />, fakeApi({ list }));
    await waitFor(() => dom.getByTestId(`covering-open-${task.id}`));
    for (const type of ['tasks', 'jobs', 'triage-items']) {
      expect(list).toHaveBeenCalledWith(type, { coveredFor: AWAY_ACCOUNT, limit: 50 });
    }
    expect(dom.getByTestId('covering-tasks').textContent).toContain('Routed task');
    await waitFor(() => dom.getByTestId('covering-jobs-empty'));
    await waitFor(() => {
      expect(dom.getByTestId('firm-title').textContent).toBe('Замествате Colleague A');
    });
    expect(dom.getByTestId('covering-period').textContent).toContain('10.12.2026');
    fireEvent.click(dom.getByTestId(`covering-open-${item.id}`));
    expect(router.push).toHaveBeenCalledWith(`/firm/record/triage-items/${item.id}`);
  });

  it('without a colleague in the address it lists nothing', () => {
    const list = lists([]);
    renderFirm(<CoveringScreen accountId={undefined} />, fakeApi({ list }));
    expect(dom.getByTestId('covering-none')).toBeTruthy();
    expect(list).not.toHaveBeenCalledWith('tasks', expect.anything());
  });
});
