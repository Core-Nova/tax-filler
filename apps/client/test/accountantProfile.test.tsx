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
const TERMS = '/api/v1/legal/accountant-terms';
const terms = (version: string) => ({
  status: 200,
  body: { document: 'accountant-terms', language: 'bg', version, effective: null, markdown: '# x' },
});
const acceptances = (requiresAcceptance: boolean) => ({
  status: 200,
  body: { requiresAcceptance, documents: [] },
});
const SENT_TERMS = [{ document: 'accountant-terms', version: '2026-12' }];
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
    [`GET ${TERMS}`]: terms('2026-12'),
    [`GET ${PROFILE}/acceptances`]: acceptances(false),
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
  await waitFor(() => {
    expect(calls.some((c) => c.path === PROFILE)).toBe(true);
  });
};

describe('Become an accountant', () => {
  it('shows the empty form before the first request and sends a trimmed one', async () => {
    await open();
    await waitFor(() => {
      expect(screen.getByTestId('accountant-form')).toBeTruthy();
    });
    expect(screen.queryByTestId('accountant-status')).toBeNull();
    replies[`POST ${PROFILE}`] = { status: 200, body: profile('pending') };
    fireEvent.change(screen.getByTestId('accountant-name'), {
      target: { value: '  Sample Name ' },
    });
    fireEvent.change(screen.getByTestId('accountant-number'), { target: { value: '   ' } });
    fireEvent.click(await screen.findByTestId('terms-accept-accountant-terms'));
    fireEvent.click(screen.getByTestId('accountant-send'));
    await waitFor(() => {
      expect(screen.getByTestId('accountant-status')).toBeTruthy();
    });
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toEqual({
      displayName: 'Sample Name',
      registrationNumber: null,
      acceptances: SENT_TERMS,
    });
    expect(post?.csrf).toBe('csrf-1');
    expect(screen.getByTestId('accountant-status').textContent).toContain('чака проверка');
  });

  it('does not send without a name', async () => {
    await open();
    await waitFor(() => {
      expect(screen.getByTestId('accountant-form')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('accountant-send'));
    expect((await screen.findByTestId('field-error')).textContent).toBe('Напиши име.');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('shows a verified accountant the status only, without the form', async () => {
    replies[`GET ${PROFILE}`] = { status: 200, body: profile('verified') };
    await open();
    await waitFor(() => {
      expect(screen.getByTestId('accountant-status')).toBeTruthy();
    });
    expect(screen.getByTestId('accountant-status').textContent).toContain('проверен счетоводител');
    expect(screen.queryByTestId('accountant-form')).toBeNull();
  });

  it('lets a rejected request be corrected, prefilled, and shows a refusal from the server', async () => {
    replies[`GET ${PROFILE}`] = { status: 200, body: profile('rejected') };
    replies[`POST ${PROFILE}`] = { status: 409, body: { code: 'accountant_profile_locked' } };
    await open();
    await waitFor(() => {
      expect(screen.getByTestId('accountant-form')).toBeTruthy();
    });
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
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/account');
    });
    expect(calls.some((c) => c.path === PROFILE)).toBe(false);
  });
});

describe('the accountant terms on the profile (V46)', () => {
  it('does not send while the terms box is unticked, and says so beside it', async () => {
    await open();
    const box = await screen.findByTestId('terms-accept-accountant-terms');
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('terms-read-accountant-terms').textContent).toContain('2026-12');
    fireEvent.change(screen.getByTestId('accountant-name'), { target: { value: 'Sample Name' } });
    fireEvent.click(screen.getByTestId('accountant-send'));
    const error = await screen.findByTestId('terms-accept-accountant-terms-error');
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(box.getAttribute('aria-describedby')).toBe(error.id);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(screen.getByTestId('terms-read-accountant-terms'));
    expect(router.push).toHaveBeenCalledWith('/legal/accountant-terms');
  });

  it('reads the texts again and asks again when the version is outdated', async () => {
    replies[`POST ${PROFILE}`] = { status: 409, body: { code: 'outdated_version' } };
    await open();
    fireEvent.change(await screen.findByTestId('accountant-name'), { target: { value: 'N' } });
    fireEvent.click(await screen.findByTestId('terms-accept-accountant-terms'));
    replies[`GET ${TERMS}`] = terms('2027-01');
    fireEvent.click(screen.getByTestId('accountant-send'));
    expect((await screen.findByTestId('terms-outdated')).textContent).toContain('сменени');
    await waitFor(() =>
      expect(screen.getByTestId('terms-read-accountant-terms').textContent).toContain('2027-01'),
    );
    expect(screen.getByTestId('terms-accept-accountant-terms').getAttribute('aria-checked')).toBe(
      'false',
    );
    replies[`POST ${PROFILE}`] = { status: 200, body: profile('pending') };
    fireEvent.click(screen.getByTestId('terms-accept-accountant-terms'));
    fireEvent.click(screen.getByTestId('accountant-send'));
    await waitFor(() => {
      expect(screen.getByTestId('accountant-status')).toBeTruthy();
    });
    const last = calls.filter((c) => c.method === 'POST').at(-1);
    expect(last?.body).toMatchObject({
      acceptances: [{ document: 'accountant-terms', version: '2027-01' }],
    });
  });

  it('lets a verified accountant without an acceptance accept on its own', async () => {
    replies[`GET ${PROFILE}`] = { status: 200, body: profile('verified') };
    replies[`GET ${PROFILE}/acceptances`] = acceptances(true);
    replies[`POST ${PROFILE}/acceptances`] = acceptances(false);
    await open();
    fireEvent.click(await screen.findByTestId('terms-accept-accountant-terms'));
    fireEvent.click(screen.getByTestId('accountant-terms-accept'));
    expect(await screen.findByTestId('accountant-terms-done')).toBeTruthy();
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.path).toBe(`${PROFILE}/acceptances`);
    expect(post?.body).toEqual({ acceptances: SENT_TERMS });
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
