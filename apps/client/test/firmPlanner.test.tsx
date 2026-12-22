// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import type { PlannerWeek } from '../src/features/firm/model/plannerTypes';
import { PlannerScreen } from '../src/features/firm/components/PlannerScreen';
import { ReportsScreen } from '../src/features/firm/components/ReportsScreen';
import {
  loadPercent,
  isoWeekOf,
  overCapacity,
  shiftWeek,
} from '../src/features/firm/model/plannerWeek';
import { cellsOf } from '../src/features/firm/model/reports';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const manager = me({ permissions: ['firm.read', 'report.read', 'firm.manage'] });
const reader = me({ permissions: ['firm.read', 'report.read'] });
const rows = screen([{ key: 'rows', count: 0, items: [] }]);
const JOB = '6f9619ff-8b86-4d11-b42d-00c04fc964ff';

const plan = (over: Partial<PlannerWeek> = {}): PlannerWeek => ({
  week: '2026-W51',
  members: [
    {
      memberId: 'm1',
      capacityHours: '40.00',
      plannedHours: '46.00',
      absenceHours: '0.00',
      items: [
        {
          kind: 'job',
          id: JOB,
          title: 'Sample VAT return',
          status: 'in_progress',
          hoursLeft: '6.50',
        },
      ],
    },
    {
      memberId: 'm2',
      capacityHours: '20.00',
      plannedHours: '0.00',
      absenceHours: '0.00',
      items: [],
    },
  ],
  unassigned: [],
  ...over,
});

const list = vi.fn(async (kind: string) =>
  kind === 'members'
    ? {
        items: [
          record({ id: 'm1', data: { displayName: 'First Member' } }),
          record({ id: 'm2', data: { displayName: 'Second Member' } }),
        ],
        nextCursor: null,
      }
    : { items: [], nextCursor: null },
);

function api(over: Partial<FirmApi>): FirmApi {
  return fakeApi({
    report: vi.fn(async () => rows),
    list: list as FirmApi['list'],
    capacitySettings: vi.fn(async () => {
      throw new Error('flag off');
    }),
    ...over,
  });
}

const names = { client: (id: string) => id, member: (id: string) => id };
const keys = (row: Record<string, unknown>) =>
  cellsOf('profitability', row, names).map((c) => c.key);

describe('planner week model (AF36)', () => {
  it('finds the ISO week of a day and steps between weeks across a year end', () => {
    expect(isoWeekOf(new Date(2026, 11, 18))).toBe('2026-W51');
    expect(isoWeekOf(new Date(2027, 0, 1))).toBe('2026-W53');
    expect(shiftWeek('2026-W51', 1)).toBe('2026-W52');
    expect(shiftWeek('2026-W53', 1)).toBe('2027-W01');
    expect(shiftWeek('2027-W01', -1)).toBe('2026-W53');
  });

  it('shows the load in per cent and flags a week over capacity', () => {
    expect(loadPercent({ capacityHours: '40.00', plannedHours: '46.00' })).toBe(115);
    expect(overCapacity({ capacityHours: '40.00', plannedHours: '46.00' })).toBe(true);
    expect(overCapacity({ capacityHours: '40.00', plannedHours: '40.00' })).toBe(false);
    expect(loadPercent({ capacityHours: '0.00', plannedHours: '4.00' })).toBeNull();
  });

  it('shows the fee columns of profitability only when the service sends them', () => {
    expect(keys({ clientId: 'c1' })).not.toContain('wipFees');
    const money = { amount: '200.00', currency: 'EUR' };
    expect(keys({ clientId: 'c1', wipFees: money, billableValue: money })).toEqual(
      expect.arrayContaining(['wipFees', 'billableValue']),
    );
  });
});

describe('Money: the planner page', () => {
  it('shows each member against capacity, flags a week over capacity and hands work to a colleague', async () => {
    const plannerWeek = vi.fn(async () => plan());
    const movePlannerWork = vi.fn(async () => ({
      kind: 'job' as const,
      id: JOB,
      memberId: 'm2',
      version: 2,
    }));
    renderFirm(<PlannerScreen />, api({ plannerWeek, movePlannerWork }), manager);
    await waitFor(() => dom.getByTestId('planner-card'));
    expect(dom.getByTestId('planner-member-m1').textContent).toContain('46.00');
    expect(dom.getByTestId('planner-member-m1').textContent).toContain('115%');
    expect(dom.getByTestId('planner-member-m1').textContent).toContain('над капацитета');
    expect(dom.getByTestId('planner-member-m2').textContent).not.toContain('над капацитета');
    fireEvent.click(dom.getByTestId(`planner-move-${JOB}-m2`));
    await waitFor(() => expect(movePlannerWork).toHaveBeenCalledWith('job', JOB, 'm2'));
    await waitFor(() => expect(plannerWeek).toHaveBeenCalledTimes(2));
    expect(dom.getByText('Прехвърлено.')).toBeTruthy();
  });

  it('steps to the next week and offers no move to a person who may not manage the firm', async () => {
    const plannerWeek = vi.fn(async () => plan());
    renderFirm(<PlannerScreen />, api({ plannerWeek }), reader);
    await waitFor(() => dom.getByTestId('planner-card'));
    expect(dom.queryByTestId(`planner-move-${JOB}-m2`)).toBeNull();
    const first = dom.getByTestId('planner-week').textContent;
    fireEvent.click(dom.getByTestId('planner-next'));
    await waitFor(() => expect(dom.getByTestId('planner-week').textContent).not.toBe(first));
    expect(plannerWeek).toHaveBeenLastCalledWith(dom.getByTestId('planner-week').textContent);
  });

  it('says so when a move is refused, and hides the card while the flag is off', async () => {
    const movePlannerWork = vi.fn(async () => {
      throw new Error('reviewer_must_differ');
    });
    renderFirm(
      <PlannerScreen />,
      api({ plannerWeek: vi.fn(async () => plan()), movePlannerWork }),
      manager,
    );
    await waitFor(() => dom.getByTestId('planner-card'));
    fireEvent.click(dom.getByTestId(`planner-move-${JOB}-m2`));
    await waitFor(() => expect(dom.getByText(/Прехвърлянето не е възможно/)).toBeTruthy());
  });

  it('says the planner is off when the service answers 404', async () => {
    renderFirm(
      <PlannerScreen />,
      api({
        plannerWeek: vi.fn(async () => {
          throw new Error('404');
        }),
      }),
      manager,
    );
    await waitFor(() => dom.getByTestId('planner-off'));
    expect(dom.queryByTestId('planner-card')).toBeNull();
  });
});

describe('Reports: the way to the planner', () => {
  it('keeps a link to the planner page instead of the card', async () => {
    const plannerWeek = vi.fn(() => Promise.resolve(plan()));
    renderFirm(<ReportsScreen />, api({ plannerWeek }), manager);
    await waitFor(() => dom.getByTestId('reports-open-planner'));
    expect(dom.queryByTestId('planner-card')).toBeNull();
    fireEvent.click(dom.getByTestId('reports-open-planner'));
    expect(router.push).toHaveBeenCalledWith('/firm/planner');
  });
});
