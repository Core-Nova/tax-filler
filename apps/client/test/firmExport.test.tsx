// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { Linking } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { FirmExportCard } from '../src/features/firm/components/FirmExportCard';
import {
  type FirmExport,
  POLL_MS,
  actionProblem,
  exportRunning,
  loadOutcome,
  pollInterval,
  progressOf,
  shownExport,
  statusLine,
} from '../src/features/firm/model/firmExport';
import { copy } from '../src/i18n/copy';
import { firmExportMessages } from '../src/i18n/firmExportMessages';
import { fakeApi, me, renderFirm } from './firmFixtures';

afterEach(() => vi.restoreAllMocks());

const PARTNER = me({ permissions: ['firm.read', 'client.offboard'] });
const bg = (key: string, values?: Record<string, string>) => copy('bg', key, values);
const click = (id: string): void => {
  fireEvent.click(dom.getByTestId(id));
};
const text = (id: string) => dom.getByTestId(id).textContent;

function made(over: Partial<FirmExport> = {}): FirmExport {
  return {
    id: '00000000-0000-4000-8000-0000000000e1',
    status: 'ready',
    requestedBy: 'member',
    createdAt: '2026-12-10T10:00:00Z',
    updatedAt: '2026-12-10T10:30:00Z',
    clientsTotal: 12,
    clientsDone: 12,
    clientsLeftOut: 0,
    expiresAt: '2026-12-17T10:30:00Z',
    ...over,
  };
}

const listOf = (...items: FirmExport[]): Partial<FirmApi> => ({
  firmExports: vi.fn(() => Promise.resolve({ items })),
});

describe('firm export model (AF27)', () => {
  it('knows which exports are still being made and shows the running one first', () => {
    expect(exportRunning(made({ status: 'queued' }))).toBe(true);
    expect(exportRunning(made({ status: 'running' }))).toBe(true);
    expect(exportRunning(made())).toBe(false);
    expect(exportRunning(null)).toBe(false);
    const newest = made({ id: 'a', status: 'failed' });
    const running = made({ id: 'b', status: 'running' });
    expect(shownExport([newest, running])?.id).toBe('b');
    expect(shownExport([newest])?.id).toBe('a');
    expect(shownExport([])).toBeNull();
    expect(shownExport(undefined)).toBeNull();
  });

  it('polls only while an export is queued or running', () => {
    expect(pollInterval([made({ status: 'queued' })])).toBe(POLL_MS);
    expect(pollInterval([made({ status: 'running' })])).toBe(POLL_MS);
    expect(pollInterval([made()])).toBe(false);
    expect(pollInterval([])).toBe(false);
    expect(pollInterval(undefined)).toBe(false);
  });

  it('counts clients and keeps the bar between 0 and 100', () => {
    expect(progressOf(made({ clientsTotal: 12, clientsDone: 3 }))).toEqual({
      done: 3,
      total: 12,
      percent: 25,
    });
    expect(progressOf(made({ clientsTotal: 0, clientsDone: 0 })).percent).toBe(0);
    expect(progressOf(made({ clientsTotal: 4, clientsDone: 9 })).percent).toBe(100);
  });

  it('says every state and every failure in its own words', () => {
    expect(statusLine(made())).toEqual({
      key: 'firm.fexp.status.ready',
      values: { date: '2026-12-17' },
    });
    expect(statusLine(made({ status: 'expired' })).key).toBe('firm.fexp.status.expired');
    expect(statusLine(made({ status: 'failed', failure: 'too_large' })).key).toBe(
      'firm.fexp.failed.too_large',
    );
    expect(statusLine(made({ status: 'failed', failure: 'timed_out' })).key).toBe(
      'firm.fexp.failed.timed_out',
    );
    expect(statusLine(made({ status: 'failed', failure: null })).key).toBe(
      'firm.fexp.failed.build_failed',
    );
    for (const lang of ['bg', 'en'] as const) {
      for (const key of Object.keys(firmExportMessages[lang])) {
        expect(copy(lang, key)).not.toBe(key);
      }
    }
    expect(Object.keys(firmExportMessages.bg).sort((a, b) => a.localeCompare(b))).toEqual(
      Object.keys(firmExportMessages.en).sort((a, b) => a.localeCompare(b)),
    );
  });

  it('hides on 404 and 403, and treats a running export on start as no failure', () => {
    expect(loadOutcome(new ApiError(404, 'not_found'))).toBe('hidden');
    expect(loadOutcome(new ApiError(403, 'partner_only'))).toBe('hidden');
    expect(loadOutcome(new ApiError(502, 'upstream_unavailable'))).toBe('failed');
    expect(actionProblem(new ApiError(409, 'export_running'))).toBe('running');
    expect(actionProblem(new ApiError(409, 'export_expired'))).toBe('firm.fexp.notReady');
    expect(actionProblem(new ApiError(403, 'partner_only'))).toBe('firm.fexp.partnerOnly');
    expect(actionProblem(new ApiError(404, 'not_found'))).toBe('firm.fexp.gone');
    expect(actionProblem(new Error('x'))).toBe('firm.fexp.problem');
  });
});

