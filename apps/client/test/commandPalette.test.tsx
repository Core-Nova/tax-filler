// @vitest-environment jsdom
import type { FirmSearchResult } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchHost } from '../src/features/firm/components/SearchHost';
import { SheetFrameContext } from '../src/features/firm/hooks/useOpenRecord';
import {
  commandEntries,
  filterEntries,
  moveActive,
  optionName,
  pageEntries,
  recentFirst,
  remember,
} from '../src/features/firm/model/palette';
import { copy } from '../src/i18n/copy';
import { fakeApi, me, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

const label = (key: string) => copy('bg', key);
const hits: FirmSearchResult = {
  items: [
    { type: 'jobs', id: 'j1', title: 'Sample VAT return', stateLabel: 'In review' },
    { type: 'clients', id: 'c1', title: 'Sample Trade EOOD' },
  ],
};
const search = () => vi.fn(async (..._a: unknown[]) => hits);

const ALL = ['firm.read', 'job.read', 'client.read', 'invoice.read', 'meeting.write', 'aml.read'];
const partner = me({ permissions: [...ALL, 'firm.manage'] });
const staff = me({ permissions: ALL });

beforeEach(() => {
  router.push.mockReset();
});

const open = (member = partner, api = fakeApi({ search: search() }), framed = false) => {
  const host = (
    <SheetFrameContext.Provider value={framed}>
      <SearchHost>
        <div data-testid="tabs" />
      </SearchHost>
    </SheetFrameContext.Provider>
  );
  renderFirm(host, api, member);
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
};
const input = () => dom.getByTestId('search-input') as HTMLInputElement;
const typeText = (value: string) => fireEvent.change(input(), { target: { value } });

type Member = ReturnType<typeof me>;
const pageIds = (m: Member) => pageEntries(m, label).map((e) => e.id);
const commandIds = (m: Member) => commandEntries(m, label).map((e) => e.id);
const optionIds = () => dom.getAllByRole('option').map((o) => o.getAttribute('data-testid'));
const options = () => dom.getAllByRole('option');

describe('palette entries (model)', () => {
  it('lists the pages the member may open, by the sidebar and More rules', () => {
    expect(pageIds(staff)).toEqual(
      expect.arrayContaining(['page:today', 'page:inbox', 'page:billing', 'page:aml']),
    );
    const narrow = pageIds(me({ permissions: ['firm.read'] }));
    expect(narrow).not.toContain('page:billing');
    expect(narrow).not.toContain('page:aml');
    expect(narrow).not.toContain('page:access-log');
    expect(pageIds(me({ permissions: ['firm.read', 'audit.read.firm'] }))).toContain(
      'page:access-log',
    );
    expect(
      pageEntries(staff, label).every((e) => e.label !== '' && !e.label.startsWith('firm.')),
    ).toBe(true);
  });

  it('shows Team and settings commands to firm.manage only, and meetings to meeting.write', () => {
    expect(commandIds(partner)).toEqual(
      expect.arrayContaining(['command:invite', 'command:settings', 'command:meeting']),
    );
    expect(commandIds(staff)).not.toContain('command:invite');
    expect(commandIds(staff)).not.toContain('command:settings');
    expect(commandIds(me({ permissions: ['firm.read'] }))).not.toContain('command:meeting');
    expect(commandIds(me({ permissions: ['firm.read'] }))).not.toContain('command:invoice');
    expect(commandEntries(partner, label).every((e) => !e.label.startsWith('firm.'))).toBe(true);
  });

  it('filters by words, puts recents first and wraps the active index', () => {
    const entries = commandEntries(partner, label);
    expect(filterEntries(entries, '').length).toBe(entries.length);
    expect(
      filterEntries(entries, copy('bg', 'firm.palette.cmd.upload').toUpperCase()),
    ).toHaveLength(1);
    expect(filterEntries(entries, 'zzzz')).toHaveLength(0);
    const last = entries[entries.length - 1]!;
    expect(recentFirst(entries, [last.id])[0]).toBe(last);
    expect(remember(['a', 'b'], 'b')).toEqual(['b', 'a']);
    expect(moveActive(-1, -1, 3)).toBe(2);
    expect(moveActive(2, 1, 3)).toBe(0);
    expect(moveActive(0, 1, 0)).toBe(-1);
  });
});

describe('command palette (AF46)', () => {
  it('opens on Ctrl K with pages and commands, as a combobox over a listbox', async () => {
    open();
    await waitFor(() => dom.getByTestId('search-overlay'));
    expect(dom.getByTestId('palette-group-pages')).toBeTruthy();
    expect(dom.getByTestId('palette-group-commands')).toBeTruthy();
    expect(dom.queryByTestId('palette-group-records')).toBeNull();
    expect(input().getAttribute('role')).toBe('combobox');
    expect(input().getAttribute('aria-controls')).toBe('palette-listbox');
    expect(dom.getByRole('listbox')).toBeTruthy();
    expect(dom.getAllByRole('option').length).toBeGreaterThan(5);
    const first = dom.getAllByRole('option')[0]!;
    expect(first.getAttribute('aria-selected')).toBe('true');
    expect(input().getAttribute('aria-activedescendant')).toBe(first.id);
    expect(dom.getByTestId('palette-status').textContent).toMatch(/\d+/);
  });

  it('adds a Records group from the search and filters the other groups by the typed text', async () => {
    const api = fakeApi({ search: search() });
    open(partner, api);
    typeText('Sample');
    await waitFor(() => dom.getByTestId('hit-j1'));
    expect(dom.getByTestId('palette-group-records')).toBeTruthy();
    expect(dom.queryByTestId('palette-group-pages')).toBeNull();
    typeText(copy('bg', 'firm.palette.cmd.upload').slice(0, 5));
    await waitFor(() => dom.getByTestId('palette-command-upload'));
    expect(dom.queryByTestId('palette-command-invite')).toBeNull();
  });

  it('hides Team and settings commands from a member without firm.manage', async () => {
    open(staff);
    await waitFor(() => dom.getByTestId('palette-command-upload'));
    expect(dom.queryByTestId('palette-command-invite')).toBeNull();
    expect(dom.queryByTestId('palette-command-settings')).toBeNull();
  });

  it('moves with the arrows, runs with Enter and goes to the screen of the command', async () => {
    open();
    await waitFor(() => dom.getByTestId('search-input'));
    typeText(copy('bg', 'firm.palette.cmd.meeting'));
    await waitFor(() => dom.getByTestId('palette-command-meeting'));
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    expect(dom.getByTestId('palette-command-meeting').getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(router.push).toHaveBeenCalledWith('/firm/calendar');
    await waitFor(() => expect(dom.queryByTestId('search-overlay')).toBeNull());
  });

  it('ArrowDown changes the active option and the field names it', async () => {
    open();
    await waitFor(() => dom.getByTestId('search-input'));

    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(options()[1]!.getAttribute('aria-selected')).toBe('true');
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[1]!.id);
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    expect(options()[options().length - 1]!.getAttribute('aria-selected')).toBe('true');
  });

  it('opens a record in the side sheet inside the frame and on its screen outside it', async () => {
    open(partner, fakeApi({ search: search() }), true);
    typeText('Sample');
    await waitFor(() => dom.getByTestId('hit-j1'));
    fireEvent.click(dom.getByTestId('hit-j1'));
    expect(router.push).toHaveBeenCalledWith(expect.stringContaining('?record=jobs%3Aj1'));
  });

  it('opens a record on its full screen when not in the frame, and a client on its overview', async () => {
    open();
    typeText('Sample');
    await waitFor(() => dom.getByTestId('hit-j1'));
    fireEvent.click(dom.getByTestId('hit-j1'));
    expect(router.push).toHaveBeenCalledWith('/firm/record/jobs/j1');
    fireEvent.keyDown(document, { key: 'k', metaKey: true });
    typeText('Sample');
    await waitFor(() => dom.getByTestId('hit-c1'));
    fireEvent.click(dom.getByTestId('hit-c1'));
    expect(router.push).toHaveBeenLastCalledWith('/firm/clients/c1');
  });

  it('lists a picked entry first the next time', async () => {
    open();
    await waitFor(() => dom.getByTestId('palette-command-invoice'));

    expect(optionIds().indexOf('palette-command-invoice')).toBeGreaterThan(
      optionIds().indexOf('palette-command-upload'),
    );
    fireEvent.click(dom.getByTestId('palette-command-invoice'));
    await waitFor(() => expect(dom.queryByTestId('search-overlay')).toBeNull());
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await waitFor(() => dom.getByTestId('palette-command-invoice'));
    expect(optionIds().indexOf('palette-command-invoice')).toBeLessThan(
      optionIds().indexOf('palette-command-upload'),
    );
  });

  it('closes on Esc and gives focus back to the button that opened it', async () => {
    renderFirm(
      <SearchHost>
        <div />
      </SearchHost>,
      fakeApi({ search: search() }),
      partner,
    );
    const button = dom.getByTestId('search-open');
    button.focus();
    fireEvent.click(button);
    await waitFor(() => dom.getByTestId('search-overlay'));
    fireEvent.keyDown(input(), { key: 'Escape' });
    await waitFor(() => expect(dom.queryByTestId('search-overlay')).toBeNull());
    expect(document.activeElement).toBe(button);
  });
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : [path];
  });
}

