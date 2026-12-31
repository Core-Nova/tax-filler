// @vitest-environment jsdom
// V48: the deletion of the firm or of one client group. Made-up names and ids only.
import { fireEvent, render, screen as dom, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { ErasureEntry } from '../src/features/firm/components/ErasureEntry';
import { ErasureScreen } from '../src/features/firm/components/ErasureScreen';
import {
  type Erasure,
  firmMayGo,
  keptLines,
  mayAsk,
  nameMatches,
  reasonKey,
  refusalKey,
  serviceStateKey,
  shownErasure,
} from '../src/features/firm/model/erasure';
import { WorkspaceGoneNotice } from '../src/features/workspace/components/WorkspaceGoneNotice';
import { dismissWorkspaceGone, markWorkspaceGone } from '../src/features/workspace/model/gone';
import { copy } from '../src/i18n/copy';
import { firmErasureMessages } from '../src/i18n/firmErasureMessages';
import '../src/i18n/firmCatalog';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import {
  MEMBERSHIP_CHECK_MS,
  useMembershipWatch,
} from '../src/features/firm/hooks/useMembershipWatch';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { Providers } from '../src/providers';
import { fakeApi, me, renderFirm } from './firmFixtures';
import { fakeBff, renderFirmOverBff } from './firmBff';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

afterEach(() => {
  router.replace.mockReset();
  dismissWorkspaceGone();
  vi.restoreAllMocks();
});

const MEMBER = '00000000-0000-4000-8000-0000000000a1';
const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const FIRM_NAME = 'Sample Accounting';
const PARTNER = me({
  permissions: ['firm.read', 'client.offboard'],
  firm: { name: FIRM_NAME } as never,
});
const bg = (key: string, values?: Record<string, string>) => copy('bg', key, values);
const click = (id: string): void => {
  fireEvent.click(dom.getByTestId(id));
};
const text = (id: string) => dom.getByTestId(id).textContent;
const type = (id: string, value: string): void => {
  fireEvent.change(dom.getByTestId(id), { target: { value } });
};
const enter = (id: string): void => {
  fireEvent.keyDown(dom.getByTestId(id), { key: 'Enter', code: 'Enter' });
  fireEvent.keyUp(dom.getByTestId(id), { key: 'Enter', code: 'Enter' });
};

function request(over: Partial<Erasure> = {}): Erasure {
  return {
    id: '00000000-0000-4000-8000-0000000000e1',
    firmId: '00000000-0000-4000-8000-0000000000f1',
    clientId: null,
    status: 'waiting',
    handover: 'received',
    requestedBy: MEMBER,
    requestedAt: '2026-12-10T10:00:00Z',
    confirmedAt: '2026-12-10T11:00:00Z',
    notBefore: '2027-01-09T11:00:00Z',
    startedAt: null,
    completedAt: null,
    cancellable: true,
    services: [],
    ...over,
  };
}
const service = (
  name: string,
  state: 'missing' | 'clear' | 'blocked' | 'confirmed',
  reasons: Erasure['services'][number]['reasons'] = [],
  kept: Erasure['services'][number]['kept'] = [],
) => ({ service: name, state, reasons, confirmedAt: null, deleted: {}, kept });

const listing = (...items: Erasure[]): Partial<FirmApi> => ({
  erasures: vi.fn(() => Promise.resolve({ items })),
});
const open = (api: Partial<FirmApi>, clientId: string | null = null) =>
  renderFirm(<ErasureScreen clientId={clientId} />, fakeApi(api), PARTNER);

const signedOut = () =>
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status: 401 })));

const refused = (status: number, code: string) =>
  Promise.reject(new ApiError(status, code, 'refused'));

