// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import { PhoneScreen } from '../src/features/account/components/PhoneScreen';
import type { NotificationsApi } from '../src/features/notifications/api/notificationsApi';
import { NotificationSettingsView } from '../src/features/notifications/components/NotificationSettingsScreen';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
}));

type Reply = { status: number; body?: unknown } | 'offline';
interface Call {
  method: string;
  path: string;
  csrf: string | null;
  body?: unknown;
}

const PHONE = '/api/v1/account/phone';
const CODE_URL = '/api/v1/account/phone/code';
const CONFIRM = '/api/v1/account/phone/confirm';
const TEXTS = '/api/v1/notifications/preferences/texts';
const REAUTH = '/api/v1/account/reauthentication';
// test-quality: synthetic reserved test range, not a real number
const TYPED = '+359 88-000 0001';
const NUMBER = '+359880000001';
const NOW = '2026-12-19T10:00:00Z';
const NONE = { number: null, verified: false, verifiedAt: null, codeExpiresAt: null };
const PENDING = {
  number: NUMBER,
  verified: false,
  verifiedAt: null,
  codeExpiresAt: '2026-12-19T10:10:00Z',
};
const VERIFIED = { number: NUMBER, verified: true, verifiedAt: NOW, codeExpiresAt: null };
const SENT = {
  status: 'code_sent',
  expiresAt: '2026-12-19T10:10:00Z',
  resendAfter: '2026-12-19T10:00:42Z',
};
// test-quality: synthetic code that no service issued
const CODE = '123456';
const REQUIRED: Reply = { status: 403, body: { code: 'reauthentication_required' } };

let calls: Call[];
let replies: Record<string, Reply>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  setFlagOverride('identity.phone_number', true);
  calls = [];
  router.replace.mockClear();
  router.push.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    [`GET ${PHONE}`]: { status: 200, body: NONE },
    [`GET ${TEXTS}`]: { status: 200, body: { viberOptIn: false, stopped: false, hasPhone: false } },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({
      method,
      path,
      csrf: headers['x-csrf-token'] ?? null,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const r = replies[`${method} ${path}`] ?? { status: 404, body: { code: 'not_found' } };
    if (r === 'offline') throw new TypeError('Failed to fetch');
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

afterEach(() => {
  setFlagOverride('identity.phone_number', undefined);
  vi.useRealTimers();
});

const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const gone = (id: string) => expect(screen.queryByTestId(id)).toBeNull();
const sent = (method: string, path: string) =>
  calls.filter((c) => c.method === method && c.path === path);
const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } });
const press = (id: string) => fireEvent.click(screen.getByTestId(id));
const shown = async (id: string) => waitFor(() => expect(screen.getByTestId(id)).toBeTruthy());
const open = async (first: string) => {
  renderDom(<PhoneScreen />);
  await shown(first);
};

describe('AF21: phone number, entering it', () => {
  it('shows the number form with an example and sends the number in international form with the CSRF token', async () => {
    replies[`PUT ${PHONE}`] = { status: 202, body: SENT };
    await open('phone-form');
    expect(text('phone-section')).toContain('+359 88 000 0000');
    replies[`GET ${PHONE}`] = { status: 200, body: PENDING };
    type('phone-number', TYPED);
    press('phone-send');
    await shown('phone-code-form');
    expect(sent('PUT', PHONE)[0]!.body).toEqual({ number: NUMBER });
    expect(text('phone-pending')).toContain('001');
    expect(text('phone-pending')).not.toContain(NUMBER);
    expect(text('phone-wait')).toContain('42');
  });

  it('refuses what is not an international number before asking the server, and says how to write it', async () => {
    await open('phone-form');
    for (const bad of ['0888 000 000', '+12', 'abc', '+359 abc 000']) {
      type('phone-number', bad);
      press('phone-send');
      await waitFor(() => expect(text('field-error')).toContain('международен вид'));
    }
    expect(sent('PUT', PHONE)).toHaveLength(0);
    type('phone-number', '');
    gone('field-error');
    expect(screen.getByTestId('phone-send').getAttribute('aria-disabled')).toBe('true');
  });

  it('asks for the password when a recent sign-in is needed, then sends the number without a second click', async () => {
    replies[`PUT ${PHONE}`] = REQUIRED;
    replies[`POST ${REAUTH}`] = { status: 200, body: { recentUntil: '2026-12-19T10:05:00Z' } };
    await open('phone-form');
    type('phone-number', TYPED);
    press('phone-send');
    await shown('reauth-prompt');
    gone('field-error');
    replies[`PUT ${PHONE}`] = { status: 202, body: SENT };
    replies[`GET ${PHONE}`] = { status: 200, body: PENDING };
    type('reauth-password', 'current-password');
    press('reauth-confirm');
    await shown('phone-code-form');
    expect(sent('POST', REAUTH)[0]!.body).toEqual({ password: 'current-password' });
    expect(sent('PUT', PHONE)).toHaveLength(2);
    gone('reauth-prompt');
  });

  it.each([
    ['too_many_requests', 429, 'Поискани са твърде много кодове'],
    ['same_phone', 400, 'вече е потвърден'],
    ['invalid_phone', 400, 'международен вид'],
    ['owner_in_person_required', 403, 'само от самия титуляр'],
  ])('explains the refusal %s in plain words', async (code, status, words) => {
    replies[`PUT ${PHONE}`] = { status, body: { code } };
    await open('phone-form');
    type('phone-number', TYPED);
    press('phone-send');
    await waitFor(() => expect(text('field-error')).toContain(words));
  });

  it('says there is no connection when the server cannot be reached, and keeps what was typed', async () => {
    replies[`PUT ${PHONE}`] = 'offline';
    await open('phone-form');
    type('phone-number', TYPED);
    press('phone-send');
    await waitFor(() => expect(text('field-error')).toContain('Няма връзка'));
    expect((screen.getByTestId('phone-number') as HTMLInputElement).value).toBe(TYPED);
  });

  it('the number and the code stay in the page only: nothing is put in the address of a request', async () => {
    replies[`PUT ${PHONE}`] = { status: 202, body: SENT };
    await open('phone-form');
    type('phone-number', TYPED);
    press('phone-send');
    await waitFor(() => expect(sent('PUT', PHONE)).toHaveLength(1));
    for (const c of calls) expect(c.path).not.toContain('359');
  });
});

