// @vitest-environment jsdom
import { act, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Announcement, useAnnounce } from '../src/components/announcer';
import { ShortcutsDialog } from '../src/components/ShortcutsHost';
import { MainLandmark, SkipToMain } from '../src/components/SkipToMain';
import { Tap, Text, headingLevel } from '../src/components/ui';
import { RowCard } from '../src/features/firm/components/FirmParts';
import { SearchHost } from '../src/features/firm/components/SearchHost';
import { WorkspaceFrame } from '../src/features/firm/components/WorkspaceFrame';
import { useI18n } from '../src/providers';
import { trapTarget } from '../src/web/focusTrap';
import { fakeApi, me, renderFirm } from './firmFixtures';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

const SRC = join(__dirname, '..', 'src');
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}
const read = (path: string) => readFileSync(path, 'utf8');
const rel = (path: string) => path.slice(SRC.length + 1).replace(/\\/g, '/');

beforeEach(() => {
  router.push.mockReset();
});

function DialogHost({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-testid="opener"
        onClick={() => {
          setOpen(true);
        }}
      >
        open
      </button>
      <ShortcutsDialog
        visible={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
      />
    </>
  );
}

const id = (el: HTMLElement | null) => el?.id;

describe('AF47 dialogs and sheets', () => {
  it('a modal dialog closes on Esc and gives focus back to the button that opened it', async () => {
    const onClose = vi.fn();
    renderDom(<DialogHost onClose={onClose} />);
    const opener = dom.getByTestId('opener');
    opener.focus();
    fireEvent.click(opener);
    const dialog = await dom.findByTestId('shortcuts-dialog');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    fireEvent.keyUp(document, { key: 'Escape' }); // react-native-web's Modal closes on Escape
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    });
  });

  it('every Modal of the app can be closed by the system (Esc, back) and is modal for a screen reader', () => {
    const missing: string[] = [];
    for (const file of sources(SRC)) {
      const text = read(file);
      for (const m of text.matchAll(/<Modal\b[\s\S]*?>/g)) {
        const tag = m[0];
        if (!tag.includes('onRequestClose')) missing.push(`${rel(file)} onRequestClose`);
        if (!tag.includes('accessibilityViewIsModal'))
          missing.push(`${rel(file)} accessibilityViewIsModal`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('the palette is modal: Tab wraps inside it, Esc closes it and focus returns to its button', async () => {
    renderFirm(
      <SearchHost>
        <div data-testid="tabs" />
      </SearchHost>,
      fakeApi(),
      me({ permissions: ['firm.read'] }),
    );
    const opener = dom.getByTestId('search-open');
    opener.focus();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const dialog = await dom.findByTestId('search-overlay');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const stops = dialog.querySelectorAll<HTMLElement>('input, button, [tabindex="0"]');
    const last = stops[stops.length - 1];
    expect(last).toBeTruthy();
    (last as HTMLElement).focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(dom.queryByTestId('search-overlay')).toBeNull();
    });
    expect(document.activeElement).toBe(opener);
  });

  it('trapTarget wraps forwards and backwards and pulls stray focus in', () => {
    const box = document.createElement('div');
    box.innerHTML =
      '<button id="a"></button><input id="b"><button id="c" disabled></button><a href="#" id="d"></a>';
    document.body.append(box);
    const outside = document.createElement('button');
    document.body.append(outside);
    expect(id(trapTarget(box, box.querySelector('#d'), false))).toBe('a');
    expect(id(trapTarget(box, box.querySelector('#a'), true))).toBe('d');
    expect(trapTarget(box, box.querySelector('#b'), false)).toBeNull();
    expect(id(trapTarget(box, outside, false))).toBe('a');
    expect(id(trapTarget(box, outside, true))).toBe('d');
    box.remove();
    outside.remove();
  });

  it('the record and updates side sheet stays non-modal on purpose, with Esc and focus return', () => {
    const sheet = read(join(SRC, 'features/firm/components/SideSheet.tsx'));
    expect(sheet).not.toMatch(/^\s+(aria-modal|accessibilityViewIsModal)\b/m);
    expect(sheet).toMatch(/Why no focus trap/);
    expect(sheet).toMatch(/e\.key === 'Escape'/);
    expect(sheet).toMatch(/useFocusReturn\(\)/);
  });

  it('native: the dialogs say they are dialogs and modal', () => {
    for (const file of [
      'components/ShortcutsHost.tsx',
      'features/questionnaire/components/HelpSheet.tsx',
    ]) {
      const text = read(join(SRC, file));
      expect(text, file).toMatch(/role="dialog"/);
      expect(text, file).toMatch(/aria-modal/);
      expect(text, file).toMatch(/accessibilityViewIsModal/);
    }
  });
});

describe('AF47 skip link and main landmark', () => {
  it('the skip link is the first tab stop, hidden until focused, and moves focus to the main content', () => {
    renderDom(
      <View>
        <SkipToMain />
        <button type="button">nav</button>
        <MainLandmark>
          <button type="button">content</button>
        </MainLandmark>
      </View>,
    );
    const skip = dom.getByTestId('skip-to-main');
    expect(skip.textContent).toBe('Към основното съдържание');
    expect(skip.getAttribute('role')).toBe('link');
    expect(document.body.querySelector('button, [tabindex="0"]')).toBe(skip);
    const main = document.getElementById('main-content');
    expect(main?.getAttribute('role')).toBe('main');
    expect(main?.getAttribute('tabindex')).toBe('-1');
    fireEvent.click(skip);
    expect(document.activeElement).toBe(main);
  });

  it('the wide firm frame has the skip link before the sidebar and one main landmark', () => {
    renderFirm(
      <WorkspaceFrame pathname="/firm" onNavigate={router.push}>
        <div data-testid="page" />
      </WorkspaceFrame>,
      fakeApi(),
    );
    const frame = dom.getByTestId('workspace-frame');
    expect(frame.firstElementChild?.getAttribute('data-testid')).toBe('skip-to-main');
    expect(document.querySelectorAll('[role="main"]')).toHaveLength(1);
    expect(dom.getByTestId('page').closest('[role="main"]')).toBeTruthy();
  });

  it('the firm frame (one tree at every width) and the portal shell mount it too', () => {
    for (const file of [
      'features/firm/components/WorkspaceFrame.tsx',
      'features/portal/components/PortalShell.tsx',
    ]) {
      const text = read(join(SRC, file));
      expect(text, file).toMatch(/<SkipToMain \/>/);
      expect(text, file).toMatch(/<MainLandmark>/);
    }
  });
});

function AnnounceButton({ message }: { message: string }) {
  const announce = useAnnounce();
  return (
    <button
      type="button"
      data-testid="go"
      onClick={() => {
        announce(message);
      }}
    >
      go
    </button>
  );
}

function SayHost() {
  const [message, setMessage] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        data-testid="say"
        onClick={() => {
          setMessage('Sent');
        }}
      >
        say
      </button>
      <Announcement message={message} />
    </>
  );
}

describe('AF47 live region for confirmations', () => {
  it('one polite status region is always in the page and reads what is announced, even twice in a row', () => {
    renderDom(<AnnounceButton message="Saved" />);
    const region = dom.getByTestId('announcer');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.getAttribute('role')).toBe('status');
    expect(region.textContent).toBe('');
    fireEvent.click(dom.getByTestId('go'));
    expect(region.textContent).toBe('Saved');
    fireEvent.click(dom.getByTestId('go'));
    expect(region.textContent).toBe('Saved ');
    expect(document.querySelectorAll('[data-testid="announcer"]')).toHaveLength(1);
  });

  it('Announcement speaks when its message appears or changes, and is silent for none', () => {
    renderDom(<SayHost />);
    const region = dom.getByTestId('announcer');
    expect(region.textContent).toBe('');
    fireEvent.click(dom.getByTestId('say'));
    expect(region.textContent).toBe('Sent');
  });

  it('the confirmations of the firm and the portal are wired to it', () => {
    const wired = [
      'features/records/components/RecordPanel.tsx',
      'features/firm/components/CapacitySettings.tsx',
      'features/firm/components/PortalBrandingCard.tsx',
      'features/firm/components/PortalAccessCard.tsx',
      'features/firm/components/EntityRetentionSection.tsx',
      'features/firm/components/DocumentsScreen.tsx',
      'features/firm/components/TemplateLibraryScreen.tsx',
      'features/notifications/components/NotificationSettingsScreen.tsx',
      'features/portal/components/FeedbackCard.tsx',
    ];
    for (const file of wired) expect(read(join(SRC, file)), file).toMatch(/<Announcement\b/);
  });
});