describe('firm erasure model (V48)', () => {
  it('shows the request under way of this target, and offers a new one only without it', () => {
    const old = request({ id: 'old', status: 'cancelled' });
    const running = request({ id: 'run', status: 'requested' });
    const other = request({ id: 'client', clientId: CLIENT, status: 'completed' });
    expect(shownErasure([old, running, other], null)?.id).toBe('run');
    expect(shownErasure([old, running, other], CLIENT)?.id).toBe('client');
    expect(mayAsk(running, null)).toBe(false);
    expect(mayAsk(old, null)).toBe(true);
    expect(mayAsk(other, CLIENT)).toBe(false);
    expect(mayAsk(undefined, CLIENT)).toBe(true);
    expect(firmMayGo([running, other])).toBe(false);
    expect(firmMayGo([request()])).toBe(true);
  });

  it('takes the typed name only whole, spaces and capitals aside', () => {
    expect(nameMatches('  sample   accounting ', FIRM_NAME)).toBe(true);
    expect(nameMatches('Sample', FIRM_NAME)).toBe(false);
    expect(nameMatches('', undefined)).toBe(false);
  });

  it('words what stands against a client group without naming anti-money-laundering work', () => {
    expect(reasonKey('aml_retention_running', CLIENT)).toBe(reasonKey('retention_running', CLIENT));
    for (const lang of ['bg', 'en'] as const) {
      const words = [
        ...(['aml_retention_running', 'legal_hold', 'retention_running'] as const).map((r) =>
          copy(lang, reasonKey(r, CLIENT)),
        ),
        copy(lang, String(keptLines(kept(CLIENT))[0]?.key)),
        firmErasureMessages[lang]['firm.erasure.goes.client'],
        firmErasureMessages[lang]['firm.erasure.stays.client'],
        firmErasureMessages[lang]['firm.erasure.service.compliance-service'],
      ].join(' ');
      expect(words).not.toMatch(/laundering|AML|изпиране|ЗМИП|sealed|запечатан/i);
    }
  });

  it('sums what was kept and reads the states and refusals', () => {
    expect(keptLines(kept(null))).toEqual([
      { key: 'firm.erasure.kept.aml_retention', count: 3, until: '2032-01-01' },
    ]);
    expect(serviceStateKey(service('x', 'missing'), 'started')).toBe('firm.erasure.state.notDone');
    expect(serviceStateKey(service('x', 'missing'), 'waiting')).toBe('firm.erasure.state.missing');
    expect(refusalKey(new ApiError(409, 'erasure_pending', 'x'))).toBe(
      'firm.erasure.error.erasure_pending',
    );
    expect(refusalKey(new Error('x'))).toBe('firm.erasure.error.other');
  });
});

const sealed = (count: number, until: string) => [
  { reason: 'aml_retention' as const, count, until },
];

function kept(clientId: string | null): Erasure {
  return request({
    clientId,
    services: [
      service('compliance-service', 'confirmed', [], sealed(1, '2031-01-01')),
      service('document-service', 'confirmed', [], sealed(2, '2032-01-01')),
    ],
  });
}

