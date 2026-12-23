// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../../src/features/account/components/AccountScreen';
import { renderDom } from '../dom';
import { nativeStubs } from '../stubs/native/modules';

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
  body?: unknown;
}

const METHODS = '/api/v1/account/sign-in-methods';
const LINK = `${METHODS}/google`;
const REAUTH = '/api/v1/account/deletion/reauthentication';
const DELETION = '/api/v1/account/deletion';
const APP = 'taxfiller://auth/callback';
const CONFIRM_URL = 'http://localhost:8081/login/google/confirm?ticket=t';
const LINK_URL = 'http://localhost:8081/login/google/link?ticket=t';
/** A state as the app makes it: 32 URL-safe characters. */
const STATE_SHAPE: unknown = expect.stringMatching(/^[A-Za-z0-9_-]{32}$/);
const PASSWORD = { method: 'password', linkedAt: null };
const GOOGLE = { method: 'google', linkedAt: '2026-11-20T08:00:00Z' };

let calls: Call[];
let replies: Record<string, Reply>;

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/account/sessions': { status: 200, body: { sessions: [] } },
    [`GET ${METHODS}`]: { status: 200, body: { methods: [GOOGLE], googleAvailable: true } },
    [`POST ${REAUTH}`]: {
      status: 200,
      body: { url: CONFIRM_URL, expiresAt: '2026-12-23T10:10:00Z' },
    },
    [`POST ${LINK}`]: { status: 200, body: { url: LINK_URL, expiresAt: '2026-12-23T10:10:00Z' } },
    [`POST ${DELETION}`]: { status: 202, body: { status: 'erasure_started' } },
    'POST /api/v1/auth/logout': { status: 204 },
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    const raw = typeof init?.body === 'string' ? init.body : undefined;
    calls.push({ method, path, body: raw ? (JSON.parse(raw) as unknown) : undefined });
    const r = replies[`${method} ${path}`] ?? { status: 404, body: { code: 'not_found' } };
    return Promise.resolve(
      new Response(r.body === undefined ? null : JSON.stringify(r.body), {
        status: r.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
});

const shown = async (id: string) =>
  waitFor(() => {
    expect(screen.getByTestId(id)).toBeTruthy();
  });
const gone = (id: string) => {
  expect(screen.queryByTestId(id)).toBeNull();
};
const press = (id: string) => {
  fireEvent.click(screen.getByTestId(id));
};
const sent = (path: string) => calls.filter((c) => c.method === 'POST' && c.path === path);

/** The state the app sent with its start call: what identity sends back unchanged. */
const stateSent = (path: string): string => (sent(path)[0]?.body as { state: string }).state;

/** The system browser comes back from identity with [query]; `{state}` is replaced by the state the app sent. */
function browserComesBack(path: string, query: string) {
  nativeStubs().webBrowser.openAuthSessionAsync.mockImplementation(() =>
    Promise.resolve({
      type: 'success',
      url: `${APP}?${query.replace('{state}', stateSent(path))}`,
    }),
  );
}

const openDeletion = async () => {
  renderDom(<AccountScreen />);
  await shown('delete-start');
  await waitFor(() => {
    expect(calls.some((c) => c.path === METHODS)).toBe(true);
  });
  press('delete-start');
  await shown('delete-google');
};

describe('deleting an account without a password on a phone', () => {
  it('confirms with Google in the system browser, comes back to the app and deletes without a password', async () => {
    browserComesBack(REAUTH, 'deletion=reauthenticated&state={state}');
    await openDeletion();
    gone('delete-password');
    press('delete-google');
    await shown('delete-google-confirmed');
    expect(sent(REAUTH)[0]?.body).toEqual({
      returnTo: APP,
      state: STATE_SHAPE,
    });
    expect(nativeStubs().webBrowser.openAuthSessionAsync).toHaveBeenCalledWith(CONFIRM_URL, APP, {
      preferEphemeralSession: false,
    });
    press('delete-confirm');
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/account-deleted');
    });
    expect(sent(DELETION)[0]?.body).toEqual({});
  });

  it('an answer with another state counts for nothing', async () => {
    nativeStubs().webBrowser.session.result = {
      type: 'success',
      url: `${APP}?deletion=reauthenticated&state=someone-elses-state-000000000`,
    };
    await openDeletion();
    press('delete-google');
    await shown('delete-google-notice');
    expect(screen.getByTestId('delete-google-notice').textContent).toContain('не успя');
    gone('delete-google-confirmed');
    gone('delete-confirm');
  });

  it('another Google account: says so, and nothing is deleted', async () => {
    browserComesBack(REAUTH, 'deletion=google_other_account&state={state}');
    await openDeletion();
    press('delete-google');
    await shown('delete-google-notice');
    expect(screen.getByTestId('delete-google-notice').textContent).toContain(
      'не е профилът в Google',
    );
    expect(sent(DELETION)).toHaveLength(0);
  });

  it('closing the browser leaves the step as it was, ready to try again', async () => {
    nativeStubs().webBrowser.session.result = { type: 'cancel' };
    await openDeletion();
    press('delete-google');
    await waitFor(() => {
      expect(nativeStubs().webBrowser.openAuthSessionAsync).toHaveBeenCalledTimes(1);
    });
    gone('delete-google-notice');
    gone('delete-google-confirmed');
    // not stuck in the busy state: a second press starts a new step
    await waitFor(() => {
      press('delete-google');
      expect(sent(REAUTH)).toHaveLength(2);
    });
  });
});

describe('linking Google on a phone', () => {
  it('opens the link page in the system browser and shows the result when it comes back', async () => {
    replies[`GET ${METHODS}`] = {
      status: 200,
      body: { methods: [PASSWORD], googleAvailable: true },
    };
    browserComesBack(LINK, 'google=linked&state={state}');
    renderDom(<AccountScreen />);
    await shown('signin-link');
    replies[`GET ${METHODS}`] = {
      status: 200,
      body: { methods: [PASSWORD, GOOGLE], googleAvailable: true },
    };
    press('signin-link');
    await shown('google-notice-text');
    expect(screen.getByTestId('google-notice-text').textContent).toContain('Google е свързан');
    expect(sent(LINK)[0]?.body).toEqual({
      returnTo: APP,
      state: STATE_SHAPE,
    });
    expect(nativeStubs().webBrowser.openAuthSessionAsync).toHaveBeenCalledWith(LINK_URL, APP, {
      preferEphemeralSession: false,
    });
    // the list is read again: Google now shows as linked
    await waitFor(() => {
      expect(screen.queryByTestId('signin-link')).toBeNull();
    });
  });
});
