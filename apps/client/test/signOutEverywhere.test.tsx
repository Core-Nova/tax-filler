// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HomeBody } from '../src/features/home/components/HomeBody';
import { AccountScreen } from '../src/features/portal/components/AccountScreen';
import { renderDom } from './dom';
import { entity, fakePortalApi, renderPortal } from './portalFixtures';

vi.mock('expo-router', () => ({
  useNavigation: () => ({ setParams: vi.fn() }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useFocusEffect: () => undefined,
}));

const ok = <T,>(value: T) => vi.fn((..._args: unknown[]) => Promise.resolve(value));

const loggedOut = () => {
  const calls = vi.fn((..._args: unknown[]) =>
    Promise.resolve(new Response(null, { status: 204 })),
  );
  vi.stubGlobal('fetch', calls);
  return calls;
};
const logouts = (calls: ReturnType<typeof loggedOut>) =>
  calls.mock.calls.filter((c) => String(c[0]).includes('logout'));

const renderHome = (onSignOut: () => void) =>
  renderDom(
    <HomeBody
      me={{ id: 'u1', roles: ['TAXPAYER'] }}
      home={null}
      onContinue={vi.fn()}
      onDocuments={vi.fn()}
      onAccount={vi.fn()}
      onSignOut={onSignOut}
      onToggleLang={vi.fn()}
    />,
  );

describe('Sign out on the home screen asks first (DM07)', () => {
  it('keeps the link with its name and id; only the confirm signs out', () => {
    const onSignOut = vi.fn();
    renderHome(onSignOut);
    const link = screen.getByTestId('sign-out');
    expect(link.getAttribute('role')).toBe('link');
    expect(link.textContent).toBe('Изход');
    fireEvent.click(link);
    expect(onSignOut).not.toHaveBeenCalled();
    expect(screen.getByTestId('sign-out-dialog').getAttribute('role')).toBe('alertdialog');
    fireEvent.click(screen.getByTestId('sign-out-confirm'));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('sign-out-dialog')).toBeNull();
  });

  it('closes on Cancel and on Escape without signing out, and focus returns to the link', async () => {
    const onSignOut = vi.fn();
    renderHome(onSignOut);
    const link = screen.getByTestId('sign-out');
    link.focus();
    fireEvent.click(link);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('sign-out-cancel'));
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('sign-out-dialog')).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(link);
    });
    fireEvent.click(link);
    fireEvent.click(screen.getByTestId('sign-out-cancel'));
    expect(screen.queryByTestId('sign-out-dialog')).toBeNull();
    expect(onSignOut).not.toHaveBeenCalled();
  });
});

describe('Portal account screen (DM07, MB17)', () => {
  it('asks before it signs out', async () => {
    renderPortal(
      <AccountScreen />,
      fakePortalApi({ account: ok({ displayName: 'Sample Contact', firmName: 'Sample Firm' }) }),
      [entity('Sample Trade EOOD')],
    );
    const calls = loggedOut();
    fireEvent.click(screen.getByTestId('sign-out'));
    expect(screen.getByTestId('sign-out-dialog')).toBeTruthy();
    expect(logouts(calls)).toHaveLength(0);
    fireEvent.click(screen.getByTestId('sign-out-confirm'));
    await waitFor(() => {
      expect(logouts(calls)).toHaveLength(1);
    });
  });

  it('draws no empty card when the account has nothing to show', async () => {
    const account = ok({});
    renderPortal(<AccountScreen />, fakePortalApi({ account }), []);
    await waitFor(() => {
      expect(account).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.queryByTestId('firm-error')).toBeNull();
    });
    expect(screen.queryByTestId('account')).toBeNull();
    expect(screen.getByTestId('sign-out')).toBeTruthy();
  });

  it('shows a labelled card when there is something to show', async () => {
    renderPortal(
      <AccountScreen />,
      fakePortalApi({ account: ok({ displayName: 'Sample Contact' }) }),
      [],
    );
    await waitFor(() => screen.getByTestId('account'));
    expect(screen.getByTestId('account').textContent).toContain('Име');
    expect(screen.getByTestId('account').textContent).toContain('Sample Contact');
  });
});