describe('asking for a deletion (V48)', () => {
  it('asks nothing until the statement is chosen and the name typed, and never on Enter', async () => {
    const requestErasure = vi.fn(() => Promise.resolve(request({ status: 'requested' })));
    open({ ...listing(), requestErasure });
    await waitFor(() => dom.getByTestId('erasure-name'));
    for (const value of ['received', 'declined']) {
      expect(dom.getByTestId(`erasure-handover-${value}`).getAttribute('aria-pressed')).toBe(
        'false',
      );
    }
    click('erasure-ask-go');
    click('erasure-handover-received');
    click('erasure-ask-go');
    type('erasure-name', 'Sample');
    click('erasure-ask-go');
    enter('erasure-name');
    type('erasure-name', FIRM_NAME);
    enter('erasure-name');
    expect(requestErasure).not.toHaveBeenCalled();
    click('erasure-ask-go');
    await waitFor(() => {
      expect(requestErasure).toHaveBeenCalledWith({ handover: 'received' });
    });
  });

  it('says for the whole firm that sealed files stay, and for a client group nothing of them', async () => {
    open(listing());
    await waitFor(() => dom.getByTestId('erasure-stays-sealed'));
    expect(dom.getByTestId('erasure-export-link').textContent).toBe(bg('firm.erasure.export.firm'));
  });

  it('asks for one client group by its name, and links its own export', async () => {
    const get = vi.fn(() =>
      Promise.resolve({ id: CLIENT, type: 'client', data: { name: 'Sample Client' } } as never),
    );
    const requestErasure = vi.fn(() => Promise.resolve(request({ clientId: CLIENT })));
    open({ ...listing(), get, requestErasure }, CLIENT);
    await waitFor(() => dom.getByTestId('erasure-name'));
    expect(dom.queryByTestId('erasure-stays-sealed')).toBeNull();
    expect(document.body.textContent).not.toMatch(/изпиране|ЗМИП|запечатан/i);
    expect(text('erasure-export-link')).toBe(bg('firm.erasure.export.client'));
    click('erasure-handover-declined');
    type('erasure-name', 'Sample Client');
    click('erasure-ask-go');
    await waitFor(() => {
      expect(requestErasure).toHaveBeenCalledWith({ handover: 'declined', clientId: CLIENT });
    });
  });

  it('asks for the password after an old sign-in and does not repeat the request by itself', async () => {
    const requestErasure = vi.fn(() => refused(403, 'reauthentication_required'));
    const calls = fakeBff({
      'POST /api/v1/account/reauthentication': { recentUntil: '2026-12-10T10:05:00Z' },
    });
    renderFirmOverBff(
      <ErasureScreen clientId={null} />,
      fakeApi({ ...listing(), requestErasure }),
      PARTNER,
    );
    await waitFor(() => dom.getByTestId('erasure-name'));
    click('erasure-handover-received');
    type('erasure-name', FIRM_NAME);
    click('erasure-ask-go');
    await waitFor(() => dom.getByTestId('reauth-password'));
    type('reauth-password', 'made-up-password');
    click('reauth-confirm');
    await waitFor(() => dom.getByTestId('erasure-signed-in'));
    expect(calls.some((c) => c.path === '/api/v1/account/reauthentication')).toBe(true);
    expect(requestErasure).toHaveBeenCalledTimes(1);
  });

  it('says why a request was refused', async () => {
    open({ ...listing(), requestErasure: vi.fn(() => refused(409, 'erasure_pending')) });
    await waitFor(() => dom.getByTestId('erasure-name'));
    click('erasure-handover-received');
    type('erasure-name', FIRM_NAME);
    click('erasure-ask-go');
    await waitFor(() => {
      expect(text('erasure-problem')).toBe(bg('firm.erasure.error.erasure_pending'));
    });
  });
});

describe('a request under way (V48)', () => {
  it('shows the end of the waiting time, every service and a clear cancel', async () => {
    const cancelErasure = vi.fn(() => Promise.resolve(request({ status: 'cancelled' })));
    open({
      ...listing(
        request({
          services: [
            service('practice-service', 'clear'),
            service('billing-service', 'blocked', ['refund_owed']),
            service('filing-service', 'missing'),
          ],
        }),
      ),
      cancelErasure,
    });
    await waitFor(() => dom.getByTestId('erasure-until'));
    expect(text('erasure-until')).toContain('09.01.2027');
    expect(text('erasure-asked')).toContain(bg('firm.erasure.you'));
    expect(text('erasure-service-practice-service')).toContain(bg('firm.erasure.state.clear'));
    expect(text('erasure-service-billing-service')).toContain(
      bg('firm.erasure.reason.refund_owed'),
    );
    expect(text('erasure-service-filing-service')).toContain(bg('firm.erasure.state.missing'));
    expect(dom.queryByTestId('erasure-ask-go')).toBeNull();
    click('erasure-cancel');
    await waitFor(() => {
      expect(cancelErasure).toHaveBeenCalledWith(request().id);
    });
  });

  it('confirms only after a second press with the typed name, never on Enter', async () => {
    const confirmErasure = vi.fn(() => refused(409, 'confirmation_too_early'));
    open({ ...listing(request({ status: 'requested', confirmedAt: null })), confirmErasure });
    await waitFor(() => dom.getByTestId('erasure-confirm-open'));
    expect(text('erasure-confirm-note')).toBe(bg('firm.erasure.confirm.own'));
    click('erasure-confirm-open');
    expect(confirmErasure).not.toHaveBeenCalled();
    click('erasure-confirm-go');
    type('erasure-confirm-name', FIRM_NAME);
    enter('erasure-confirm-name');
    expect(confirmErasure).not.toHaveBeenCalled();
    click('erasure-confirm-go');
    await waitFor(() => {
      expect(text('erasure-problem')).toBe(bg('firm.erasure.error.confirmation_too_early'));
    });
  });

  it('offers no cancel once it started', async () => {
    open(listing(request({ status: 'started', cancellable: false })));
    await waitFor(() => dom.getByTestId('erasure-status-line'));
    expect(dom.queryByTestId('erasure-cancel')).toBeNull();
  });
});

