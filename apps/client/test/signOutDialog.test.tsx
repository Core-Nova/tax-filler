// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AccountView, type AccountViewProps } from '../src/features/account/components/AccountView';
import { SignOutAction } from '../src/components/SignOutAction';
import { renderDom } from './dom';

vi.mock('expo-router', () => ({
  useNavigation: () => ({ setParams: vi.fn() }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useLocalSearchParams: () => ({}),
}));

const open = () => fireEvent.click(screen.getByTestId('sign-out-action'));

describe('Sign out with a confirmation (DM07)', () => {
  it('shows only the button at first and opens the dialog on press', () => {
    renderDom(<SignOutAction onSignOut={vi.fn()} />);
    expect(screen.queryByTestId('sign-out-action-dialog')).toBeNull();
    open();
    const dialog = screen.getByTestId('sign-out-action-dialog');
    expect(dialog.getAttribute('role')).toBe('alertdialog');
    expect(dialog.textContent).toContain('Да излезеш ли?');
  });

  it('does not sign out on Cancel, on the backdrop or on Escape', () => {
    const onSignOut = vi.fn();
    renderDom(<SignOutAction onSignOut={onSignOut} />);
    open();
    fireEvent.click(screen.getByTestId('sign-out-action-cancel'));
    expect(screen.queryByTestId('sign-out-action-dialog')).toBeNull();
    open();
    fireEvent.click(screen.getByTestId('sign-out-action-backdrop'));
    expect(screen.queryByTestId('sign-out-action-dialog')).toBeNull();
    open();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('sign-out-action-dialog')).toBeNull();
    expect(onSignOut).not.toHaveBeenCalled();
  });

  it('moves focus to Cancel on open and back to the button on close', async () => {
    renderDom(<SignOutAction onSignOut={vi.fn()} />);
    const button = screen.getByTestId('sign-out-action');
    button.focus();
    open();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('sign-out-action-cancel'));
    });
    fireEvent.click(screen.getByTestId('sign-out-action-cancel'));
    await waitFor(() => {
      expect(document.activeElement).toBe(button);
    });
  });

  it('signs out once on confirm and closes the dialog', () => {
    const onSignOut = vi.fn();
    renderDom(<SignOutAction onSignOut={onSignOut} />);
    open();
    fireEvent.click(screen.getByTestId('sign-out-action-confirm'));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('sign-out-action-dialog')).toBeNull();
  });
});

describe('Sign out on the account screen (DM07)', () => {
  const props = {
    sessions: {
      state: { status: 'ready', rows: [] },
      busy: null,
      error: undefined,
      onSignOut: () => undefined,
      onSignOutOthers: () => undefined,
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
  } as unknown as AccountViewProps;

  it('asks first and signs out only from the confirm', () => {
    const onSignOut = vi.fn();
    renderDom(<AccountView {...props} onSignOut={onSignOut} />);
    open();
    expect(onSignOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('sign-out-action-confirm'));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('shows no sign-out button when the screen gives no handler', () => {
    renderDom(<AccountView {...props} />);
    expect(screen.queryByTestId('sign-out-action')).toBeNull();
  });
});