const headings = (node: React.ReactElement) => {
  const { container } = renderDom(node);
  return Array.from(container.querySelectorAll('h1, h2, h3, [role="heading"]')).map(
    (el) => `${el.tagName.toLowerCase()}:${el.textContent}`,
  );
};

/** The files of the firm and portal where a title-sized header names neither a level nor the frame's own title. */
function looseTitles(): string[] {
  const loose: string[] = [];
  const titleTags = /<Text\b[^>]*?variant="(title|question|questionLarge)"[^>]*?>/g;
  for (const dir of [
    'features/firm',
    'features/portal',
    'features/notifications',
    'features/clientQuestionnaire',
    'features/publicPage',
    'features/publicPageSettings',
    'features/journey',
    'features/portalNotices',
    'features/returnDocuments',
    'features/returnSummary',
  ]) {
    for (const file of sources(join(SRC, dir))) {
      const tags = Array.from(read(file).matchAll(titleTags), (m) => m[0]);
      const headers = tags.filter((tag) => tag.includes('accessibilityRole="header"'));
      const named = /aria-level=\{[12]\}|testID="(firm-title|notif-title)"/;
      if (headers.some((tag) => !named.test(tag))) loose.push(rel(file));
    }
  }
  return loose;
}

describe('AF47 headings', () => {
  it('a page title is an h1 and a panel heading an h2, whatever the variant', () => {
    expect(headingLevel('title', undefined)).toBe(1);
    expect(headingLevel('question', undefined)).toBe(1);
    expect(headingLevel('label', undefined)).toBe(2);
    expect(headingLevel('answer', undefined)).toBe(2);
    expect(headingLevel('title', 2)).toBe(2);
    expect(
      headings(
        <View>
          <Text variant="title" accessibilityRole="header">
            Page
          </Text>
          <Text variant="answer" accessibilityRole="header">
            Panel
          </Text>
          <Text variant="title" accessibilityRole="header" aria-level={2}>
            Card
          </Text>
        </View>,
      ),
    ).toEqual(['h1:Page', 'h2:Panel', 'h2:Card']);
  });

  it('every firm and portal screen frame gives exactly one h1', async () => {
    const { FirmFrame } = await import('../src/features/firm/components/FirmParts');
    expect(
      headings(
        <FirmFrame title="Clients">
          <Text variant="answer" accessibilityRole="header">
            Panel
          </Text>
        </FirmFrame>,
      ),
    ).toEqual(['h1:Clients', 'h2:Panel']);
  });

  it('in the firm and portal sources a title-sized header is a page title only in the frame', () => {
    expect(looseTitles()).toEqual([]);
  });

  it('the portal brand bar is a banner, not a second h1', () => {
    expect(read(join(SRC, 'features/portal/components/PortalHeader.tsx'))).toMatch(/role="banner"/);
  });
});