const nameOf = (id: string, lang: 'bg' | 'en', recent = false) => {
  const entry = pageEntries(partner, (k) => copy(lang, k)).find((e) => e.id === id);
  if (!entry) throw new Error(`no page entry ${id}`);
  return optionName(entry, recent ? [copy(lang, 'firm.palette.recent')] : [], true);
};

describe('palette option names (WCAG 2.5.3)', () => {
  it('contains the label and the shortcut hint of Workflows and Settings, in both languages', () => {
    expect(nameOf('page:workflows', 'en')).toBe(`${copy('en', 'firm.wf.title')} G W`);
    expect(nameOf('page:settings', 'bg')).toBe(`${copy('bg', 'firm.area.settings.title')} G S`);
  });

  it('follows the drawn order: label, hint, second line; no hint where none is shown', () => {
    expect(nameOf('page:workflows', 'bg', true)).toBe(
      `${copy('bg', 'firm.wf.title')} G W ${copy('bg', 'firm.palette.recent')}`,
    );
    const entry = pageEntries(partner, label).find((e) => e.id === 'page:workflows');
    expect(entry && optionName(entry, [], false)).toBe(copy('bg', 'firm.wf.title'));
  });

  it('the rendered Workflows option carries the hint in its name', async () => {
    open();
    await waitFor(() => {
      expect(dom.getByTestId('palette-page-workflows')).toBeTruthy();
    });
    expect(dom.getByTestId('palette-page-workflows').getAttribute('aria-label')).toBe(
      `${copy('bg', 'firm.wf.title')} G W`,
    );
  });
});

describe('client portal', () => {
  it('has no palette and no firm search: no portal source reaches them', () => {
    const files = [
      ...sources(join(__dirname, '../src/app/portal')),
      ...sources(join(__dirname, '../src/features/portal')),
    ].filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(
        /SearchHost|SearchOverlay|PaletteList|useSearch/,
      );
    }
  });
});