describe('who sees the deletion (V48)', () => {
  it('is not offered when the flag is off, and not read by a member who is no partner', async () => {
    const off = vi.fn(() => refused(404, 'not_found'));
    renderFirm(<ErasureEntry />, fakeApi({ erasures: off }), PARTNER);
    await waitFor(() => {
      expect(off).toHaveBeenCalled();
    });
    expect(dom.queryByTestId('settings-erasure-open')).toBeNull();
    const erasures = vi.fn(() => Promise.resolve({ items: [] }));
    renderFirm(<ErasureEntry clientId={CLIENT} />, fakeApi({ erasures }), me());
    expect(erasures).not.toHaveBeenCalled();
    expect(dom.queryByTestId('client-erasure')).toBeNull();
  });

  it('is offered to a partner while the flag is on', async () => {
    renderFirm(<ErasureEntry />, fakeApi(listing()), PARTNER);
    await waitFor(() => {
      expect(dom.getByTestId('settings-erasure-open')).toBeTruthy();
    });
  });
});

function Watched({ path, me_ }: Readonly<{ path: string; me_: FirmApi['me'] }>) {
  const [api] = useState(() => fakeApi({ me: me_ }));
  return (
    <Providers>
      <PlatformProvider adapters={createFakePlatform()}>
        <FirmProvider me={PARTNER} api={api}>
          <Watch path={path} />
        </FirmProvider>
      </PlatformProvider>
    </Providers>
  );
}

/** Moves between two firm screens `later` milliseconds after the first one was shown. */
function move(later: number, me_: FirmApi['me']) {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
  signedOut();
  const view = render(<Watched path="/firm" me_={me_} />);
  clock.mockReturnValue(1_000_000 + later);
  view.rerender(<Watched path="/firm/inbox" me_={me_} />);
}

function Watch({ path }: Readonly<{ path: string }>) {
  useMembershipWatch(path);
  return null;
}

describe('after the workspace is gone (V48)', () => {
  it('takes the person to their own start page when the membership is refused', async () => {
    const gone = vi.fn(() => refused(404, 'not_found'));
    move(MEMBERSHIP_CHECK_MS, gone);
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('asks at most once a minute, and stays on a failure that is no refusal', async () => {
    const soon = vi.fn(() => refused(404, 'not_found'));
    move(MEMBERSHIP_CHECK_MS - 1, soon);
    expect(soon).not.toHaveBeenCalled();
    const down = vi.fn(() => refused(502, 'upstream_unavailable'));
    move(MEMBERSHIP_CHECK_MS, down);
    await waitFor(() => {
      expect(down).toHaveBeenCalled();
    });
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('says nothing to a signed-out visitor', () => {
    signedOut();
    markWorkspaceGone();
    renderDom(<WorkspaceGoneNotice />);
    expect(dom.queryByTestId('workspace-gone')).toBeNull();
  });
});
