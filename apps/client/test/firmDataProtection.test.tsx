// @vitest-environment jsdom
import type { ClientExport, ClientOffboarding, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { Linking } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { AccessLogScreen } from '../src/features/firm/components/AccessLogScreen';
import { OffboardingScreen } from '../src/features/firm/components/OffboardingScreen';
import {
  exportBusy,
  exportLine,
  exportProblem,
  loadProblem,
  safeLink,
  statusLine,
} from '../src/features/firm/model/offboarding';
import { MEMBER, fakeApi, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

beforeEach(() => router.push.mockReset());

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const client = record({ id: CLIENT, data: { name: 'Example Family' } });

function lists(over: Partial<FirmApi>) {
  const list = vi.fn(async (kind: string) => ({
    items: kind === 'clients' ? [client] : ([] as RecordEnvelope[]),
    nextCursor: null,
  }));
  return fakeApi({ list: list as unknown as FirmApi['list'], ...over });
}

const ready: ClientExport = {
  id: 'x1',
  clientId: CLIENT,
  purpose: 'handover',
  status: 'ready',
  expiresAt: '2026-12-25T10:00:00Z',
};

function view(over: Partial<ClientOffboarding> = {}): ClientOffboarding {
  return {
    clientId: CLIENT,
    status: 'leaving',
    handoverDate: '2026-12-31',
    version: 3,
    steps: [
      { key: 'export', done: false },
      { key: 'work', done: false, count: 1 },
      { key: 'portal', done: true, count: 0 },
      { key: 'former', done: false },
    ],
    export: null,
    openWork: [{ id: 'j1', type: 'jobs', status: 'in_progress', title: 'VAT November' }],
    portalAccess: [],
    partial: [],
    ...over,
  };
}

describe('offboarding model (AF28)', () => {
  it('maps refusals, export states and the status line', () => {
    expect(loadProblem(new ApiError(404, 'not_found'))).toBe('notOn');
    expect(loadProblem(new ApiError(403, 'partner_only'))).toBe('partnerOnly');
    expect(loadProblem(new Error('x'))).toBe('failed');
    expect(exportProblem(new ApiError(502, 'export_incomplete'))).toBe(
      'firm.off.export.incomplete',
    );
    expect(exportProblem(new ApiError(422, 'export_too_large'))).toBe('firm.off.export.tooLarge');
    expect(exportBusy({ ...ready, status: 'building' })).toBe(true);
    expect(exportBusy(ready)).toBe(false);
    expect(exportLine(ready)).toEqual({
      key: 'firm.off.export.ready',
      values: { date: '2026-12-25' },
    });
    expect(statusLine(view())).toEqual({
      key: 'firm.off.status.leaving',
      values: { date: '2026-12-31' },
    });
    expect(safeLink('https://s3.example/x')).toBe(true);
    expect(safeLink('javascript:alert(1)')).toBe(false);
  });
});

describe('Data and offboarding screen (AF28)', () => {
  it('shows the steps and open work, makes the hand-over package and hands the client over', async () => {
    const offboarding = vi
      .fn()
      .mockResolvedValueOnce(view())
      .mockResolvedValue(view({ export: { ...ready, status: 'building' } }));
    const startClientExport = vi.fn(async () => ({ ...ready, status: 'building' as const }));
    const transition = vi.fn(async () => client);
    renderFirm(
      <OffboardingScreen clientId={CLIENT} />,
      lists({ offboarding, startClientExport, transition } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId('off-step-work'));
    expect(text('off-status')).toContain('2026-12-31');
    expect(text('off-step-work')).toContain('1');
    expect(text('off-work-j1')).toContain('VAT November');
    expect(text('off-export-status')).toBe('Още няма пакет.');
    click('off-make-handover');
    await waitFor(() => expect(startClientExport).toHaveBeenCalledWith(CLIENT, 'handover'));
    await waitFor(() => dom.getByTestId('off-refresh'));
    expect(text('off-export-status')).toBe('Подготвя се');
    click('off-handover-go');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('clients', CLIENT, 3, { to: 'former' }),
    );
    click('off-work-j1');
    expect(router.push).toHaveBeenCalledWith('/firm/record/jobs/j1');
  });

  it('downloads a ready package through a fresh link', async () => {
    const opened = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const clientExportLink = vi.fn(async () => ({
      url: 'https://s3.example/x',
      expiresAt: '2026-12-18T10:15:00Z',
    }));
    renderFirm(
      <OffboardingScreen clientId={CLIENT} />,
      lists({
        offboarding: vi.fn(async () => view({ export: ready })),
        clientExportLink,
      } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId('off-download'));
    expect(text('off-export-status')).toContain('2026-12-25');
    click('off-download');
    await waitFor(() => expect(opened).toHaveBeenCalledWith('https://s3.example/x'));
    expect(clientExportLink).toHaveBeenCalledWith('x1');
    opened.mockRestore();
  });

  it('says when the export failed, when the flag is off and when the member is not a partner', async () => {
    const startClientExport = vi.fn(async () => {
      throw new ApiError(502, 'export_incomplete');
    });
    const first = renderFirm(
      <OffboardingScreen clientId={CLIENT} />,
      lists({ offboarding: vi.fn(async () => view()), startClientExport } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId('off-make-handover'));
    click('off-make-export');
    await waitFor(() => dom.getByTestId('off-export-problem'));
    expect(text('off-export-problem')).toContain('Нищо не е изнесено');
    first.unmount();

    const off = renderFirm(
      <OffboardingScreen clientId={CLIENT} />,
      lists({
        offboarding: vi.fn(async () => {
          throw new ApiError(404, 'not_found');
        }),
      }),
    );
    await waitFor(() => dom.getByTestId('off-notOn'));
    off.unmount();
    renderFirm(
      <OffboardingScreen clientId={CLIENT} />,
      lists({
        offboarding: vi.fn(async () => {
          throw new ApiError(403, 'partner_only');
        }),
      }),
    );
    await waitFor(() => dom.getByTestId('off-partnerOnly'));
  });
});

const entry = (id: string, clientId: string | null) => ({
  decisionId: id,
  time: '2026-12-18T10:00:00Z',
  actor: { relationship: 'member', bundle: null, id: MEMBER },
  service: 'work-service',
  permission: 'job.read',
  resourceType: 'job',
  result: 'allow' as const,
  clientId,
});

describe('access log client filter (AF28)', () => {
  it('reads the records of one client from the service and clears back to all', async () => {
    const accessLog = vi.fn(async () => ({
      items: [entry('d1', CLIENT), entry('d2', null)],
      nextCursor: null,
    }));
    renderFirm(<AccessLogScreen />, lists({ accessLog } as Partial<FirmApi>));
    await waitFor(() => dom.getByTestId('log-d1'));
    expect(accessLog).toHaveBeenLastCalledWith(null);
    expect(dom.queryByTestId('log-client-pick-d2')).toBeNull();
    await waitFor(() => expect(text('log-client-pick-d1')).toContain('Example Family'));
    click('log-client-pick-d1');
    await waitFor(() => expect(accessLog).toHaveBeenLastCalledWith(null, CLIENT));
    await waitFor(() => dom.getByTestId('log-client'));
    expect(text('log-client')).toContain('Example Family');
    expect(dom.queryByTestId('log-client-pick-d1')).toBeNull();
    click('log-client-all');
    await waitFor(() => expect(accessLog).toHaveBeenLastCalledWith(null));
  });

  it('starts filtered when opened from the client page', async () => {
    const accessLog = vi.fn(async () => ({ items: [entry('d1', CLIENT)], nextCursor: null }));
    renderFirm(<AccessLogScreen clientId={CLIENT} />, lists({ accessLog } as Partial<FirmApi>));
    await waitFor(() => dom.getByTestId('log-d1'));
    expect(accessLog).toHaveBeenCalledWith(null, CLIENT);
    expect(accessLog).not.toHaveBeenCalledWith(null);
  });
});