describe('AF21: phone number, the code', () => {
  beforeEach(() => {
    replies[`GET ${PHONE}`] = { status: 200, body: PENDING };
  });

  it('keeps only the digits of what is typed or pasted and confirms with exactly six', async () => {
    replies[`POST ${CONFIRM}`] = { status: 200, body: VERIFIED };
    await open('phone-code-form');
    expect(screen.getByTestId('phone-confirm').getAttribute('aria-disabled')).toBe('true');
    type('phone-code', '123 45');
    expect(screen.getByTestId('phone-confirm').getAttribute('aria-disabled')).toBe('true');
    type('phone-code', '12-34 56 78');
    expect((screen.getByTestId('phone-code') as HTMLInputElement).value).toBe(CODE);
    replies[`GET ${PHONE}`] = { status: 200, body: VERIFIED };
    press('phone-confirm');
    await shown('phone-verified');
    expect(sent('POST', CONFIRM)[0]!.body).toEqual({ code: CODE });
    gone('phone-code-form');
  });

  it('shows the confirmed number masked, never whole', async () => {
    replies[`GET ${PHONE}`] = { status: 200, body: VERIFIED };
    await open('phone-verified');
    expect(text('phone-verified')).not.toContain(NUMBER);
    expect(text('phone-verified-line')).toContain('+359 ••• ••• 001');
    expect(screen.getByTestId('phone-verified-line').getAttribute('aria-label')).toContain('001');
    expect(text('phone-verified')).toContain('Потвърден');
  });

  it('a wrong or expired code is explained and the field stays', async () => {
    replies[`POST ${CONFIRM}`] = { status: 400, body: { code: 'invalid_code' } };
    await open('phone-code-form');
    type('phone-code', CODE);
    press('phone-confirm');
    await waitFor(() => expect(text('field-error')).toContain('не е верен или е изтекъл'));
    expect((screen.getByTestId('phone-code') as HTMLInputElement).value).toBe(CODE);
  });

  it('after too many wrong tries the code is cleared and a new one is asked for', async () => {
    replies[`POST ${CONFIRM}`] = { status: 429, body: { code: 'too_many_attempts' } };
    await open('phone-code-form');
    type('phone-code', CODE);
    press('phone-confirm');
    await waitFor(() => expect(text('field-error')).toContain('поискай нов'));
    expect((screen.getByTestId('phone-code') as HTMLInputElement).value).toBe('');
    replies[`POST ${CODE_URL}`] = { status: 202, body: SENT };
    press('phone-resend');
    await waitFor(() => expect(sent('POST', CODE_URL)).toHaveLength(1));
    gone('field-error');
  });

  it('a new code can be asked for only after the wait the server named, counted down on screen', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(NOW));
    replies[`POST ${CODE_URL}`] = { status: 202, body: SENT };
    await open('phone-code-form');
    press('phone-resend');
    await shown('phone-wait');
    expect(text('phone-wait')).toContain('42');
    expect(screen.getByTestId('phone-resend').getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(43_000);
    });
    await waitFor(() => gone('phone-wait'));
    expect(screen.getByTestId('phone-resend').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('a throttled new code waits a minute; "no number waiting" is explained', async () => {
    replies[`POST ${CODE_URL}`] = { status: 429, body: { code: 'too_many_requests' } };
    await open('phone-code-form');
    press('phone-resend');
    await shown('phone-wait');
    expect(text('phone-wait')).toContain('60');
    expect(text('field-error')).toContain('твърде много кодове');
  });

  it('"Use another number" opens the form again and "Cancel" returns to the code', async () => {
    await open('phone-code-form');
    press('phone-other');
    await shown('phone-form');
    press('phone-cancel');
    await shown('phone-code-form');
  });
});

