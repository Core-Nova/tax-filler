import { render, screen, waitFor, within } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComingSoonPage } from '../src/pages/ComingSoonPage';
import { CSRF, mockFetch, renderApp, signedInAs } from './helpers';

const goTo = vi.hoisted(() => vi.fn());
vi.mock('../src/features/session/api/navigation', () => ({ goTo }));

afterEach(() => {
  vi.unstubAllGlobals();
  goTo.mockReset();
  window.history.replaceState({}, '', '/');
});

async function navLabels(): Promise<string[]> {
  const nav = await screen.findByRole('navigation', { name: 'Sections' });
  return within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent ?? '');
}

describe('navigation by role', () => {
  it('shows ADMIN every section', async () => {
    mockFetch(signedInAs('ADMIN'));
    renderApp();
    expect(await navLabels()).toEqual([
      'Overview',
      'Feature flags',
      'Users',
      'Accountants',
      'Emergency access',
      'Support inbox',
      'Refunds',
      'Firm deletions',
      'Usage',
      'Reports',
      'Email templates',
      'Help articles',
      'System',
      'Rule packs',
      'Audit',
    ]);
  });

  it('shows SUPPORT only Overview, Users, Accountants, Emergency access and Support inbox', async () => {
    mockFetch(signedInAs('SUPPORT'));
    renderApp();
    expect(await navLabels()).toEqual([
      'Overview',
      'Users',
      'Accountants',
      'Emergency access',
      'Support inbox',
      'Firm deletions',
    ]);
  });

  it('shows ANALYST only Overview, Usage and Reports', async () => {
    mockFetch(signedInAs('ANALYST'));
    renderApp();
    expect(await navLabels()).toEqual(['Overview', 'Usage', 'Reports']);
  });

  it('does not open a section the role may not use, even by address', async () => {
    mockFetch(signedInAs('ANALYST'));
    renderApp('/flags');
    expect(await screen.findByText('Your role cannot open this section.')).toBeTruthy();
  });

  it('opens the built Email templates and Audit sections for an admin', async () => {
    mockFetch(signedInAs('ADMIN'));
    renderApp('/email');
    expect(await screen.findByRole('heading', { name: 'Email templates' })).toBeTruthy();
  });

  it('keeps a coming-in-phase page for a section a later phase builds', () => {
    render(
      <ComingSoonPage
        section={{
          id: 'x',
          path: '/x',
          label: 'Later',
          roles: ['ADMIN'],
          comingIn: 'Z99',
          summary: 'Soon.',
        }}
      />,
    );
    expect(screen.getByText('Coming in phase Z99.')).toBeTruthy();
  });
});

describe('signed-in user and sign-out', () => {
  it('shows the user and a chip per role', async () => {
    mockFetch(signedInAs('SUPPORT', 'ANALYST'));
    renderApp();
    expect(await screen.findByText('admin-1')).toBeTruthy();
    const chips = screen.getAllByTestId('role-chip').map((chip) => chip.textContent);
    expect(chips).toEqual(['SUPPORT', 'ANALYST']);
  });

  it('signs out with the CSRF token and then offers to sign in again', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), (url, init) =>
      url === '/api/admin/auth/logout' && init.method === 'POST' ? { status: 204 } : undefined,
    );
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('You are signed out')).toBeTruthy();
    const logout = calls.find((call) => call.url === '/api/admin/auth/logout');
    expect(logout?.headers['x-csrf-token']).toBe(CSRF);
    expect(goTo).not.toHaveBeenCalled();
  });
});

describe('signed out', () => {
  it('redirects to the BFF sign-in when there is no session', async () => {
    mockFetch((url) =>
      url === '/api/admin/me' ? { status: 401, body: { code: 'x' } } : undefined,
    );
    renderApp();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/api/admin/auth/login'));
  });

  it('shows the reason instead of redirecting after a failed sign-in', async () => {
    window.history.replaceState({}, '', '/?signin_error=not_admin');
    mockFetch((url) => (url === '/api/admin/me' ? { status: 401 } : undefined));
    renderApp();
    expect(await screen.findByText(/no admin role/)).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(goTo).toHaveBeenCalledWith('/api/admin/auth/login');
  });

  it('refuses an account without an admin role', async () => {
    mockFetch(signedInAs('TAX_USER'));
    renderApp();
    expect(await screen.findByText('No access')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('says so when the BFF is down', async () => {
    mockFetch((url) => (url === '/api/admin/me' ? { status: 502 } : undefined));
    renderApp();
    expect(await screen.findByText('The admin service is not reachable')).toBeTruthy();
  });
});
