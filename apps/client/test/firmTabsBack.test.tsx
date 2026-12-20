// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

describe('settings and billing tabs are history entries (AF49)', () => {
  it.each(['settings', 'billing'])(
    'the %s area is one stack screen of the firm tabs, its tabs are stack routes',
    (area) => {
      const root = join(__dirname, '..', 'src', 'app', 'firm', area);
      expect(readFileSync(join(root, '_layout.tsx'), 'utf8')).toMatch(/<Stack\b/);
      expect(existsSync(join(root, '[tab].tsx'))).toBe(true);
      const shell = readFileSync(
        join(__dirname, '..', 'src', 'features/firm/components/FirmShell.tsx'),
        'utf8',
      );
      expect(shell).toContain(`['${area}', `);
      expect(shell).not.toContain(`${area}/[tab]`);
    },
  );
});
