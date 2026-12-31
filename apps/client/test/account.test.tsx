// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import { HomeBody } from '../src/features/home/components/HomeBody';
import { messages } from '../src/i18n/messages';
import { orderSessions } from '../src/features/account/model/format';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
}));
const saved = vi.hoisted(() => ({ calls: [] as { name: string; text: string }[] }));
vi.mock('../src/features/account/api/saveFile', () => ({
  saveTextFile: async (name: string, text: string) => {
    saved.calls.push({ name, text });
    return 'saved';
  },
}));

interface Call {
  method: string;
  path: string;
  body: unknown;
  csrf: string | null;
}
type Reply = { status: number; body?: unknown; headers?: Record<string, string> };

const SESSIONS = {
  sessions: [
    {
      id: 'old',
      device: 'Safari on iOS',
      createdAt: '2026-11-01T08:00:00Z',
      lastSeenAt: '2026-11-02T08:00:00Z',
      current: false,
    },
    {
      id: 'here',
      device: 'Chrome on Windows',
      createdAt: '2026-11-20T08:00:00Z',
      lastSeenAt: '2026-11-24T08:00:00Z',
      current: true,
    },
  ],
};
const EXPORT_TEXT = '{"exportVersion":1,"filing":{"cases":[{"answers":{"Q1":"marker"}}]}}';

let calls: Call[];
let replies: Record<string, Reply>;

function reply(r: Reply): Response {
  return new Response(
    r.body === undefined ? null : typeof r.body === 'string' ? r.body : JSON.stringify(r.body),
    {
      status: r.status,
      headers: { 'content-type': 'application/json', ...r.headers },
    },
  );
}

beforeEach(() => {
  calls = [];
  saved.calls = [];
  router.replace.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/account/sessions': { status: 200, body: SESSIONS },
    'DELETE /api/v1/account/sessions/old': { status: 204 },
    'POST /api/v1/account/sessions/sign-out-everywhere': { status: 204 },
    'POST /api/v1/account/deletion': { status: 202, body: { status: 'erasure_started' } },
    'POST /api/v1/auth/logout': { status: 204 },
    'GET /api/v1/account/export': {
      status: 200,
      body: EXPORT_TEXT,
      headers: { 'content-disposition': 'attachment; filename="taxfiller-export-2026-11-24.json"' },
    },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({
      method,
      path,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      csrf: headers['x-csrf-token'] ?? null,
    });
    return reply(replies[`${method} ${path}`] ?? { status: 404, body: { code: 'not_found' } });
  });
});

const seen = (method: string, path: string) =>
  calls.filter((c) => c.method === method && c.path === path);
const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const open = async () => {
  renderDom(<AccountScreen />);
  await waitFor(() => expect(screen.getByTestId('session-here')).toBeTruthy());
};