describe('AF21: phone number, change and remove', () => {
  beforeEach(() => {
    replies[`GET ${PHONE}`] = { status: 200, body: VERIFIED };
  });

  it('removes the number only after a confirmation', async () => {
    replies[`DELETE ${PHONE}`] = { status: 204 };
    await open('phone-verified');
    press('phone-remove');
    expect(sent('DELETE', PHONE)).toHaveLength(0);
    replies[`GET ${PHONE}`] = { status: 200, body: NONE };
    press('confirm-phone-remove-yes');
    await shown('phone-form');
    expect(sent('DELETE', PHONE)).toHaveLength(1);
  });

  it('"Change number" opens the form; the old number stays until the new one is confirmed', async () => {
    await open('phone-verified');
    press('phone-change');
    await shown('phone-form');
    press('phone-cancel');
    await shown('phone-verified');
  });
});

describe('AF21: phone number, other states', () => {
  it('is not shown at all while the server answers 404 (flag off there)', async () => {
    replies[`GET ${PHONE}`] = { status: 404, body: { code: 'not_found' } };
    replies[`GET ${TEXTS}`] = { status: 404, body: { code: 'not_found' } };
    renderDom(<PhoneScreen />);
    await shown('phone-title');
    await waitFor(() => gone('phone-section'));
    gone('phone-texts-section');
  });

  it('with the client flag off the page says so and calls nothing', async () => {
    setFlagOverride('identity.phone_number', false);
    await open('phone-unavailable');
    expect(calls.filter((c) => c.path.includes('phone') || c.path.includes('texts'))).toHaveLength(
      0,
    );
  });

  it('a failed load offers "try again"', async () => {
    replies[`GET ${PHONE}`] = { status: 500, body: { code: 'upstream_error' } };
    await open('phone-load-error');
    replies[`GET ${PHONE}`] = { status: 200, body: NONE };
    press('phone-retry');
    await shown('phone-form');
  });

  it('signed out goes back to the start', async () => {
    replies['GET /api/v1/me'] = { status: 401, body: { code: 'unauthenticated' } };
    renderDom(<PhoneScreen />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
  });
});

const settings = (over: object) => ({
  status: 200,
  body: { viberOptIn: false, stopped: false, hasPhone: true, ...over },
});

describe('AF21: Viber and stop texts', () => {
  it('Viber is off by default, cannot be turned on without a confirmed number and says why', async () => {
    await open('phone-viber');
    const sw = screen.getByTestId('phone-viber');
    expect(sw.getAttribute('role')).toBe('switch');
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(sw.getAttribute('aria-disabled')).toBe('true');
    expect(text('phone-viber-needs')).toContain('първо потвърди');
    expect(text('phone-stop-needs')).toContain('нужен потвърден номер');
    expect(screen.getByTestId('phone-stop').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(sw);
    expect(sent('PUT', TEXTS)).toHaveLength(0);
  });

  it('says in plain words that a text only tells there is a new message and carries a link', async () => {
    await open('phone-viber');
    expect(text('phone-texts-section')).toContain('само, че има ново съобщение');
    expect(text('phone-texts-section')).toContain('носи връзка');
  });

  it("turns Viber on and off with the confirmed number; the state is the server's", async () => {
    replies[`GET ${PHONE}`] = { status: 200, body: VERIFIED };
    replies[`GET ${TEXTS}`] = settings({});
    replies[`PUT ${TEXTS}`] = settings({ viberOptIn: true });
    await open('phone-viber');
    await waitFor(() =>
      expect(screen.getByTestId('phone-viber').getAttribute('aria-disabled')).not.toBe('true'),
    );
    replies[`GET ${TEXTS}`] = settings({ viberOptIn: true });
    press('phone-viber');
    await waitFor(() =>
      expect(screen.getByTestId('phone-viber').getAttribute('aria-checked')).toBe('true'),
    );
    expect(sent('PUT', TEXTS)[0]!.body).toEqual({ viberOptIn: true });
    expect(text('announcer')).toContain('Вайбър е включен');
  });

  it('stops texts and allows them again, with the state in words', async () => {
    replies[`GET ${TEXTS}`] = settings({});
    replies[`PUT ${TEXTS}`] = settings({ stopped: true });
    await open('phone-stop');
    await waitFor(() =>
      expect(screen.getByTestId('phone-stop').getAttribute('aria-disabled')).not.toBe('true'),
    );
    expect(text('phone-stop')).toContain('Спри СМС-ите');
    replies[`GET ${TEXTS}`] = settings({ stopped: true });
    press('phone-stop');
    await shown('phone-stopped-note');
    expect(sent('PUT', TEXTS)[0]!.body).toEqual({ stopped: true });
    expect(text('phone-stop')).toContain('Разреши СМС-ите отново');
    replies[`PUT ${TEXTS}`] = settings({});
    replies[`GET ${TEXTS}`] = settings({});
    press('phone-stop');
    await waitFor(() => gone('phone-stopped-note'));
    expect(sent('PUT', TEXTS)[1]!.body).toEqual({ stopped: false });
  });

  it('explains a refusal and an unreachable server on the switches', async () => {
    replies[`GET ${TEXTS}`] = settings({});
    replies[`PUT ${TEXTS}`] = { status: 409, body: { code: 'no_phone' } };
    await open('phone-stop');
    await waitFor(() =>
      expect(screen.getByTestId('phone-stop').getAttribute('aria-disabled')).not.toBe('true'),
    );
    press('phone-stop');
    await waitFor(() => expect(text('phone-texts-error')).toContain('Първо потвърди'));
    replies[`PUT ${TEXTS}`] = 'offline';
    press('phone-stop');
    await waitFor(() => expect(text('phone-texts-error')).toContain('Няма връзка'));
    expect(screen.getByTestId('phone-texts-error').getAttribute('role')).toBe('alert');
  });

  it('a failed load of the text settings offers "try again"', async () => {
    replies[`GET ${TEXTS}`] = { status: 503, body: { code: 'address_unavailable' } };
    await open('phone-texts-load-error');
    replies[`GET ${TEXTS}`] = settings({});
    press('phone-texts-retry');
    await shown('phone-viber');
  });
});

describe('AF21: reading the screen without seeing it', () => {
  it('names every field and button, marks headings and announces errors', async () => {
    replies[`PUT ${PHONE}`] = { status: 400, body: { code: 'invalid_phone' } };
    await open('phone-form');
    expect(screen.getByTestId('phone-number').getAttribute('aria-label')).toBe('Телефонен номер');
    expect(screen.getByTestId('phone-send').getAttribute('role')).toBe('button');
    expect(screen.getAllByRole('heading').length).toBeGreaterThanOrEqual(3);
    type('phone-number', TYPED);
    press('phone-send');
    await waitFor(() =>
      expect(screen.getByTestId('field-error').getAttribute('role')).toBe('alert'),
    );
  });
});

/** The notification settings with the phone link given or not. */
const settingsView = (api: NotificationsApi, onPhone?: () => void) => (
  <PlatformProvider adapters={createFakePlatform()}>
    <NotificationSettingsView api={api} onBack={() => undefined} onPhone={onPhone} />
  </PlatformProvider>
);

describe('AF21: the way in', () => {
  it('the account screen offers "Phone and texts" only while the flag is on, and opens its own page', async () => {
    replies['GET /api/v1/account/sessions'] = { status: 200, body: { sessions: [] } };
    renderDom(<AccountScreen />);
    await shown('open-phone');
    press('open-phone');
    expect(router.push).toHaveBeenCalledWith('/account/phone');
    cleanup();
    setFlagOverride('identity.phone_number', false);
    renderDom(<AccountScreen />);
    await shown('account-title');
    gone('open-phone');
  });

  it('the notification settings link to it only while the flag is on', async () => {
    const api = {
      preferences: async () => ({
        locale: 'bg',
        timeZone: 'Europe/Sofia',
        quietHours: { enabled: false },
        notifications: [],
      }),
      controls: async () => {
        throw new ApiError(404, 'not_found');
      },
      devices: async () => ({ devices: [] }),
    } as unknown as NotificationsApi;
    const onPhone = vi.fn();
    renderDom(settingsView(api, onPhone));
    await shown('notif-open-phone');
    press('notif-open-phone');
    expect(onPhone).toHaveBeenCalledTimes(1);
    cleanup();
    renderDom(settingsView(api));
    await shown('notif-title');
    gone('notif-open-phone');
  });
});
