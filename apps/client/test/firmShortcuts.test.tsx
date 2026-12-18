// @vitest-environment jsdom
import { act, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { Appearance, Platform } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceFrame } from '../src/features/firm/components/WorkspaceFrame';
import { ShortcutsHost } from '../src/components/ShortcutsHost';
import { pageEntries } from '../src/features/firm/model/palette';
import {
  FIRM_SHORTCUT_ROWS,
  GO_KEYS,
  GO_WINDOW_MS,
  firmKeyOf,
  goHref,
} from '../src/features/firm/model/shortcuts';
import { messages } from '../src/i18n/messages';
import { copy } from '../src/features/records/model/copy';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

const ALL = [
  'firm.read',
  'job.read',
  'client.read',
  'invoice.read',
  'meeting.write',
  'firm.manage',
];
const JOB = '00000000-0000-4000-8000-0000000000b1';

const api = () =>
  fakeApi({
    get: vi.fn(async () => record({ id: JOB, type: 'job', data: { title: 'Sample job' } })),
    history: vi.fn(async () => ({ items: [], nextCursor: null })),
    comments: vi.fn(async () => ({ items: [], nextCursor: null })),
  });

const frame = (
  member = me({ permissions: ALL }),
  sheet: { type: 'jobs'; id: string } | null = null,
) =>
  renderFirm(
    <>
      <input data-testid="field" />
      <WorkspaceFrame
        pathname="/firm/inbox"
        onNavigate={router.push}
        sheet={sheet}
        onCloseSheet={vi.fn()}
      >
        <div data-testid="main" />
      </WorkspaceFrame>
      <ShortcutsHost />
    </>,
    api(),
    member,
  );

const press = (
  key: string,
  over: Partial<KeyboardEventInit> = {},
  target: Element = document.body,
) => fireEvent.keyDown(target, { key, ...over });

beforeEach(() => {
  router.push.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
});

const k = (key: string, over: Record<string, boolean> = {}) => ({
  key,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  shiftKey: false,
  ...over,
});

describe('firmKeyOf', () => {
  it('maps N, C, G and ? and waits for a letter after G', () => {
    expect(firmKeyOf(k('n'), false, false)).toEqual({ kind: 'new' });
    expect(firmKeyOf(k('c'), false, false)).toEqual({ kind: 'comment' });
    expect(firmKeyOf(k('g'), false, false)).toEqual({ kind: 'go' });
    expect(firmKeyOf(k('?', { shiftKey: true }), false, false)).toEqual({ kind: 'help' });
    expect(firmKeyOf(k('c'), false, true)).toEqual({ kind: 'letter', letter: 'c' });
    expect(firmKeyOf(k('x'), false, false)).toBeNull();
  });

  it('ignores typing and any held modifier', () => {
    expect(firmKeyOf(k('n'), true, false)).toBeNull();
    for (const mod of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey']) {
      expect(firmKeyOf(k('n', { [mod]: true }), false, false)).toBeNull();
    }
  });
});

describe('go targets', () => {
  it('lists the pages of the design, workflows included (AF52)', () => {
    expect(Object.keys(GO_KEYS).sort()).toEqual(['b', 'c', 'd', 'i', 'p', 's', 't', 'w']);
    expect(goHref(me({ permissions: ALL }), 'w')).toBe('/firm/workflows');
  });

  it('only the pages the member may open', () => {
    const staff = me({ permissions: ['firm.read'] });
    expect(goHref(staff, 't')).toBe('/firm');
    expect(goHref(staff, 'c')).toBe('/firm/clients');
    expect(goHref(staff, 'p')).toBeNull();
    expect(goHref(staff, 'b')).toBeNull();
    expect(goHref(me({ permissions: ALL }), 'p')).toBe('/firm/pipelines');
    expect(goHref(me({ permissions: ALL }), 'b')).toBe('/firm/billing');
  });
});

