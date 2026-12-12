// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JoinPortalScreen } from '../src/features/portalInvite/components/JoinPortalScreen';
import { viewOf } from '../src/features/portalInvite/model/joined';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

type Reply =
  { status: number; body?: unknown } | (() => Promise<{ status: number; body?: unknown }>);
let replies: Record<string, Reply>;
let calls: { key: string; url: string; body: unknown }[];

const ACCEPT = 'POST /api/v1/portal-invitations/accept';
const SWITCH = 'POST /api/v1/me/active-firm';
const FIRM = '3f2b8c1e-9d4a-4c55-8a10-5b7e2d9c6f01';
const joined = (over: Record<string, unknown> = {}) => ({
  status: 201,
  body: { firmId: FIRM, ready: true, active: true, tokenRefreshed: true, ...over },
});

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  router.push.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({ key, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const reply = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    const r = typeof reply === 'function' ? await reply() : reply;
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const called = (key: string) => calls.filter((c) => c.key === key);
const submit = async () => {
  await waitFor(() => expect(screen.getByTestId('join-portal-submit')).toBeTruthy());
  fireEvent.click(screen.getByTestId('join-portal-submit'));
};

describe('which page an acceptance leads to', () => {
  it('is decided by ready, active and the renewed session', () => {
    const base = { firmId: FIRM, ready: true, active: true, tokenRefreshed: true };
    expect(viewOf(base)).toBe('open');
    expect(viewOf({ ...base, tokenRefreshed: false })).toBe('signInAgain');
    expect(viewOf({ ...base, active: false, tokenRefreshed: false })).toBe('otherActive');
    expect(viewOf({ ...base, ready: false, active: false, tokenRefreshed: false })).toBe(
      'notReady',
    );
  });
});

describe('join a client portal with an invitation', () => {
  it('sends the code from the link in the body only, shows progress while it waits, then opens the portal', async () => {
    let finish: (() => void) | undefined;
    replies[ACCEPT] = () =>
      new Promise((resolve) => {
        finish = () => resolve(joined());
      });
    renderDom(<JoinPortalScreen code="code-from-link" />);
    // the code came with the link: no field to fill in
    await waitFor(() => expect(screen.getByTestId('join-portal-submit')).toBeTruthy());
    expect(screen.queryByTestId('join-portal-code')).toBeNull();
    fireEvent.click(screen.getByTestId('join-portal-submit'));
    await waitFor(() => expect(screen.getByTestId('join-portal-progress')).toBeTruthy());
    expect(text('join-portal-progress')).toContain('няколко секунди');
    finish?.();
    await waitFor(() => expect(screen.getByTestId('join-portal-done')).toBeTruthy());
    const [sent] = called(ACCEPT);
    expect(sent!.body).toEqual({ code: 'code-from-link' });
    expect(sent!.url).not.toContain('code-from-link');
    expect(text('join-portal-done-body')).toContain('Порталът е готов');
    fireEvent.click(screen.getByTestId('join-portal-open'));
    expect(router.replace).toHaveBeenCalledWith('/portal');
    // the session was read again, so the app sees the new token
    expect(called('GET /api/v1/me').length).toBeGreaterThan(1);
  });

  it('lets a person type the code when the link brought none', async () => {
    replies[ACCEPT] = joined();
    renderDom(<JoinPortalScreen code="" />);
    await waitFor(() => expect(screen.getByTestId('join-portal-code')).toBeTruthy());
    expect(screen.getByTestId('join-portal-submit').getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByTestId('join-portal-code'), { target: { value: ' typed ' } });
    fireEvent.click(screen.getByTestId('join-portal-submit'));
    await waitFor(() => expect(screen.getByTestId('join-portal-open')).toBeTruthy());
    expect(called(ACCEPT)[0]!.body).toEqual({ code: 'typed' });
  });

  it('asks to sign in again when the session could not be renewed', async () => {
    replies[ACCEPT] = joined({ tokenRefreshed: false });
    renderDom(<JoinPortalScreen code="c-from-link" />);
    await submit();
    await waitFor(() => expect(screen.getByTestId('join-portal-sign-in-again')).toBeTruthy());
    expect(screen.queryByTestId('join-portal-open')).toBeNull();
  });

  it('says the portal is not ready yet, and checks again by switching to it', async () => {
    replies[ACCEPT] = joined({ ready: false, active: false, tokenRefreshed: false });
    replies[SWITCH] = { status: 404, body: { code: 'firm_not_found' } };
    renderDom(<JoinPortalScreen code="c-from-link" />);
    await submit();
    await waitFor(() => expect(screen.getByTestId('join-portal-check')).toBeTruthy());
    expect(text('join-portal-done-body')).toContain('Къщата още не е довършила');
    fireEvent.click(screen.getByTestId('join-portal-check'));
    await waitFor(() => expect(text('join-portal-done-body')).toContain('Още не е готово'));
    expect(called(SWITCH)[0]!.body).toEqual({ firmId: FIRM });
    expect(router.replace).not.toHaveBeenCalled();
    replies[SWITCH] = { status: 200, body: { firmId: FIRM, tokenRefreshed: true } };
    fireEvent.click(screen.getByTestId('join-portal-check'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/portal'));
  });

  it('offers to switch when another workspace is still the active one', async () => {
    replies[ACCEPT] = joined({ active: false, tokenRefreshed: false });
    replies[SWITCH] = { status: 200, body: { firmId: FIRM, tokenRefreshed: true } };
    renderDom(<JoinPortalScreen code="c-from-link" />);
    await submit();
    await waitFor(() => expect(screen.getByTestId('join-portal-switch')).toBeTruthy());
    expect(text('join-portal-done-body')).toContain('друго работно място');
    fireEvent.click(screen.getByTestId('join-portal-switch'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/portal'));
    expect(called(SWITCH)).toHaveLength(1);
  });

  it('stays where the person is when they decline the switch', async () => {
    replies[ACCEPT] = joined({ active: false, tokenRefreshed: false });
    renderDom(<JoinPortalScreen code="c-from-link" />);
    await submit();
    await waitFor(() => expect(screen.getByTestId('join-portal-stay')).toBeTruthy());
    fireEvent.click(screen.getByTestId('join-portal-stay'));
    expect(router.replace).toHaveBeenCalledWith('/');
    expect(called(SWITCH)).toHaveLength(0);
  });

  it('explains an invitation that does not work', async () => {
    replies[ACCEPT] = { status: 404, body: { code: 'invitation_not_found' } };
    renderDom(<JoinPortalScreen code="c-from-link" />);
    await submit();
    await waitFor(() => expect(text('join-portal-error')).toContain('Тази покана не работи'));
    expect(screen.queryByTestId('join-portal-progress')).toBeNull();
  });

  it('says so when the person is already a member', async () => {
    replies[ACCEPT] = { status: 409, body: { code: 'already_member' } };
    renderDom(<JoinPortalScreen code="c-from-link" />);
    await submit();
    await waitFor(() => expect(text('join-portal-error')).toContain('Вече си член'));
  });

  it('asks a signed-out person to sign in or create an account first and sends nothing', async () => {
    replies['GET /api/v1/me'] = { status: 401, body: { code: 'unauthenticated' } };
    renderDom(<JoinPortalScreen code="c-from-link" />);
    await waitFor(() => expect(screen.getByTestId('join-portal-sign-in')).toBeTruthy());
    fireEvent.click(screen.getByTestId('join-portal-sign-up'));
    expect(router.push).toHaveBeenCalledWith('/sign-up');
    expect(called(ACCEPT)).toHaveLength(0);
  });
});
