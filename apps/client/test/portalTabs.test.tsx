// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { TABS, showsInBar } from '../src/features/portal/components/PortalShell';
import {
  hidesLegalFooter,
  showsLegalLinksInMore,
} from '../src/features/legal/model/footerVisibility';
import { messages } from '../src/i18n/messages';

vi.mock('expo-router', () => ({ Tabs: {}, Redirect: {}, useRouter: () => ({}) }));

const inBar = (wide: boolean) => TABS.filter((t) => showsInBar(t.name, wide)).map((t) => t.name);

describe('portal tabs (MB13)', () => {
  it('a phone bar has five tabs and More in place of Proposals and Account', () => {
    expect(inBar(false)).toEqual(['index', 'documents', 'messages', 'invoices', 'more']);
  });

  it('the desktop side bar is unchanged: six tabs and no More', () => {
    expect(inBar(true)).toEqual([
      'index',
      'documents',
      'messages',
      'invoices',
      'proposals',
      'account',
    ]);
  });

  it('every tab has a title in both languages', () => {
    for (const lang of ['bg', 'en'] as const) {
      for (const tab of TABS)
        expect(messages[lang][tab.title], `${lang} ${tab.title}`).toBeTruthy();
    }
  });
});

describe('legal footer on a phone (MB14)', () => {
  it('is left out under the firm and portal screens below desktop width', () => {
    for (const path of ['/firm', '/firm/inbox', '/portal', '/portal/messages']) {
      expect(hidesLegalFooter(path, 375), path).toBe(true);
    }
  });

  it('stays on the wide layout and on every other screen', () => {
    expect(hidesLegalFooter('/firm/inbox', 1280)).toBe(false);
    expect(hidesLegalFooter('/portal', 1024)).toBe(false);
    expect(hidesLegalFooter('/legal/terms', 375)).toBe(false);
    expect(hidesLegalFooter('/firmware', 375)).toBe(false);
    expect(hidesLegalFooter('/', 375)).toBe(false);
  });

  it('the More views show the links exactly where the footer is left out', () => {
    expect(showsLegalLinksInMore(375)).toBe(true);
    expect(showsLegalLinksInMore(1280)).toBe(false);
  });
});
