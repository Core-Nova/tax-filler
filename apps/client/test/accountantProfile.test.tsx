// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountView } from '../src/features/account/components/AccountView';
import { AccountantProfileScreen } from '../src/features/accountantProfile/components/AccountantProfileScreen';
import { canEdit, toApplication } from '../src/features/accountantProfile/model/accountantProfile';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { accountantProfileMessages } from '../src/i18n/accountantProfileMessages';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
}));

type Reply = { status: number; body?: unknown };
interface Call {
  method: string;
  path: string;
  body: unknown;
  csrf: string | null;
}

const PROFILE = '/api/v1/accountant/profile';
const profile = (status: string) => ({
  status,
  displayName: 'Sample Name',
  registrationNumber: 'REG-0001',
  submittedAt: '2026-12-14T09:00:00Z',
  decidedAt: null,
  decisionReason: null,
});

let calls: Call[];
let replies: Record<string, Reply>;

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  setFlagOverride('accountant.network', true);
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    [`GET ${PROFILE}`]: { status: 404, body: { code: 'accountant_profile_not_found' } },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body, csrf: headers['x-csrf-token'] ?? null });
    const r = replies[`${method} ${path}`] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

afterEach(() => {
  setFlagOverride('accountant.network', undefined);
  vi.unstubAllGlobals();
});

const open = async () => {
  renderDom(<AccountantProfileScreen />);
  await waitFor(() => expect(calls.some((c) => c.path === PROFILE)).toBe(true));
};

describe('Become an accountant', () => {
  it('shows the empty form before the first request and sends a trimmed one', async () => {
    await open();
    await waitFor(() => expect(screen.getByTestId('accountant-form')).toBeTruthy());
    expect(screen.queryByTestId('accountant-status')).toBeNull();
    replies[`POST ${PROFILE}`] = { status: 200, body: profile('pending') };
    fireEvent.change(screen.getByTestId('accountant-name'), {
      target: { value: '  Sample Name ' },
    });
    fireEvent.change(screen.getByTestId('accountant-number'), { target: { value: '   ' } });
    fireEvent.click(screen.getByTestId('accountant-send'));
    await waitFor(() => expect(screen.getByTestId('accountant-status')).toBeTruthy());
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toEqual({ displayName: 'Sample Name', registrationNumber: null });
    expect(post?.csrf).toBe('csrf-1');
    expect(screen.getByTestId('accountant-status').textContent).toContain('чака проверка');
  });

  it('does not send without a name', async () => {
    await open();
    await waitFor(() => expect(screen.getByTestId('accountant-form')).toBeTruthy());
    fireEvent.click(screen.getByTestId('accountant-send'));
    expect((await screen.findByTestId('field-error')).textContent).toBe('Напиши име.');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('shows a verified accountant the status only, without the form', async () => {
    replies[`GET ${PROFILE}`] = { status: 200, body: profile('verified') };
    await open();
    await waitFor(() => expect(screen.getByTestId('accountant-status')).toBeTruthy());
    expect(screen.getByTestId('accountant-status').textContent).toContain('проверен счетоводител');
    expect(screen.queryByTestId('accountant-form')).toBeNull();
  });

  it('lets a rejected request be corrected, prefilled, and shows a refusal from the server', async () => {
    replies[`GET ${PROFILE}`] = { status: 200, body: profile('rejected') };
    replies[`POST ${PROFILE}`] = { status: 409, body: { code: 'accountant_profile_locked' } };
    await open();
    await waitFor(() => expect(screen.getByTestId('accountant-form')).toBeTruthy());
    expect((screen.getByTestId('accountant-name') as HTMLInputElement).value).toBe('Sample Name');
    expect(screen.getByTestId('accountant-send').textContent).toBe('Изпрати отново');
    fireEvent.click(screen.getByTestId('accountant-send'));
    expect((await screen.findByTestId('accountant-error')).textContent).toBe(
      'Проверената заявка не може да се променя оттук.',
    );
  });

  it('offers a retry when the request cannot be loaded', async () => {
    replies[`GET ${PROFILE}`] = { status: 500, body: { code: 'upstream_error' } };
    await open();
    expect(await screen.findByTestId('accountant-retry')).toBeTruthy();
  });

  it('goes back to the account screen while the flag is off and asks nothing', async () => {
    setFlagOverride('accountant.network', false);
    renderDom(<AccountantProfileScreen />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/account'));
    expect(calls.some((c) => c.path === PROFILE)).toBe(false);
  });
});

describe('account screen link', () => {
  const props = {
    sessions: {
      state: { status: 'ready', rows: [] },
      busy: null,
      error: undefined,
      onSignOut: () => undefined,
      onSignOutAll: () => undefined,
      onRetry: () => undefined,
    },
    signIn: { state: { status: 'hidden' } },
    notice: { value: undefined, onDismiss: () => undefined },
    data: { state: { status: 'idle' }, onStart: () => undefined },
    consents: { state: { status: 'hidden' } },
    deletion: { step: 'closed', password: '', onOpen: () => undefined },
    onHome: () => undefined,
    onDataAccess: () => undefined,
  } as unknown as Parameters<typeof AccountView>[0];

  it('shows "Become an accountant" only when the screen gives it a handler', () => {
    const onAccountant = vi.fn();
    const { unmount } = renderDom(<AccountView {...props} onAccountant={onAccountant} />);
    fireEvent.click(screen.getByTestId('open-accountant-profile'));
    expect(onAccountant).toHaveBeenCalled();
    unmount();
    renderDom(<AccountView {...props} />);
    expect(screen.queryByTestId('open-accountant-profile')).toBeNull();
  });
});

describe('accountant profile model and text', () => {
  it('trims, turns an empty number into none and names what is wrong', () => {
    expect(toApplication(' A ', ' ')).toEqual({
      ok: true,
      value: { displayName: 'A', registrationNumber: null },
    });
    expect(toApplication('', 'x'.repeat(41))).toEqual({
      ok: false,
      errors: ['accountant.profile.nameMissing', 'accountant.profile.numberTooLong'],
    });
    expect(canEdit(null)).toBe(true);
    expect(canEdit(profile('suspended') as never)).toBe(false);
  });

  it('has the same keys in Bulgarian and English', () => {
    expect(Object.keys(accountantProfileMessages.en).sort()).toEqual(
      Object.keys(accountantProfileMessages.bg).sort(),
    );
  });
});
