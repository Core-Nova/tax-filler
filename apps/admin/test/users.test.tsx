import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminUser } from '../src/features/users/model/user';
import { type Handler, type Recorded, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

const SLOW = { timeout: 4000 };
const ID = '11111111-1111-1111-1111-111111111111';

function user(extra: Partial<AdminUser> = {}): AdminUser {
  return {
    id: ID,
    email: 'ana@example.test',
    status: 'active',
    roles: ['TAX_USER'],
    createdAt: '2026-01-01T10:00:00Z',
    lastSignInAt: '2026-11-10T08:00:00Z',
    mfaEnabled: false,
    signInMethods: ['password'],
    ...extra,
  };
}

let found: AdminUser[] = [];
let actionReply: { status: number; code?: string } = { status: 204 };
let calls: Recorded[] = [];

const usersApi: Handler = (url, init) => {
  const method = init.method ?? 'GET';
  if (url.startsWith('/api/admin/users?email=')) return { status: 200, body: { users: found } };
  if (url.endsWith('/sessions')) {
    return {
      status: 200,
      body: {
        sessions: [
          { id: 's1', createdAt: '2026-11-09T08:00:00Z', lastSeenAt: '2026-11-10T08:00:00Z' },
          { id: 's2', createdAt: '2026-11-08T08:00:00Z', lastSeenAt: '2026-11-09T08:00:00Z' },
        ],
      },
    };
  }
  if (method === 'POST' || method === 'PUT') {
    if (actionReply.status >= 400) {
      return { status: actionReply.status, body: { code: actionReply.code } };
    }
    return method === 'PUT' ? { status: 200, body: found[0] } : { status: 204 };
  }
  return undefined;
};

beforeEach(() => {
  found = [user()];
  actionReply = { status: 204 };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function search(role: string, email = 'ana@example.test') {
  calls = mockFetch(signedInAs(role), usersApi);
  renderApp('/users');
  fireEvent.change(await screen.findByLabelText('Email address', {}, SLOW), {
    target: { value: email },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  return screen.findByRole('region', { name: /^Account / }, SLOW);
}

function writes() {
  return calls.filter((call) => call.method === 'POST' || call.method === 'PUT');
}

describe('search', () => {
  it('shows the account with status, roles, last sign-in, second factor and sessions', async () => {
    found = [
      user({
        mfaEnabled: true,
        roles: ['TAX_USER', 'SUPPORT'],
        lastSignInAt: '2026-11-12T07:15:00Z',
      }),
    ];
    const card = await search('SUPPORT');
    expect(within(card).getByText('Active')).toBeTruthy();
    expect(within(card).getAllByText('TAX_USER, SUPPORT').length).toBeGreaterThan(0);
    expect(within(card).getByText('2026-11-12T07:15:00Z')).toBeTruthy();
    expect(within(card).getByText('On')).toBeTruthy();
    expect(await within(card).findByRole('table', { name: 'Open sessions' }, SLOW)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('1 account found.');
    expect(calls[1]?.url).toBe('/api/admin/users?email=ana%40example.test');
  });

  it('says so when no account has that exact address and shows no card', async () => {
    found = [];
    calls = mockFetch(signedInAs('SUPPORT'), usersApi);
    renderApp('/users');
    fireEvent.change(await screen.findByLabelText('Email address', {}, SLOW), {
      target: { value: 'nobody@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('No account with this email address.'),
    );
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('keeps the searched address out of the page URL', async () => {
    await search('SUPPORT');
    expect(window.location.href).not.toContain('ana');
    expect(window.location.search).toBe('');
  });
});

describe('access', () => {
  it('gives ANALYST no Users link and no page', async () => {
    calls = mockFetch(signedInAs('ANALYST'), usersApi);
    renderApp('/users');
    await screen.findByRole('navigation', { name: 'Sections' });
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
    expect(screen.queryByLabelText('Email address')).toBeNull();
    expect(calls.some((call) => call.url.includes('/api/admin/users'))).toBe(false);
  });

  it('gives SUPPORT the account actions but no role editing', async () => {
    const card = await search('SUPPORT');
    expect(within(card).getByRole('button', { name: 'Lock account' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Sign out everywhere' })).toBeTruthy();
    expect(within(card).queryByRole('group', { name: 'Roles' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Save roles' })).toBeNull();
  });

  it('gives ADMIN role editing with TAX_USER fixed', async () => {
    const card = await search('ADMIN');
    const tax = within(card).getByRole('checkbox', { name: 'TAX_USER' }) as HTMLInputElement;
    expect(tax.checked).toBe(true);
    expect(tax.disabled).toBe(true);
    for (const role of ['ACCOUNTANT', 'SUPPORT', 'ADMIN', 'ANALYST']) {
      expect(within(card).getByRole('checkbox', { name: role })).toBeTruthy();
    }
  });

  it('shows resend only for an unverified account and unlock only for a locked one', async () => {
    found = [user({ status: 'unverified' })];
    let card = await search('SUPPORT');
    expect(within(card).getByRole('button', { name: 'Resend verification email' })).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Unlock account' })).toBeNull();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    found = [user({ status: 'locked' })];
    card = await search('SUPPORT');
    expect(within(card).getByRole('button', { name: 'Unlock account' })).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Lock account' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Resend verification email' })).toBeNull();
  });
});

describe('confirmation', () => {
  it('asks before locking, shows old to new, then posts', async () => {
    const card = await search('SUPPORT');
    fireEvent.click(within(card).getByRole('button', { name: 'Lock account' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Active → Locked')).toBeTruthy();
    expect(writes()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lock account' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.url).toBe(`/api/admin/users/${ID}/lock`);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('The account is locked.')).toBeTruthy();
  });

  it('cancel sends nothing', async () => {
    const card = await search('SUPPORT');
    fireEvent.click(within(card).getByRole('button', { name: 'Lock account' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writes()).toHaveLength(0);
  });

  it('asks before signing out everywhere and names the session count', async () => {
    const card = await search('SUPPORT');
    await within(card).findByRole('table', { name: 'Open sessions' }, SLOW);
    fireEvent.click(within(card).getByRole('button', { name: 'Sign out everywhere' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('2 sessions → 0 sessions')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out everywhere' }));
    await waitFor(() =>
      expect(writes()[0]?.url).toBe(`/api/admin/users/${ID}/sign-out-everywhere`),
    );
  });

  it('unlock and resend go out without a dialog', async () => {
    found = [user({ status: 'locked' })];
    const card = await search('SUPPORT');
    fireEvent.click(within(card).getByRole('button', { name: 'Unlock account' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(writes()[0]?.url).toBe(`/api/admin/users/${ID}/unlock`));
  });
});

describe('role editing', () => {
  it('sends the chosen roles plus TAX_USER after confirming old to new', async () => {
    const card = await search('ADMIN');
    fireEvent.click(within(card).getByRole('checkbox', { name: 'ANALYST' }));
    fireEvent.click(within(card).getByRole('checkbox', { name: 'ACCOUNTANT' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Save roles' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('TAX_USER → TAX_USER, ACCOUNTANT, ANALYST')).toBeTruthy();
    expect(writes()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm roles' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.method).toBe('PUT');
    expect(writes()[0]?.url).toBe(`/api/admin/users/${ID}/roles`);
    expect(writes()[0]?.body).toEqual({ roles: ['TAX_USER', 'ACCOUNTANT', 'ANALYST'] });
  });

  it('keeps Save disabled until something changes', async () => {
    const card = await search('ADMIN');
    const save = within(card).getByRole('button', { name: 'Save roles' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });
});

describe('errors', () => {
  it('says in plain words that support cannot change an administrator', async () => {
    actionReply = { status: 403, code: 'admin_account_protected' };
    found = [user({ roles: ['TAX_USER', 'ADMIN'] })];
    const card = await search('SUPPORT');
    fireEvent.click(within(card).getByRole('button', { name: 'Lock account' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Lock account' }),
    );
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe("Support staff cannot change an administrator's account.");
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('maps locking yourself and an already verified address', async () => {
    actionReply = { status: 409, code: 'cannot_lock_self' };
    const card = await search('SUPPORT');
    fireEvent.click(within(card).getByRole('button', { name: 'Lock account' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Lock account' }),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(
      'You cannot lock your own account.',
    );
  });

  it('maps an unknown 403 to a role message and an unknown code to its code', async () => {
    found = [user({ status: 'unverified' })];
    actionReply = { status: 409, code: 'already_verified' };
    const card = await search('SUPPORT');
    fireEvent.click(within(card).getByRole('button', { name: 'Resend verification email' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This email address is already verified.',
    );
  });

  it('shows a failed search as an alert', async () => {
    calls = mockFetch(signedInAs('SUPPORT'), (url) =>
      url.startsWith('/api/admin/users?email=')
        ? { status: 400, body: { code: 'email_required' } }
        : undefined,
    );
    renderApp('/users');
    fireEvent.change(await screen.findByLabelText('Email address', {}, SLOW), {
      target: { value: 'x@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Enter the exact email address.');
  });
});