function LanguageSwitch() {
  const { toggle, lang } = useI18n();
  return (
    <button type="button" data-testid="lang" onClick={toggle}>
      {lang}
    </button>
  );
}

describe('AF47 page language', () => {
  it('<html lang> follows the chosen language', async () => {
    expect(Platform.OS).toBe('web');
    renderDom(<LanguageSwitch />);
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('bg');
    });
    await act(async () => {
      fireEvent.click(dom.getByTestId('lang'));
    });
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('en');
    });
  });

  it('the static page starts in Bulgarian, the default language', () => {
    expect(read(join(SRC, '../public/index.html'))).toMatch(/<html lang="bg">/);
  });
});

describe('AF47 Enter opens a focused row', () => {
  const row = {
    id: 'r1',
    title: 'Sample Client',
    subtitle: '',
    due: '',
    statusLabel: 'Active',
    tone: 'success',
  } as const;

  it('a firm row is a real button in the tab order: Enter (the browser clicks a focused button) opens it', () => {
    const open = vi.fn();
    renderDom(<RowCard row={row} onOpen={open} />);
    const button = dom.getByTestId('row-r1');
    expect(button.tagName).toBe('BUTTON');
    expect(button.tabIndex).toBeGreaterThanOrEqual(0);
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button); // what the browser does for Enter on a focused button
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('a link-shaped row (not a native button) opens on Enter through the pressable', () => {
    const open = vi.fn();
    renderDom(
      <Tap testID="link-row" accessibilityRole="link" onPress={open}>
        <Text>Sample</Text>
      </Tap>,
    );
    const link = dom.getByTestId('link-row');
    expect(link.tabIndex).toBe(0);
    fireEvent.keyDown(link, { key: 'Enter' });
    fireEvent.keyUp(link, { key: 'Enter' });
    expect(open).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(link, { key: 'Enter', repeat: true });
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('no list row of the firm or the portal is a bare Pressable or a div with a click handler', () => {
    const bad: string[] = [];
    for (const dir of [
      'features/firm',
      'features/portal',
      'features/clientQuestionnaire',
      'features/publicPage',
      'features/publicPageSettings',
      'features/journey',
      'features/portalNotices',
      'features/returnDocuments',
      'features/returnSummary',
    ]) {
      for (const file of sources(join(SRC, dir))) {
        if (/<Pressable\b|onClick=|onKeyDown=/.test(read(file))) bad.push(rel(file));
      }
    }
    expect(bad).toEqual([]);
  });
});
