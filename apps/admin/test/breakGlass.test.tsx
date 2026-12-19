import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type BreakGlassSession,
  displayStatus,
  timeLeft,
} from '../src/features/breakglass/model/breakGlass';
import { CSRF, type Handler, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

beforeEach(() => {
  // only Date is frozen, so timers and waitFor still run; the screens and the model read the same fixed time
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const USER = '5b0c7a52-3f1e-4d2a-9b8c-1a2b3c4d5e6f';
const CASE_ID = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
const REQ = '00000000-0000-4000-8000-000000000001';
const NOW = Date.parse('2026-06-01T12:00:00Z');
const minutesFromNow = (m: number) => new Date(NOW + m * 60_000).toISOString();

const session = (over: Partial<BreakGlassSession> = {}): BreakGlassSession => ({
  id: REQ,
  ticket: 'T-1042',
  reason: 'user_request',
  requestedBy: 'support-1',
  userId: USER,
  status: 'pending',
  decidedBy: null,
  createdAt: minutesFromNow(-5),
  decidedAt: null,
  openedAt: null,
  expiresAt: null,
  endedAt: null,
  ...over,
});

const open = {
  id: REQ,
  userId: USER,
  ticket: 'T-1042',
  reason: 'user_request',
  expiresAt: minutesFromNow(25),
};

interface Api {
  mine?: BreakGlassSession[];
  pending?: BreakGlassSession[];
  active?: { status: number; body?: unknown };
  openReply?: { status: number; body?: unknown };
  casesReply?: { status: number; body?: unknown };
}

/** The BFF's break-glass routes as the tests need them. */
function breakGlassApi(api: Api): Handler {
  return (url, init) => {
    const method = init.method ?? 'GET';
    const base = '/api/admin/break-glass';
    if (!url.startsWith(base)) return undefined;
    if (url === `${base}/mine`) return { status: 200, body: { items: api.mine ?? [] } };
    if (url === `${base}/pending`) return { status: 200, body: { items: api.pending ?? [] } };
    if (url === `${base}/active`)
      return api.active ?? { status: 404, body: { code: 'break_glass_not_open' } };
    if (url === base && method === 'POST') return { status: 201, body: session() };
    if (url.endsWith('/open')) return api.openReply ?? { status: 200, body: open };
    if (url.endsWith('/end')) return { status: 200, body: session({ status: 'ended' }) };
    if (url.endsWith('/approve') || url.endsWith('/reject'))
      return { status: 200, body: session() };
    if (url.endsWith('/cases'))
      return (
        api.casesReply ?? {
          status: 200,
          body: [{ id: CASE_ID, taxYear: 2025, status: 'in_progress' }],
        }
      );
    if (url.endsWith('/answers')) {
      return {
        status: 200,
        body: {
          case: { id: CASE_ID, taxYear: 2025, status: 'in_progress', currency: 'BGN' },
          answers: { has_salary: true },
        },
      };
    }
    if (url.endsWith('/documents')) {
      return {
        status: 200,
        body: {
          documents: [
            {
              documentId: 'd1',
              docType: 'income_certificate',
              source: 'SCANNED',
              status: 'confirmed',
              at: '2026-12-01T09:00:00Z',
            },
          ],
        },
      };
    }
    return undefined;
  };
}

describe('Emergency access, support', () => {
  it('sends a request with a reason code and ticket only, with the CSRF header', async () => {
    const calls = mockFetch(signedInAs('SUPPORT'), breakGlassApi({}));
    renderApp('/emergency-access');
    const form = await screen.findByRole('form', { name: 'Ask for emergency access' });
    fireEvent.change(within(form).getByLabelText('Account id'), { target: { value: ` ${USER} ` } });
    fireEvent.change(within(form).getByLabelText('Reason'), { target: { value: 'incident' } });
    fireEvent.change(within(form).getByLabelText('Ticket reference'), {
      target: { value: 'T-1042' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Send request' }));
    expect(await within(form).findByText(/Another staff member must approve it/)).toBeTruthy();
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.url).toBe('/api/admin/break-glass');
    expect(post?.headers['x-csrf-token']).toBe(CSRF);
    expect(post?.body).toEqual({ userId: USER, reason: 'incident', ticket: 'T-1042' });
  });

  it('refuses free text in the ticket field before anything is sent', async () => {
    const calls = mockFetch(signedInAs('SUPPORT'), breakGlassApi({}));
    renderApp('/emergency-access');
    const form = await screen.findByRole('form', { name: 'Ask for emergency access' });
    fireEvent.change(within(form).getByLabelText('Account id'), { target: { value: USER } });
    fireEvent.change(within(form).getByLabelText('Reason'), { target: { value: 'incident' } });
    fireEvent.change(within(form).getByLabelText('Ticket reference'), {
      target: { value: 'user says hi' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Send request' }));
    expect((await within(form).findByRole('alert')).textContent).toContain('ticket reference only');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('lists my requests with their status and opens an approved one into the read-only view', async () => {
    const calls = mockFetch(
      signedInAs('SUPPORT'),
      breakGlassApi({
        mine: [
          session({ status: 'approved', decidedBy: 'admin-2', decidedAt: minutesFromNow(-1) }),
          session({ id: 'r2', status: 'rejected', ticket: 'T-9' }),
        ],
      }),
    );
    renderApp('/emergency-access');
    const rows = await screen.findAllByTestId('my-request');
    expect(within(rows[0] as HTMLElement).getByText('Approved, not opened')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText('Rejected')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).queryByRole('button')).toBeNull();
    fireEvent.click(within(rows[0] as HTMLElement).getByRole('button', { name: 'Open' }));

    const banner = await screen.findByRole('region', { name: 'Emergency access' });
    expect(banner.textContent).toContain('read only');
    expect(banner.textContent).toMatch(/2[45] min left/);
    expect(banner.textContent).toContain(USER);
    expect(banner.textContent).toContain('T-1042');
    expect(banner.textContent).toContain('The user asked for help');
    fireEvent.click(await screen.findByRole('button', { name: /2025/ }));
    const view = await screen.findByTestId('case-view');
    expect(within(view).getByText('has_salary')).toBeTruthy();
    expect(within(view).getByText('income_certificate')).toBeTruthy();
    expect(calls.find((c) => c.url.endsWith('/open'))?.headers['x-csrf-token']).toBe(CSRF);
    // nothing in the read-only view changes data
    const changes = calls.filter((c) => c.method !== 'GET').map((c) => c.url);
    expect(changes).toEqual([`/api/admin/break-glass/${REQ}/open`]);
  });

  it('shows the open session on return and ends it early', async () => {
    const calls = mockFetch(
      signedInAs('SUPPORT'),
      breakGlassApi({ active: { status: 200, body: open }, casesReply: { status: 200, body: [] } }),
    );
    renderApp('/emergency-access');
    const banner = await screen.findByRole('region', { name: 'Emergency access' });
    expect(await screen.findByText(/Enter the case id from the ticket/)).toBeTruthy();
    fireEvent.click(within(banner).getByRole('button', { name: 'End access' }));
    expect(await screen.findByRole('form', { name: 'Ask for emergency access' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Emergency access' })).toBeNull();
    const end = calls.find((c) => c.url.endsWith('/end'));
    expect(end?.url).toBe(`/api/admin/break-glass/${REQ}/end`);
    expect(end?.headers['x-csrf-token']).toBe(CSRF);
  });

  it('goes back to the list when the session expired', async () => {
    mockFetch(
      signedInAs('SUPPORT'),
      breakGlassApi({
        active: { status: 200, body: open },
        casesReply: { status: 410, body: { code: 'break_glass_expired' } },
      }),
    );
    renderApp('/emergency-access');
    expect((await screen.findByRole('alert')).textContent).toBe('The emergency access expired.');
    expect(screen.queryByRole('region', { name: 'Emergency access' })).toBeNull();
  });

  it('says why opening failed', async () => {
    mockFetch(
      signedInAs('SUPPORT'),
      breakGlassApi({
        mine: [session({ status: 'approved', decidedAt: minutesFromNow(-1) })],
        openReply: { status: 403, body: { code: 'second_factor_required' } },
      }),
    );
    renderApp('/emergency-access');
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    expect((await screen.findByRole('alert')).textContent).toContain('authenticator code');
  });
});

describe('Emergency access, admin', () => {
  it('approves someone else request after a confirmation and never offers to decide one own request', async () => {
    const calls = mockFetch(
      signedInAs('ADMIN'),
      breakGlassApi({ pending: [session(), session({ id: 'own', requestedBy: 'admin-1' })] }),
    );
    renderApp('/emergency-access');
    const rows = await screen.findAllByTestId('pending-request');
    expect(within(rows[1] as HTMLElement).queryByRole('button')).toBeNull();
    expect(within(rows[1] as HTMLElement).getByText(/another admin decides/)).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Ask for emergency access' })).toBeNull();
    fireEvent.click(within(rows[0] as HTMLElement).getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.url).toBe(`/api/admin/break-glass/${REQ}/approve`);
    expect(post?.headers['x-csrf-token']).toBe(CSRF);
  });

  it('is not in the navigation for an analyst', async () => {
    mockFetch(signedInAs('ANALYST'), breakGlassApi({}));
    renderApp('/');
    await screen.findByRole('navigation', { name: 'Sections' });
    expect(screen.queryByRole('link', { name: 'Emergency access' })).toBeNull();
  });
});

describe('break-glass model', () => {
  it('applies the windows to the stored status', () => {
    const now = Date.now();
    expect(displayStatus(session({ createdAt: minutesFromNow(-25 * 60) }), now)).toBe('lapsed');
    expect(
      displayStatus(session({ status: 'approved', decidedAt: minutesFromNow(-5 * 60) }), now),
    ).toBe('lapsed');
    expect(displayStatus(session({ status: 'opened', expiresAt: minutesFromNow(-1) }), now)).toBe(
      'expired',
    );
    expect(displayStatus(session({ status: 'opened', expiresAt: minutesFromNow(5) }), now)).toBe(
      'opened',
    );
    expect(timeLeft(minutesFromNow(0.5), now)).toBe('less than a minute left');
    expect(timeLeft(minutesFromNow(-1), now)).toBe('expired');
  });
});
