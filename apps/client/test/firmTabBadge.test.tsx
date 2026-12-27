// @vitest-environment jsdom
import { waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  FirmTabs,
  CountedTabs,
  TABS,
  UPDATES_TAB,
  tabBadge,
} from '../src/features/firm/components/FirmShell';
import { copy } from '../src/i18n/copy';
import { fakeApi, renderFirm } from './firmFixtures';

const seen = vi.hoisted(() => ({
  screens: [] as { name: string; options: Record<string, unknown> }[],
}));
vi.mock('expo-router', async () => {
  const { createElement: h } = await import('react');
  const Tabs = Object.assign(
    function Tabs(props: { children?: unknown }) {
      seen.screens = [];
      return h('div', null, props.children as never);
    },
    {
      Screen: (props: { name: string; options: Record<string, unknown> }) => {
        seen.screens.push(props);
        return null;
      },
    },
  );
  return {
    Tabs,
    Redirect: () => null,
    useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
    usePathname: () => '/firm',
    useGlobalSearchParams: () => ({}),
    useLocalSearchParams: () => ({}),
    useFocusEffect: () => undefined,
  };
});

const optionsOf = (name: string) => seen.screens.find((s) => s.name === name)?.options ?? {};
const moreCount = (n: number) => copy('bg', 'firm.tab.moreCount', { n: String(n) });

describe('the unread count on the phone tab bar (AF45)', () => {
  it('shows the count as a badge on the tab that leads to the notices, with a spoken label', () => {
    expect(TABS.map((t) => t.name)).toContain(UPDATES_TAB);
    renderFirm(createElement(FirmTabs, { frame: false, unread: 3 }), fakeApi({}));
    expect(optionsOf(UPDATES_TAB)).toMatchObject({
      tabBarBadge: 3,
      tabBarAccessibilityLabel: copy('bg', 'firm.tab.moreCount', { n: '3' }),
    });
    for (const tab of TABS.filter((t) => t.name !== UPDATES_TAB)) {
      expect(optionsOf(tab.name)).not.toHaveProperty('tabBarBadge');
    }
  });

  it('shows no badge for none, for an unknown count or on another tab', () => {
    expect(tabBadge(UPDATES_TAB, 0, moreCount)).toEqual({});
    expect(tabBadge(UPDATES_TAB, null, moreCount)).toEqual({});
    expect(tabBadge('inbox', 5, moreCount)).toEqual({});
    renderFirm(createElement(FirmTabs, { frame: false }), fakeApi({}));
    expect(optionsOf(UPDATES_TAB)).not.toHaveProperty('tabBarBadge');
  });

  it('has the label in both languages', () => {
    expect(copy('bg', 'firm.tab.moreCount', { n: '2' })).toContain('2');
    expect(copy('en', 'firm.tab.moreCount', { n: '2' })).toBe('More, 2 new updates');
    expect(copy('bg', 'firm.updates.openRecord', { title: 'T' })).toBe('Отвори: T');
    expect(copy('en', 'firm.updates.openRecord', { title: 'T' })).toBe('Open: T');
  });

  it('counts the unread notices of the inbox for the phone tabs', async () => {
    const inbox = vi.fn(() =>
      Promise.resolve({
        items: [
          {
            id: 'a',
            eventKey: 'x',
            title: 't',
            body: 'b',
            path: '/firm',
            createdAt: 'c',
            readAt: null,
          },
          {
            id: 'b',
            eventKey: 'x',
            title: 't',
            body: 'b',
            path: '/firm',
            createdAt: 'c',
            readAt: 'r',
          },
        ],
      }),
    );
    renderFirm(createElement(CountedTabs), fakeApi({ inbox }));
    await waitFor(() => {
      expect(optionsOf(UPDATES_TAB)).toMatchObject({ tabBarBadge: 1 });
    });
    expect(inbox).toHaveBeenCalledTimes(1);
  });
});
