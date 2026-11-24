// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ForgotPassword from '../src/app/forgot-password';
import ResetPassword from '../src/app/reset-password';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const params = vi.hoisted(() => ({ token: 'tok123' as string | undefined }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useLocalSearchParams: () => params,
}));

type Reply = { status: number; body?: unknown };
let calls: { url: string; body: unknown }[] = [];
let reply: Reply = { status: 204 };

beforeEach(() => {
  calls = [];
  reply = { status: 204 };
  router.replace.mockClear();
  params.token = 'tok123';
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.includes('/auth/password-reset/')) {
      calls.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response(reply.body ? JSON.stringify(reply.body) : null, {
        status: reply.status,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{}', { status: 401, headers: { 'content-type': 'application/json' } });
  });
});

const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } });

describe('forgot password', () => {
  it('sends the address and shows the same neutral message', async () => {
    reply = { status: 202, body: { status: 'reset_requested' } };
    renderDom(<ForgotPassword />);
    expect(
      (screen.getByTestId('submit-forgot') as HTMLButtonElement).getAttribute('aria-disabled'),
    ).toBe('true');
    type('email', ' nobody@example.test ');
    fireEvent.click(screen.getByTestId('submit-forgot'));
    await waitFor(() => expect(screen.getByTestId('forgot-sent-body')).toBeTruthy());
    expect(calls[0]).toMatchObject({
      url: expect.stringContaining('/api/v1/auth/password-reset/requests'),
      body: { email: 'nobody@example.test' },
    });
    const text = screen.getByTestId('forgot-sent-body').textContent!;
    expect(text).toContain('Ако за този адрес има профил');
    expect(text).toContain('30 минути');
  });

  it('shows an error for a malformed address instead of the message', async () => {
    reply = { status: 400, body: { code: 'validation_failed' } };
    renderDom(<ForgotPassword />);
    type('email', 'nope');
    fireEvent.click(screen.getByTestId('submit-forgot'));
    await waitFor(() => expect(screen.getByTestId('field-error')).toBeTruthy());
    expect(screen.queryByTestId('forgot-sent-title')).toBeNull();
  });
});

describe('reset password', () => {
  it('refuses two different passwords without calling the server', () => {
    renderDom(<ResetPassword />);
    type('password', 'a long new phrase');
    type('repeat', 'another phrase here');
    fireEvent.click(screen.getByTestId('submit-reset'));
    expect(screen.getByTestId('field-error').textContent).toBe('Двете пароли не съвпадат.');
    expect(calls).toHaveLength(0);
  });

  it('sends token and password, then says all sessions ended', async () => {
    renderDom(<ResetPassword />);
    type('password', 'a long new phrase');
    type('repeat', 'a long new phrase');
    fireEvent.click(screen.getByTestId('submit-reset'));
    await waitFor(() => expect(screen.getByTestId('reset-done')).toBeTruthy());
    expect(calls[0]!.body).toEqual({ token: 'tok123', newPassword: 'a long new phrase' });
    expect(screen.getByText(/Излязохме от всички устройства/)).toBeTruthy();
    expect(screen.getByTestId('sign-in')).toBeTruthy();
  });

  it('keeps the form on a weak password and says so', async () => {
    reply = { status: 400, body: { code: 'weak_password' } };
    renderDom(<ResetPassword />);
    type('password', 'short');
    type('repeat', 'short');
    fireEvent.click(screen.getByTestId('submit-reset'));
    await waitFor(() =>
      expect(screen.getByTestId('field-error').textContent).toBe(
        'Избери по-дълга или по-необичайна парола.',
      ),
    );
    expect(screen.queryByTestId('reset-done')).toBeNull();
  });

  it('offers a new link when the token is not valid', async () => {
    reply = { status: 400, body: { code: 'invalid_token' } };
    renderDom(<ResetPassword />);
    type('password', 'a long new phrase');
    type('repeat', 'a long new phrase');
    fireEvent.click(screen.getByTestId('submit-reset'));
    await waitFor(() => expect(screen.getByTestId('reset-failed')).toBeTruthy());
    // the link-failed screen can still re-render after it first appears (the submit's state settles),
    // so press the link that is on screen now and wait for the navigation instead of expecting it at once
    await waitFor(() => {
      fireEvent.click(screen.getByTestId('new-link'));
      expect(router.replace).toHaveBeenCalledWith('/forgot-password');
    });
  });

  it('shows the link-failed screen at once when the address has no token', () => {
    params.token = undefined;
    renderDom(<ResetPassword />);
    expect(screen.getByTestId('reset-failed')).toBeTruthy();
  });
});
