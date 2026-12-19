// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FIRM_BACK_BEHAVIOR, FirmTabs } from '../src/features/firm/components/FirmShell';
import { fakeApi, renderFirm } from './firmFixtures';

const seen = vi.hoisted(() => ({ props: undefined as Record<string, unknown> | undefined }));
vi.mock('expo-router', async () => {
  const { createElement: h } = await import('react');
  const Tabs = Object.assign(
    function Tabs(props: Record<string, unknown>) {
      seen.props = props;
      return h('div');
    },
    { Screen: () => null },
  );
  return {
    Tabs,
    Redirect: () => null,
    useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
    usePathname: () => '/firm/settings/team',
    useGlobalSearchParams: () => ({}),
    useLocalSearchParams: () => ({}),
    useFocusEffect: () => undefined,
  };
});

describe('Back in the firm tabs (AF49)', () => {
  it('goes to the previous tab, not to the first one (/firm) when the history is gone after a reload', () => {
    renderFirm(createElement(FirmTabs, { frame: false }), fakeApi({}));
    expect(FIRM_BACK_BEHAVIOR).toBe('history');
    expect(seen.props?.backBehavior).toBe('history');
  });
});