describe('firm export card (AF27)', () => {
  it('is not shown to a member without client.offboard, and does not ask', () => {
    const firmExports = vi.fn(() => Promise.resolve({ items: [made()] }));
    renderFirm(<FirmExportCard />, fakeApi({ firmExports }), me({ permissions: ['firm.read'] }));
    expect(dom.queryByTestId('fexp')).toBeNull();
    expect(firmExports).not.toHaveBeenCalled();
  });

  it('is hidden while the flag is off (404)', async () => {
    const firmExports = vi.fn(() => Promise.reject(new ApiError(404, 'not_found')));
    renderFirm(<FirmExportCard />, fakeApi({ firmExports }), PARTNER);
    await waitFor(() => {
      expect(firmExports).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(dom.queryByTestId('fexp')).toBeNull();
    });
    expect(dom.queryByTestId('fexp-load-failed')).toBeNull();
  });

  it('starts only after the confirm step, which says what it holds and how long it is kept', async () => {
    const startFirmExport = vi.fn(() =>
      Promise.resolve(made({ status: 'queued', clientsDone: 0 })),
    );
    renderFirm(<FirmExportCard />, fakeApi({ ...listOf(), startFirmExport }), PARTNER);
    await waitFor(() => dom.getByTestId('fexp-start'));
    expect(text('fexp-status')).toBe(bg('firm.fexp.none'));
    click('fexp-start');
    expect(text('fexp-confirm')).toContain(bg('firm.fexp.confirm.contents'));
    expect(text('fexp-confirm')).toContain(bg('firm.fexp.confirm.kept'));
    expect(startFirmExport).not.toHaveBeenCalled();
    click('fexp-confirm-no');
    expect(dom.queryByTestId('fexp-confirm')).toBeNull();
    click('fexp-start');
    click('fexp-confirm-yes');
    await waitFor(() => {
      expect(startFirmExport).toHaveBeenCalledTimes(1);
    });
  });

  it('shows the progress of a running export with a named progress bar and no start button', async () => {
    const running = made({ status: 'running', clientsDone: 3, clientsLeftOut: 2 });
    renderFirm(<FirmExportCard />, fakeApi(listOf(running)), PARTNER);
    await waitFor(() => dom.getByTestId('fexp-progress'));
    expect(text('fexp-progress-text')).toBe(bg('firm.fexp.progress', { done: '3', total: '12' }));
    const bar = dom.getByTestId('fexp-progress');
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect(bar.getAttribute('aria-label')).toBe(
      bg('firm.fexp.progress', { done: '3', total: '12' }),
    );
    expect(text('fexp-left-out')).toBe(bg('firm.fexp.leftOut', { n: '2' }));
    expect(dom.queryByTestId('fexp-start')).toBeNull();
    expect(dom.queryByTestId('fexp-download')).toBeNull();
  });

  it('downloads a ready export through a fresh link and shows the expiry date', async () => {
    const opened = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const firmExportLink = vi.fn(() =>
      Promise.resolve({ url: 'https://s3.example/archive', expiresAt: '2026-12-10T10:45:00Z' }),
    );
    const ready = made({ clientsLeftOut: 1 });
    renderFirm(<FirmExportCard />, fakeApi({ ...listOf(ready), firmExportLink }), PARTNER);
    await waitFor(() => dom.getByTestId('fexp-download'));
    expect(text('fexp-status')).toBe(bg('firm.fexp.status.ready', { date: '2026-12-17' }));
    expect(text('fexp-left-out')).toBe(bg('firm.fexp.leftOut', { n: '1' }));
    click('fexp-download');
    await waitFor(() => {
      expect(opened).toHaveBeenCalledWith('https://s3.example/archive');
    });
    expect(firmExportLink).toHaveBeenCalledWith(ready.id);
  });

  it('does not open a link that is not https', async () => {
    const opened = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const firmExportLink = vi.fn(() =>
      Promise.resolve({ url: 'javascript:void(0)', expiresAt: '2026-12-10T10:45:00Z' }),
    );
    renderFirm(<FirmExportCard />, fakeApi({ ...listOf(made()), firmExportLink }), PARTNER);
    await waitFor(() => dom.getByTestId('fexp-download'));
    click('fexp-download');
    await waitFor(() => {
      expect(firmExportLink).toHaveBeenCalled();
    });
    expect(opened).not.toHaveBeenCalled();
  });

  it('says why a failed export failed and offers a new one', async () => {
    renderFirm(
      <FirmExportCard />,
      fakeApi(listOf(made({ status: 'failed', failure: 'timed_out', clientsDone: 4 }))),
      PARTNER,
    );
    await waitFor(() => dom.getByTestId('fexp-start'));
    expect(text('fexp-status')).toBe(bg('firm.fexp.failed.timed_out'));
    expect(text('fexp-start')).toContain(bg('firm.fexp.startAgain'));
    expect(dom.queryByTestId('fexp-download')).toBeNull();
  });
});

