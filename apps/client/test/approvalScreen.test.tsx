// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApprovalScreen } from '../src/features/approval/components/ApprovalScreen';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { reviewOf } from './finishFixtures';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: { key: string; body: unknown; ifMatch: string | null }[];
let platform: ReturnType<typeof createFakePlatform>;

const base = reviewOf().case;
const waiting = { ...base, status: 'awaiting_client_approval' as const };
const meBody = (extra: Record<string, unknown> = {}) => ({
  status: 200,
  body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1', ...extra },
});

beforeEach(() => {
  calls = [];
  platform = createFakePlatform();
  router.replace.mockClear();
  router.push.mockClear();
  replies = {
    'GET /api/v1/me': meBody(),
    'POST /api/v1/cases': { status: 200, body: base },
    'GET /api/v1/cases/c1/review': { status: 200, body: reviewOf({ case: waiting }) },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    const headers = new Headers(init?.headers);
    calls.push({
      key,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      ifMatch: headers.get('if-match'),
    });
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

const render = () =>
  renderDom(
    <PlatformProvider adapters={platform}>
      <ApprovalScreen />
    </PlatformProvider>,
  );
const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const called = (key: string) => calls.filter((c) => c.key === key);

describe('client approval (N13)', () => {
  it('says the accountant prepared it and on which day, and nothing when the reader sent it (N07)', async () => {
    const prepared = { ...waiting, preparedBy: 'acc-1', preparedAt: '2026-12-01T10:00:00Z' };
    replies['GET /api/v1/cases/c1/review'] = { status: 200, body: reviewOf({ case: prepared }) };
    const view = render();
    await waitFor(() => expect(text('approval-prepared')).toContain('01.12.2026'));
    expect(text('approval-prepared')).toContain('счетоводител');
    view.unmount();

    replies['GET /api/v1/cases/c1/review'] = {
      status: 200,
      body: reviewOf({ case: { ...prepared, preparedBy: 'u1' } }),
    };
    render();
    await waitFor(() => expect(screen.getByTestId('approval-approve')).toBeTruthy());
    expect(screen.queryByTestId('approval-prepared')).toBeNull();
  });

  it('approves the version it showed, after the device confirms the person', async () => {
    replies['POST /api/v1/cases/c1/approve'] = {
      status: 200,
      body: { ...base, status: 'approved' },
    };
    render();
    await waitFor(() => expect(screen.getByTestId('approval-approve')).toBeTruthy());
    expect(text('review-result-amount')).toContain('412');
    fireEvent.click(screen.getByTestId('approval-approve'));
    await waitFor(() => expect(text('approval-done')).toContain('Одобри декларацията'));
    expect(platform.calls.some((c) => c.startsWith('biometrics.authenticate'))).toBe(true);
    expect(called('POST /api/v1/cases/c1/approve')[0]!.ifMatch).toBe('"4"');
  });

  it('does not approve when the device cannot confirm the person', async () => {
    platform.next.biometricOk = false;
    render();
    await waitFor(() => expect(screen.getByTestId('approval-approve')).toBeTruthy());
    fireEvent.click(screen.getByTestId('approval-approve'));
    await waitFor(() => expect(text('approval-error')).toContain('Декларацията не е одобрена'));
    expect(called('POST /api/v1/cases/c1/approve')).toHaveLength(0);
  });

  it('sends it back only with a reason, and carries the reason and the version', async () => {
    replies['POST /api/v1/cases/c1/send-back'] = {
      status: 200,
      body: { ...base, status: 'in_progress' },
    };
    render();
    await waitFor(() => expect(screen.getByTestId('approval-note')).toBeTruthy());
    fireEvent.click(screen.getByTestId('approval-send-back-submit'));
    expect(text('approval-error')).toBe('Напиши какво да се поправи.');
    expect(called('POST /api/v1/cases/c1/send-back')).toHaveLength(0);

    fireEvent.change(screen.getByTestId('approval-note'), {
      target: { value: ' Проверете IBAN ' },
    });
    expect(text('approval-note-count')).toBe('14 от 500 знака');
    fireEvent.click(screen.getByTestId('approval-send-back-submit'));
    await waitFor(() => expect(text('approval-done')).toContain('Върнахме декларацията'));
    const call = called('POST /api/v1/cases/c1/send-back')[0]!;
    expect(call.body).toEqual({ note: 'Проверете IBAN' });
    expect(call.ifMatch).toBe('"4"');
    expect(called('POST /api/v1/cases/c1/approve')).toHaveLength(0);
  });

  it('shows a changed return as a refusal and reloads it', async () => {
    replies['POST /api/v1/cases/c1/approve'] = { status: 409, body: { code: 'case_changed' } };
    render();
    await waitFor(() => expect(screen.getByTestId('approval-approve')).toBeTruthy());
    fireEvent.click(screen.getByTestId('approval-approve'));
    await waitFor(() => expect(text('approval-error')).toContain('променени'));
    await waitFor(() =>
      expect(called('GET /api/v1/cases/c1/review').length).toBeGreaterThanOrEqual(2),
    );
  });

  it('gives an accountant acting for the client no buttons, only the reason', async () => {
    replies['GET /api/v1/me'] = meBody({
      roles: ['ACCOUNTANT'],
      acting: {
        grantId: 'g',
        clientUserId: 'cu',
        expiresAt: '2026-12-10T10:05:00.000Z',
        grantExpiresAt: null,
        scopes: ['case:read'],
        taxYears: [2026],
      },
    });
    render();
    await waitFor(() => expect(screen.getByTestId('approval-acting-note')).toBeTruthy());
    expect(screen.queryByTestId('approval-approve')).toBeNull();
    expect(screen.queryByTestId('approval-note')).toBeNull();
  });

  it('says so when no return waits for approval', async () => {
    replies['GET /api/v1/cases/c1/review'] = { status: 200, body: reviewOf() };
    render();
    await waitFor(() => expect(screen.getByTestId('approval-not-waiting')).toBeTruthy());
    expect(screen.queryByTestId('approval-approve')).toBeNull();
  });

  it('opens the full review from the details link', async () => {
    render();
    await waitFor(() => expect(screen.getByTestId('approval-details')).toBeTruthy());
    fireEvent.click(screen.getByTestId('approval-details'));
    expect(router.push).toHaveBeenCalledWith('/review');
  });
});