describe('firm shortcuts in the frame (AF46)', () => {
  it('G then a letter goes to the page', () => {
    frame();
    press('g');
    press('i');
    expect(router.push).toHaveBeenCalledWith('/firm/inbox');
    press('g');
    press('s');
    expect(router.push).toHaveBeenLastCalledWith('/firm/settings');
  });

  it('G then a letter for a page the member may not open does nothing', () => {
    frame(me({ permissions: ['firm.read'] }));
    press('g');
    press('p');
    press('g');
    press('b');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('the letter must come within 1.5 seconds', () => {
    vi.useFakeTimers();
    frame();
    press('g');
    act(() => {
      vi.advanceTimersByTime(GO_WINDOW_MS + 50);
    });
    press('t');
    expect(router.push).not.toHaveBeenCalled();
    press('g');
    act(() => {
      vi.advanceTimersByTime(GO_WINDOW_MS - 100);
    });
    press('t');
    expect(router.push).toHaveBeenCalledWith('/firm');
  });

  it('N opens the palette on Commands only', async () => {
    frame();
    press('n');
    await waitFor(() => dom.getByTestId('search-overlay'));
    expect(dom.getByTestId('palette-group-commands')).toBeTruthy();
    expect(dom.queryByTestId('palette-group-pages')).toBeNull();
    expect(dom.queryByTestId('palette-group-records')).toBeNull();
  });

  it('C focuses the comment field of the open record; without a record it does nothing', async () => {
    frame(me({ permissions: ALL }), { type: 'jobs', id: JOB });
    await waitFor(() => dom.getByTestId('record-sheet'));
    press('c');
    await waitFor(() => dom.getByTestId('comments'));
    await waitFor(() => expect(document.activeElement).toBe(dom.getByTestId('comment-input')));
  });

  it('C without an open record changes nothing', () => {
    frame();
    press('c');
    expect(dom.queryByTestId('record-sheet')).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('never fires while typing, with a modifier, or behind the palette', async () => {
    frame();
    const field = dom.getByTestId('field');
    press('g', {}, field);
    press('i', {}, field);
    press('n', {}, field);
    press('?', {}, field);
    press('g', { ctrlKey: true });
    press('i', { ctrlKey: true });
    press('g', { metaKey: true });
    press('n', { altKey: true });
    expect(router.push).not.toHaveBeenCalled();
    expect(dom.queryByTestId('search-overlay')).toBeNull();
    expect(dom.queryByTestId('shortcuts-dialog')).toBeNull();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await waitFor(() => dom.getByTestId('search-overlay'));
    press('g');
    press('t');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('? opens the help list, Esc closes it and focus returns', async () => {
    frame();
    const field = dom.getByTestId('field') as HTMLInputElement;
    const opener = dom.getByTestId('search-open');
    opener.focus();
    press('?', { shiftKey: true });
    await waitFor(() => dom.getByTestId('shortcuts-dialog'));
    expect(dom.getAllByTestId('shortcuts-dialog')).toHaveLength(1);
    for (const row of FIRM_SHORTCUT_ROWS) {
      expect(dom.getByTestId(`shortcut-keys-${row.label}`).textContent).toBe(row.keys);
    }
    expect(dom.getByTestId('shortcut-keys-firm.shortcuts.today').textContent).toBe('G T');
    press('Escape');
    await waitFor(() => expect(dom.queryByTestId('shortcuts-dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(field).toBeTruthy();
  });

  it('has text in Bulgarian and English for every row', () => {
    for (const lang of ['bg', 'en'] as const) {
      for (const row of FIRM_SHORTCUT_ROWS) expect(messages[lang][row.label]).toBeTruthy();
    }
  });
});

describe('palette hints and the phone', () => {
  it('shows the hints on the web and the pages carry them', async () => {
    frame();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await waitFor(() => dom.getByTestId('search-overlay'));
    expect(dom.getByTestId('palette-page-inbox-hint').textContent).toBe('G I');
    expect(dom.getByTestId('palette-page-today-hint').textContent).toBe('G T');
    expect(dom.queryByTestId('palette-page-calendar-hint')).toBeNull();
    const entries = pageEntries(me({ permissions: ALL }), (key) => copy('bg', key));
    expect(entries.find((e) => e.id === 'page:settings')?.hint).toBe('G S');
  });

  it('has no hints and no shortcuts on a phone', async () => {
    Appearance.setColorScheme ??= () => undefined;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    frame();
    press('g');
    press('i');
    press('n');
    press('?', { shiftKey: true });
    expect(router.push).not.toHaveBeenCalled();
    expect(dom.queryByTestId('search-overlay')).toBeNull();
    expect(dom.queryByTestId('shortcuts-dialog')).toBeNull();
    fireEvent.click(dom.getByTestId('search-open'));
    await waitFor(() => dom.getByTestId('search-overlay'));
    expect(dom.queryByTestId('palette-page-inbox-hint')).toBeNull();
    expect(dom.getByTestId('palette-group-pages')).toBeTruthy();
  });
});
