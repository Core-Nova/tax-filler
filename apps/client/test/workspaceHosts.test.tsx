// @vitest-environment jsdom
import { createElement } from 'react';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MoreScreen } from '../src/features/firm/components/MoreScreen';
import { AccountScreen } from '../src/features/portal/components/AccountScreen';
import { fakeApi, me, renderFirm } from './firmFixtures';
import { fakePortalApi, renderPortal } from './portalFixtures';

vi.mock('expo-router', () => ({
  useNavigation: () => ({ setParams: vi.fn() }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const many = [
  { firmId: 'f1', name: 'Firm A', kind: 'firm', active: true },
  { firmId: 'f2', name: 'Client B', kind: 'portal', active: false },
];
const state = vi.hoisted(() => ({ items: [] as unknown[] }));
vi.mock('../src/features/workspace/hooks/useWorkspaces', () => ({
  useWorkspaces: () => ({
    items: state.items,
    switching: null,
    errorCode: null,
    signInAgain: false,
    switchTo: vi.fn(),
  }),
}));

describe('the switcher in the firm More screen and the portal account screen', () => {
  it('shows in both when there is more than one workspace', async () => {
    state.items = many;
    renderFirm(<MoreScreen />, fakeApi(), me({ permissions: ['firm.read'] }));
    expect(screen.getByTestId('workspace-switcher')).toBeTruthy();
    document.body.innerHTML = '';
    renderPortal(
      <AccountScreen />,
      fakePortalApi({
        account: vi.fn(async () => ({ displayName: 'Sample Contact', firmName: 'Firm' })),
      }),
    );
    await waitFor(() => screen.getByTestId('account'));
    expect(screen.getByTestId('workspace-switcher')).toBeTruthy();
  });

  it('is absent with one workspace', () => {
    state.items = many.slice(0, 1);
    renderFirm(<MoreScreen />, fakeApi(), me({ permissions: ['firm.read'] }));
    expect(screen.queryByTestId('workspace-switcher')).toBeNull();
  });
});
