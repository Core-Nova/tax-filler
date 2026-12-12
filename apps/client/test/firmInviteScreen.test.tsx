// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JoinFirmScreen } from '../src/features/firmInvite/components/JoinFirmScreen';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: { key: string; url: string; body: unknown }[];

const ACCEPT = 'POST /api/v1/firm-invitations/accept';

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({ key, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const called = (key: string) => calls.filter((c) => c.key === key);

describe('join a firm with an invitation (AX14)', () => {
  it('sends the code from the link in the body only, then opens the firm workspace', async () => {
    replies[ACCEPT] = { status: 201, body: { member: { id: 'm1' }, tokenRefreshed: true } };
    renderDom(<JoinFirmScreen code="code-from-link" />);
    await waitFor(() =>
      expect((screen.getByTestId('join-code') as HTMLInputElement).value).toBe('code-from-link'),
    );
    fireEvent.click(screen.getByTestId('join-submit'));
    await waitFor(() => expect(screen.getByTestId('join-done')).toBeTruthy());
    const [sent] = called(ACCEPT);
    expect(sent!.body).toEqual({ code: 'code-from-link' });
    expect(sent!.url).not.toContain('code-from-link');
    expect(text('join-done-body')).toContain('Работното място');
    fireEvent.click(screen.getByTestId('join-open'));
    expect(router.replace).toHaveBeenCalledWith('/firm');
    // the session was re-read, so the app sees the signed-in person again
    expect(called('GET /api/v1/me').length).toBeGreaterThan(1);
  });

  it('asks to sign in again when the token could not be renewed', async () => {
    replies[ACCEPT] = { status: 201, body: { member: {}, tokenRefreshed: false } };
    renderDom(<JoinFirmScreen code="c-from-link" />);
    await waitFor(() => expect(screen.getByTestId('join-submit')).toBeTruthy());
    fireEvent.click(screen.getByTestId('join-submit'));
    await waitFor(() => expect(screen.getByTestId('join-sign-in-again')).toBeTruthy());
    expect(screen.queryByTestId('join-open')).toBeNull();
  });

  it('explains an invitation that does not work', async () => {
    replies[ACCEPT] = { status: 404, body: { code: 'invitation_not_found' } };
    renderDom(<JoinFirmScreen code="" />);
    await waitFor(() => expect(screen.getByTestId('join-code')).toBeTruthy());
    expect(screen.getByTestId('join-submit').getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByTestId('join-code'), { target: { value: ' typed ' } });
    fireEvent.click(screen.getByTestId('join-submit'));
    await waitFor(() => expect(text('join-error')).toContain('Тази покана не работи'));
    expect(called(ACCEPT)[0]!.body).toEqual({ code: 'typed' });
  });

  it('says so when the person is already a member', async () => {
    replies[ACCEPT] = { status: 409, body: { code: 'already_member' } };
    renderDom(<JoinFirmScreen code="c-from-link" />);
    await waitFor(() => expect(screen.getByTestId('join-submit')).toBeTruthy());
    fireEvent.click(screen.getByTestId('join-submit'));
    await waitFor(() => expect(text('join-error')).toContain('Вече си член'));
  });

  it('asks a signed-out person to sign in first and sends nothing', async () => {
    replies['GET /api/v1/me'] = { status: 401, body: { code: 'unauthenticated' } };
    renderDom(<JoinFirmScreen code="c-from-link" />);
    await waitFor(() => expect(screen.getByTestId('join-sign-in')).toBeTruthy());
    expect(called(ACCEPT)).toHaveLength(0);
  });
});
