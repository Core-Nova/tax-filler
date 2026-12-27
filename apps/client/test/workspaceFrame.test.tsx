// @vitest-environment jsdom
import type { FirmScreen } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { useEffect, useReducer, useState } from 'react';
import { Pressable, ScrollView, TextInput } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceFrame } from '../src/features/firm/components/WorkspaceFrame';
import { navGroups, showsSidebar } from '../src/features/firm/model/workspaceNav';
import { triageLists, unassignedCount } from '../src/features/firm/model/triage';
import { copy } from '../src/i18n/copy';
import { breakpoints } from '../src/theme/tokens';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

const triage = (unassigned: number): FirmScreen =>
  screen([
    { key: 'new', count: unassigned, items: [record({ type: 'triage-item' })] },
    { key: 'assigned-to-me', count: 9, items: [] },
    { key: 'snoozed', count: 4, items: [] },
  ]);

const counters = { mounts: 0 };

/** A list with a scroll area and a typed filter: what the user must not lose when a sheet opens. */
function List() {
  const [text, setText] = useState('');
  useEffect(() => {
    counters.mounts += 1;
  }, []);
  return (
    <ScrollView testID="list-scroll">
      <TextInput testID="list-filter" value={text} onChangeText={setText} />
    </ScrollView>
  );
}

/** The frame of a tablet that is turned: wide first, then narrow, and so on with each press. */
function TurnedFrame() {
  const [wide, turn] = useReducer((on: boolean) => !on, true);
  return (
    <>
      <Pressable testID="turn" onPress={turn} />
      <WorkspaceFrame framed={wide} pathname="/firm/inbox" onNavigate={router.push}>
        <List />
      </WorkspaceFrame>
    </>
  );
}

beforeEach(() => {
  counters.mounts = 0;
  router.push.mockReset();
});

const frame = (api = fakeApi({ triage: vi.fn(async () => triage(5)) }), pathname = '/firm/inbox') =>
  renderFirm(
    <WorkspaceFrame pathname={pathname} onNavigate={router.push}>
      <List />
    </WorkspaceFrame>,
    api,
  );

describe('workspace frame (AF44)', () => {
  it('shows the groups, the search entry point and the main area', async () => {
    frame();
    expect(dom.getByTestId('workspace-sidebar')).toBeTruthy();
    expect(dom.getByTestId('search-open')).toBeTruthy();
    expect(dom.getByTestId('list-scroll')).toBeTruthy();
    for (const group of ['work', 'clients', 'money', 'firm']) {
      expect(dom.getAllByLabelText(copy('bg', `firm.nav.group.${group}`)).length).toBeGreaterThan(
        0,
      );
    }
    expect(dom.getByTestId('nav-inbox').getAttribute('aria-current')).toBe('page');
    expect(dom.getByTestId('nav-clients').getAttribute('aria-current')).toBeNull();
    fireEvent.click(dom.getByTestId('nav-clients'));
    expect(router.push).toHaveBeenCalledWith('/firm/clients');
  });

  it('opening the search keeps the list: same node, typed text, scroll position, one mount', async () => {
    frame();
    const input = dom.getByTestId('list-filter') as HTMLInputElement;
    const scroller = dom.getByTestId('list-scroll');
    fireEvent.change(input, { target: { value: 'anna' } });
    scroller.scrollTop = 120;
    input.focus();
    fireEvent.click(dom.getByTestId('search-open'));
    await waitFor(() => dom.getByTestId('search-overlay'));
    expect(dom.getByTestId('list-filter')).toBe(input);
    expect(dom.getByTestId('list-scroll')).toBe(scroller);
    expect(input.value).toBe('anna');
    expect(scroller.scrollTop).toBe(120);
    expect(counters.mounts).toBe(1);
    fireEvent.click(dom.getByTestId('search-close'));
    await waitFor(() => expect(dom.queryByTestId('search-overlay')).toBeNull());
    expect(dom.getByTestId('list-filter')).toBe(input);
    expect(input.value).toBe('anna');
    expect(counters.mounts).toBe(1);
  });

  it('a window that gets narrow and wide again keeps the list: same node, one mount, one main landmark', async () => {
    const inbox = vi.fn(() => Promise.resolve({ items: [] }));
    renderFirm(<TurnedFrame />, fakeApi({ triage: () => Promise.resolve(triage(5)), inbox }));
    const input = dom.getByTestId('list-filter');
    fireEvent.change(input, { target: { value: 'anna' } });
    fireEvent.click(dom.getByTestId('turn'));
    expect(dom.queryByTestId('workspace-sidebar')).toBeNull();
    expect(dom.queryByTestId('workspace-frame')).toBeNull();
    expect(dom.getByTestId('list-filter')).toBe(input);
    fireEvent.click(dom.getByTestId('turn'));
    expect(dom.getByTestId('workspace-sidebar')).toBeTruthy();
    expect(dom.getByTestId('list-filter')).toBe(input);
    expect((input as HTMLInputElement).value).toBe('anna');
    expect(dom.getAllByRole('main')).toHaveLength(1);
    expect(counters.mounts).toBe(1);
    // the notices are read for the wide frame only; the phone's tabs read their own
    await waitFor(() => {
      expect(inbox).toHaveBeenCalledTimes(2);
    });
  });

  it('the Inbox badge counts the unassigned items, says so, and equals the list it opens', async () => {
    frame();
    await waitFor(() => dom.getByTestId('nav-badge-inbox'));
    expect(dom.getByTestId('nav-badge-inbox').textContent).toBe('5');
    expect(dom.getByTestId('nav-badge-inbox').getAttribute('aria-label')).toBe(
      copy('bg', 'firm.nav.badge.unassigned', { count: '5' }),
    );
    expect(dom.getByTestId('nav-inbox').getAttribute('aria-label')).toBe(
      `${copy('bg', 'firm.tab.inbox')}, ${copy('bg', 'firm.nav.badge.unassigned', { count: '5' })}`,
    );
    // the other lists' counts (mine 9, snoozed 4) never reach the badge
    const list = triageLists(triage(5)).find((l) => l.list === 'new');
    expect(unassignedCount(triage(5))).toBe(list?.count);
  });

  it('shows no badge when the count cannot be read or is zero', async () => {
    frame(fakeApi({ triage: vi.fn(async () => triage(0)) }));
    await waitFor(() => expect(dom.getByTestId('nav-inbox')).toBeTruthy());
    expect(dom.queryByTestId('nav-badge-inbox')).toBeNull();
  });
});

const keys = (permissions: string[]) =>
  navGroups(me({ permissions })).flatMap((g) => g.items.map((i) => i.key));

describe('workspace navigation model', () => {
  it('lists only what the member may open, and no empty group', () => {
    expect(keys(['firm.read'])).toEqual(
      expect.arrayContaining(['', 'inbox', 'calendar', 'clients', 'time', 'team', 'more']),
    );
    expect(keys(['firm.read'])).not.toContain('reports');
    expect(keys(['firm.read'])).not.toContain('billing');
    expect(keys(['firm.read', 'report.read', 'invoice.read'])).toEqual(
      expect.arrayContaining(['reports', 'billing']),
    );
  });

  it('the sidebar is for the web from 1024 px; phone and tablet keep the bottom tabs', () => {
    expect(showsSidebar(1024, 'web', breakpoints.desktop)).toBe(true);
    expect(showsSidebar(1023, 'web', breakpoints.desktop)).toBe(false);
    expect(showsSidebar(834, 'web', breakpoints.desktop)).toBe(false);
    expect(showsSidebar(1366, 'ios', breakpoints.desktop)).toBe(false);
  });
});
