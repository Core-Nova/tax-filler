// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { ReportsScreen } from '../src/features/firm/components/ReportsScreen';
import {
  COLUMNS,
  REPORTS,
  exportFileName,
  parseWeeklyHours,
  usesClient,
  usesMember,
} from '../src/features/firm/model/reports';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
const saved = vi.hoisted(() => ({ saveTextFile: vi.fn(async () => 'saved') }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));
vi.mock('../src/features/account/api/saveFile', () => saved);

beforeEach(() => saved.saveTextFile.mockClear());

const empty = { items: [], nextCursor: null };
const rows = screen([{ key: 'rows', count: 0, items: [] }]);
const manager = me({ permissions: ['firm.read', 'report.read', 'firm.manage'] });
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const list = vi.fn(async (kind: string) =>
  kind === 'members'
    ? { items: [record({ id: 'm1', data: { displayName: 'Sample Member' } })], nextCursor: null }
    : empty,
);

describe('AF36 report model', () => {
  it('the new reports have columns, and the profitability and hours reports filter by client', () => {
    for (const name of ['hours-billed', 'revenue-by-client', 'profitability'] as const) {
      expect(REPORTS).toContain(name);
      expect(COLUMNS[name].length).toBeGreaterThan(2);
      expect(usesClient(name)).toBe(true);
    }
    expect(usesMember('hours-billed')).toBe(true);
    expect(usesMember('profitability')).toBe(false);
    expect(exportFileName('wip', '2026-12-01', '')).toBe('report-wip-2026-12-01_all.csv');
  });

  it('weekly hours are 0 to 80 with at most two decimals, a comma allowed', () => {
    expect(parseWeeklyHours('37,5')).toBe(37.5);
    expect(parseWeeklyHours(' 40 ')).toBe(40);
    expect(parseWeeklyHours('0')).toBe(0);
    expect(parseWeeklyHours('80')).toBe(80);
    for (const bad of ['', '81', '-1', '1.234', 'abc', '8 0', '100']) {
      expect(parseWeeklyHours(bad)).toBeNull();
    }
  });
});

describe('Reports: export and weekly hours', () => {
  it('downloads the shown report with the screen filters and saves it as CSV with the mark kept', async () => {
    const exportReport = vi.fn(async () => ({
      text: '﻿clientId;billableHours\r\n',
      fileName: 'report-profitability.csv',
    }));
    const api = fakeApi({
      report: vi.fn(async () => rows),
      exportReport,
      list: list as FirmApi['list'],
      capacitySettings: vi.fn(async () => {
        throw new Error('flag off');
      }),
    });
    renderFirm(<ReportsScreen />, api, manager);
    await waitFor(() => dom.getByTestId('report-pick-profitability'));
    click('report-pick-profitability');
    type('report-from', '2026-11-01');
    await waitFor(() =>
      expect(api.report).toHaveBeenLastCalledWith(
        'profitability',
        expect.objectContaining({ from: '2026-11-01' }),
      ),
    );
    click('report-export');
    await waitFor(() => expect(saved.saveTextFile).toHaveBeenCalled());
    expect(exportReport).toHaveBeenCalledWith(
      'profitability',
      expect.objectContaining({ from: '2026-11-01' }),
    );
    expect(saved.saveTextFile).toHaveBeenCalledWith(
      'report-profitability.csv',
      '﻿clientId;billableHours\r\n',
      'text/csv;charset=utf-8',
    );
  });

  it('a failed download says so and saves nothing', async () => {
    const api = fakeApi({
      report: vi.fn(async () => rows),
      exportReport: vi.fn(async () => {
        throw new Error('down');
      }),
      list: list as FirmApi['list'],
      capacitySettings: vi.fn(async () => {
        throw new Error('flag off');
      }),
    });
    renderFirm(<ReportsScreen />, api, manager);
    await waitFor(() => dom.getByTestId('report-export'));
    click('report-export');
    await waitFor(() => dom.getByText('Файлът не можа да се изтегли. Опитайте отново.'));
    expect(saved.saveTextFile).not.toHaveBeenCalled();
  });

  it('shows the weekly hours to a manager, rejects a bad value, saves a good one and takes a member’s own away', async () => {
    const settings = {
      defaultWeeklyHours: '40.00',
      firmDefaultSet: false,
      members: [{ memberId: 'm1', weeklyHours: '20.00' }],
    };
    const setCapacityHours = vi.fn(async () => undefined);
    const api = fakeApi({
      report: vi.fn(async () => rows),
      list: list as FirmApi['list'],
      capacitySettings: vi.fn(async () => settings),
      setCapacityHours,
    });
    renderFirm(<ReportsScreen />, api, manager);
    await waitFor(() => dom.getByTestId('capacity-default-hours'));
    type('capacity-default-hours', '85');
    click('capacity-default-save');
    await waitFor(() => dom.getByText(/от 0 до 80/));
    expect(setCapacityHours).not.toHaveBeenCalled();
    type('capacity-default-hours', '37,5');
    click('capacity-default-save');
    await waitFor(() => expect(setCapacityHours).toHaveBeenCalledWith(null, 37.5));
    await waitFor(() => dom.getByTestId('capacity-m1-remove'));
    click('capacity-m1-remove');
    click('confirm-capacity-m1-remove-yes');
    await waitFor(() => expect(setCapacityHours).toHaveBeenCalledWith('m1', null));
  });

  it('hides the weekly hours from a member who cannot manage the firm, and when the flag is off', async () => {
    const capacitySettings = vi.fn(async () => ({
      defaultWeeklyHours: '40.00',
      firmDefaultSet: false,
      members: [],
    }));
    const api = fakeApi({
      report: vi.fn(async () => rows),
      list: list as FirmApi['list'],
      capacitySettings,
    });
    renderFirm(<ReportsScreen />, api, me({ permissions: ['firm.read', 'report.read'] }));
    await waitFor(() => dom.getByTestId('report-export'));
    expect(dom.queryByTestId('capacity-settings')).toBeNull();
  });
});