describe('devices', () => {
  it('lists the devices, marks this one and gives the others a sign-out', async () => {
    await open();
    expect(text('session-current-here')).toContain('Това устройство');
    expect(screen.queryByTestId('session-signout-here')).toBeNull();
    expect(text('session-old')).toContain('Safari on iOS');
    expect(screen.getByTestId('session-signout-old').getAttribute('aria-label')).toBe(
      'Излез от Safari on iOS',
    );
    // this device first
    const ids = screen
      .getAllByTestId(/^session-(here|old)$/)
      .map((e) => e.getAttribute('data-testid'));
    expect(ids).toEqual(['session-here', 'session-old']);
  });

  it('signing out one device calls identity through the BFF with the CSRF token and reloads the list', async () => {
    await open();
    fireEvent.click(screen.getByTestId('session-signout-old'));
    await waitFor(() => expect(seen('DELETE', '/api/v1/account/sessions/old')).toHaveLength(1));
    expect(seen('DELETE', '/api/v1/account/sessions/old')[0]!.csrf).toBe('csrf-1');
    await waitFor(() => expect(seen('GET', '/api/v1/account/sessions').length).toBeGreaterThan(1));
  });

  it('signing out everywhere signs out here too and goes to the start', async () => {
    await open();
    fireEvent.click(screen.getByTestId('sign-out-everywhere'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(seen('POST', '/api/v1/account/sessions/sign-out-everywhere')).toHaveLength(1);
    expect(seen('POST', '/api/v1/auth/logout')).toHaveLength(1);
  });

  it('G17: signing out all other devices keeps this one, says how many and reloads the list', async () => {
    replies['POST /api/v1/account/sessions/sign-out-others'] = { status: 200, body: { ended: 1 } };
    await open();
    replies['GET /api/v1/account/sessions'] = {
      status: 200,
      body: { sessions: SESSIONS.sessions.filter((s) => s.current) },
    };
    fireEvent.click(screen.getByTestId('sign-out-others'));
    await waitFor(() => expect(screen.getByTestId('sessions-others-ended')).toBeTruthy());
    expect(text('sessions-others-ended')).toContain('(1)');
    expect(seen('POST', '/api/v1/account/sessions/sign-out-others')[0]!.csrf).toBe('csrf-1');
    // this device stays signed in: no sign-out, no way home
    expect(seen('POST', '/api/v1/auth/logout')).toHaveLength(0);
    expect(router.replace).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('session-old')).toBeNull());
    expect(screen.queryByTestId('sign-out-others')).toBeNull();
  });

  it('G17: no other device, no "sign out all others"; a refusal shows the error', async () => {
    replies['GET /api/v1/account/sessions'] = {
      status: 200,
      body: { sessions: SESSIONS.sessions.filter((s) => s.current) },
    };
    await open();
    expect(screen.queryByTestId('sign-out-others')).toBeNull();
    cleanup();
    replies['GET /api/v1/account/sessions'] = { status: 200, body: SESSIONS };
    replies['POST /api/v1/account/sessions/sign-out-others'] = {
      status: 502,
      body: { code: 'upstream_error' },
    };
    await open();
    fireEvent.click(screen.getByTestId('sign-out-others'));
    await waitFor(() => expect(screen.getByTestId('sessions-action-error')).toBeTruthy());
    expect(screen.queryByTestId('sessions-others-ended')).toBeNull();
  });

  it('shows a retry when the list cannot be loaded', async () => {
    replies['GET /api/v1/account/sessions'] = { status: 502, body: { code: 'upstream_error' } };
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('sessions-error')).toBeTruthy());
    replies['GET /api/v1/account/sessions'] = { status: 200, body: SESSIONS };
    fireEvent.click(screen.getByTestId('sessions-retry'));
    await waitFor(() => expect(screen.getByTestId('session-here')).toBeTruthy());
  });

  it('orders the current device first, then the latest used', () => {
    const rows = [
      { id: 'a', current: false, lastSeenAt: '2026-11-01T00:00:00Z' },
      { id: 'b', current: false, lastSeenAt: '2026-11-03T00:00:00Z' },
      { id: 'c', current: true, lastSeenAt: '2026-10-01T00:00:00Z' },
    ];
    expect(orderSessions(rows).map((r) => r.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('Download my data', () => {
  it('saves the file the BFF sends under the name it gives and says so', async () => {
    await open();
    fireEvent.click(screen.getByTestId('download-data'));
    await waitFor(() => expect(screen.getByTestId('export-done')).toBeTruthy());
    expect(saved.calls).toEqual([{ name: 'taxfiller-export-2026-11-24.json', text: EXPORT_TEXT }]);
    expect(text('export-done')).toContain('taxfiller-export-2026-11-24.json');
    expect(screen.queryByTestId('export-short')).toBeNull();
  });

  it('a file the BFF marks as short is saved and said to be short', async () => {
    replies['GET /api/v1/account/export'] = {
      status: 200,
      body: EXPORT_TEXT,
      headers: {
        'content-disposition': 'attachment; filename="taxfiller-export-2026-11-24.json"',
        'x-export-short': 'true',
      },
    };
    await open();
    fireEvent.click(screen.getByTestId('download-data'));
    const short = await screen.findByTestId('export-short');
    expect(short.textContent).toContain('не съдържа всичко');
    expect(saved.calls).toHaveLength(1);
  });

  it('one service down: says which part is missing and saves nothing', async () => {
    replies['GET /api/v1/account/export'] = {
      status: 502,
      body: { code: 'export_incomplete', parts: ['filing', 'documents'] },
    };
    await open();
    fireEvent.click(screen.getByTestId('download-data'));
    await waitFor(() => expect(screen.getByTestId('export-error')).toBeTruthy());
    const message = text('export-error');
    expect(message).toContain('декларации');
    expect(message).toContain('документи');
    expect(message).toContain('Нищо не е свалено');
    expect(saved.calls).toEqual([]);
    expect(screen.queryByTestId('export-done')).toBeNull();
  });

  it('over the hourly limit: says so in words', async () => {
    replies['GET /api/v1/account/export'] = { status: 429, body: { code: 'export_rate_limited' } };
    await open();
    fireEvent.click(screen.getByTestId('download-data'));
    await waitFor(() => expect(text('export-error')).toContain('3 пъти на час'));
    expect(saved.calls).toEqual([]);
  });

  it('explains what the file holds and how long the links last', async () => {
    await open();
    const body = text('export-section');
    expect(body).toContain('15 минути');
    expect(body).toContain('3 пъти на час');
  });
});

const start = async () => {
  await open();
  fireEvent.click(screen.getByTestId('delete-start'));
  await waitFor(() => expect(screen.getByTestId('delete-password')).toBeTruthy());
};
const type = (value: string) =>
  fireEvent.change(screen.getByTestId('delete-password'), { target: { value } });

describe('Delete my account', () => {
  it('says what is deleted and that it cannot be undone, before anything is asked', async () => {
    await open();
    const intro = text('delete-intro');
    expect(intro).toContain('не може да се върне');
    for (const word of ['декларациите', 'документи', 'подготвените декларации', 'съобщенията']) {
      expect(intro).toContain(word);
    }
    expect(screen.queryByTestId('delete-password')).toBeNull();
    expect(seen('POST', '/api/v1/account/deletion')).toHaveLength(0);
  });

  it('needs the password: the confirm button stays off until one is typed, and cancel closes it', async () => {
    await start();
    expect(screen.getByTestId('delete-confirm').getAttribute('aria-disabled')).toBe('true');
    expect((screen.getByTestId('delete-password') as HTMLInputElement).type).toBe('password');
    fireEvent.click(screen.getByTestId('delete-cancel'));
    await waitFor(() => expect(screen.queryByTestId('delete-password')).toBeNull());
    expect(seen('POST', '/api/v1/account/deletion')).toHaveLength(0);
  });

  it('a wrong password shows the error and keeps the screen', async () => {
    replies['POST /api/v1/account/deletion'] = { status: 403, body: { code: 'wrong_password' } };
    await start();
    type('wrong');
    fireEvent.click(screen.getByTestId('delete-confirm'));
    await waitFor(() => expect(text('field-error')).toBe('Паролата не е вярна.'));
    expect(router.replace).not.toHaveBeenCalled();
    expect(seen('POST', '/api/v1/auth/logout')).toHaveLength(0);
  });

  it('the right password deletes, signs out and shows the farewell', async () => {
    await start();
    type('correct horse battery');
    fireEvent.click(screen.getByTestId('delete-confirm'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/account-deleted'));
    expect(seen('POST', '/api/v1/account/deletion')[0]).toMatchObject({
      body: { password: 'correct horse battery' },
      csrf: 'csrf-1',
    });
    expect(seen('POST', '/api/v1/auth/logout')).toHaveLength(1);
  });
});

describe('entry point and copy', () => {
  it('the home screen has an Account and privacy link', () => {
    const onAccount = vi.fn();
    renderDom(
      <HomeBody
        me={{ id: 'u1', roles: ['TAX_USER'] }}
        home={null}
        onContinue={vi.fn()}
        onDocuments={vi.fn()}
        onAccount={onAccount}
        onSignOut={vi.fn()}
        onToggleLang={vi.fn()}
      />,
    );
    expect(text('open-account')).toBe('Профил и поверителност');
    fireEvent.click(screen.getByTestId('open-account'));
    expect(onAccount).toHaveBeenCalledTimes(1);
  });

  it('every account text exists in both languages', () => {
    const keys = Object.keys(messages.bg).filter((k) => k.startsWith('account.'));
    expect(keys.length).toBeGreaterThan(30);
    for (const key of keys) expect(Object.keys(messages.en)).toContain(key);
  });
});

describe('notification settings link (O06)', () => {
  it('is on the account screen only while notifications.account_events is on', async () => {
    await open();
    expect(screen.queryByTestId('open-notifications')).toBeNull();
    cleanup();
    setFlagOverride('notifications.account_events', true);
    try {
      await open();
      fireEvent.click(screen.getByTestId('open-notifications'));
      expect(router.push).toHaveBeenCalledWith('/account/notifications');
    } finally {
      setFlagOverride('notifications.account_events', undefined);
    }
  });

  it('every notification text exists in both languages', () => {
    const keys = Object.keys(messages.bg).filter((k) => k.startsWith('notif.'));
    expect(keys.length).toBeGreaterThan(15);
    for (const key of keys) expect(Object.keys(messages.en)).toContain(key);
  });
});

describe('U11: e-mail preferences', () => {
  const PREFS = {
    categories: [
      { category: 'security', optional: false, enabled: true },
      { category: 'transactional', optional: false, enabled: true },
      { category: 'reminders', optional: true, enabled: true },
      { category: 'digest', optional: true, enabled: false },
    ],
  };

  it('shows a switch for what can be turned off and the fixed mail with a reason, and saves a change', async () => {
    replies['GET /api/v1/notifications/email-preferences'] = { status: 200, body: PREFS };
    replies['PUT /api/v1/notifications/email-preferences'] = {
      status: 200,
      body: {
        categories: PREFS.categories.map((c) =>
          c.category === 'reminders' ? { ...c, enabled: false } : c,
        ),
      },
    };
    await open();
    await waitFor(() => expect(screen.getByTestId('email-pref-reminders-toggle')).toBeTruthy());
    expect(screen.queryByTestId('email-pref-security-toggle')).toBeNull();
    expect(text('email-pref-security-fixed')).toBe(messages.bg['emailPrefs.fixed']);
    expect(
      screen.getByTestId('email-prefs-section').querySelector('[role="heading"]'),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId('email-pref-reminders-toggle'));
    await waitFor(() =>
      expect(seen('PUT', '/api/v1/notifications/email-preferences')).toHaveLength(1),
    );
    const put = seen('PUT', '/api/v1/notifications/email-preferences')[0]!;
    expect(put.body).toEqual({ settings: [{ category: 'reminders', enabled: false }] });
    expect(put.csrf).toBe('csrf-1');
    await waitFor(() =>
      expect(text('email-pref-reminders-toggle')).toContain(messages.bg['emailPrefs.off']),
    );
  });

  it('shows no e-mail section while the service flag is off (404)', async () => {
    await open();
    await waitFor(() =>
      expect(seen('GET', '/api/v1/notifications/email-preferences').length).toBeGreaterThan(0),
    );
    expect(screen.queryByTestId('email-prefs-section')).toBeNull();
  });
});