describe('firm export card, other states (AF27)', () => {
  it('shows an expired export without a download', async () => {
    renderFirm(<FirmExportCard />, fakeApi(listOf(made({ status: 'expired' }))), PARTNER);
    await waitFor(() => dom.getByTestId('fexp-start'));
    expect(text('fexp-status')).toBe(bg('firm.fexp.status.expired'));
    expect(dom.queryByTestId('fexp-download')).toBeNull();
  });

  it('shows the running export, not an error, when another export is already running (409)', async () => {
    const running = made({ status: 'running', clientsDone: 1 });
    const firmExports = vi
      .fn()
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValue({ items: [running] });
    const startFirmExport = vi.fn(() => Promise.reject(new ApiError(409, 'export_running')));
    renderFirm(<FirmExportCard />, fakeApi({ firmExports, startFirmExport }), PARTNER);
    await waitFor(() => dom.getByTestId('fexp-start'));
    click('fexp-start');
    click('fexp-confirm-yes');
    await waitFor(() => dom.getByTestId('fexp-progress'));
    expect(text('fexp-progress-text')).toBe(bg('firm.fexp.progress', { done: '1', total: '12' }));
    expect(dom.queryByTestId('fexp-problem')).toBeNull();
  });

  it('says plainly when starting fails for another reason', async () => {
    const startFirmExport = vi.fn(() => Promise.reject(new ApiError(502, 'upstream_unavailable')));
    renderFirm(<FirmExportCard />, fakeApi({ ...listOf(), startFirmExport }), PARTNER);
    await waitFor(() => dom.getByTestId('fexp-start'));
    click('fexp-start');
    click('fexp-confirm-yes');
    await waitFor(() => dom.getByTestId('fexp-problem'));
    expect(text('fexp-problem')).toBe(bg('firm.fexp.problem'));
  });
});
