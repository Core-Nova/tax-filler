// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordScreen } from '../src/features/firm/components/RecordScreen';
import { WorkspaceFrame } from '../src/features/firm/components/WorkspaceFrame';
import {
  parseUpdates,
  unreadCount,
  updateKind,
  updatesHref,
  updatesOf,
} from '../src/features/firm/model/updates';
import { copy } from '../src/features/records/model/copy';
import { fakeApi, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: () => null,
}));

const ID = '00000000-0000-4000-8000-0000000000c1';
const counters = { mounts: 0 };

const notice = (id: string, eventKey: string, readAt: string | null = null) => ({
  id,
  eventKey,
  title: `Title ${id}`,
  body: `Body ${id}`,
  path: '/firm',
  createdAt: '2026-12-09T08:30:00Z',
  readAt,
});

const inbox = () => ({
  items: [
    notice('00000000-0000-4000-8000-000000000001', 'conversation.mention'),
    notice('00000000-0000-4000-8000-000000000002', 'portal.message'),
    notice('00000000-0000-4000-8000-000000000003', 'document.read', '2026-12-09T09:00:00Z'),
    notice('00000000-0000-4000-8000-000000000004', 'security.login'),
  ],
});

function api(over = {}) {
  return fakeApi({
    inbox: vi.fn(async () => inbox()),
    markNoticeRead: vi.fn(async () => undefined),
    get: vi.fn(async () =>
      record({ id: ID, type: 'client', data: { name: 'Sample Client' }, actions: [] }),
    ),
    history: vi.fn(async () => ({ items: [], nextCursor: null })),
    comments: vi.fn(async () => ({ items: [], nextCursor: null })),
    ...over,
  });
}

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

/** The frame as the layout wires it: the address (here a variable) names the open Updates tab. */
function Harness() {
  const [tab, setTab] = useState<ReturnType<typeof parseUpdates>>(null);
  useEffect(() => {
    router.push.mockImplementation((href: string) => {
      setTab(parseUpdates(new URL(href, 'http://x').searchParams.get('updates') ?? undefined));
    });
  }, []);
  return (
    <WorkspaceFrame
      pathname="/firm/clients"
      onNavigate={router.push}
      updatesTab={tab}
      onCloseSheet={() => setTab(null)}
    >
      <List />
    </WorkspaceFrame>
  );
}

beforeEach(() => {
  counters.mounts = 0;
  router.push.mockReset();
});

describe('Updates side sheet (AF45)', () => {
  it('shows the unread count on its opener, spoken in the label', async () => {
    renderFirm(<Harness />, api());
    await waitFor(() => dom.getByTestId('updates-unread'));
    expect(dom.getByTestId('updates-unread').textContent).toBe('3');
    expect(dom.getByTestId('updates-open').getAttribute('aria-label')).toBe(
      copy('bg', 'firm.updates.openCount', { n: '3' }),
    );
  });

  it('shows no count when the notices cannot be read', async () => {
    renderFirm(<Harness />, api({ inbox: vi.fn(async () => Promise.reject(new Error('x'))) }));
    await waitFor(() => expect(dom.getByTestId('updates-open')).toBeTruthy());
    expect(dom.queryByTestId('updates-unread')).toBeNull();
    expect(dom.getByTestId('updates-open').getAttribute('aria-label')).toBe(
      copy('bg', 'firm.updates.open'),
    );
  });

  it('opens over the list, filters by Team and Clients, closes, and never remounts the list', async () => {
    renderFirm(<Harness />, api());
    const input = dom.getByTestId('list-filter') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'anna' } });
    await waitFor(() => dom.getByTestId('updates-unread'));
    fireEvent.click(dom.getByTestId('updates-open'));
    expect(router.push).toHaveBeenCalledWith(updatesHref('/firm/clients', 'all'));
    await waitFor(() => dom.getByTestId('updates-sheet'));
    await waitFor(() => dom.getByTestId('update-00000000-0000-4000-8000-000000000001'));
    expect(dom.getAllByText(/^Title /)).toHaveLength(4);
    fireEvent.click(dom.getByTestId('sheet-tab-team'));
    expect(dom.getAllByText(/^Title /).map((n) => n.textContent)).toEqual([
      expect.stringContaining('Title 00000000-0000-4000-8000-000000000001'),
    ]);
    fireEvent.click(dom.getByTestId('sheet-tab-clients'));
    expect(dom.getAllByText(/^Title /)).toHaveLength(2);
    expect(dom.getByTestId('sheet-tab-team').getAttribute('aria-label')).toContain('1');
    fireEvent.click(dom.getByTestId('sheet-close'));
    await waitFor(() => expect(dom.queryByTestId('updates-sheet')).toBeNull());
    expect(dom.getByTestId('list-filter')).toBe(input);
    expect(input.value).toBe('anna');
    expect(counters.mounts).toBe(1);
  });

  it('marks a notice read and the count follows', async () => {
    let read = false;
    const markNoticeRead = vi.fn(async () => {
      read = true;
    });
    const inboxFn = vi.fn(async () => ({
      items: inbox().items.map((n, i) => (read && i === 0 ? { ...n, readAt: 'x' } : n)),
    }));
    renderFirm(<Harness />, api({ markNoticeRead, inbox: inboxFn }));
    await waitFor(() => dom.getByTestId('updates-unread'));
    fireEvent.click(dom.getByTestId('updates-open'));
    await waitFor(() => dom.getByTestId('update-read-00000000-0000-4000-8000-000000000001'));
    fireEvent.click(dom.getByTestId('update-read-00000000-0000-4000-8000-000000000001'));
    await waitFor(() => expect(dom.getByTestId('updates-unread').textContent).toBe('2'));
    expect(markNoticeRead).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001');
  });

  it('Esc closes it', async () => {
    renderFirm(<Harness />, api());
    fireEvent.click(dom.getByTestId('updates-open'));
    await waitFor(() => dom.getByTestId('updates-sheet'));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(dom.queryByTestId('updates-sheet')).toBeNull());
  });
});

describe('Updates model', () => {
  it('sorts events into Team and Clients and counts the unread', () => {
    expect(updateKind('conversation.mention')).toBe('team');
    expect(updateKind('portal.message')).toBe('clients');
    expect(updateKind('security.login')).toBeNull();
    const items = inbox().items;
    expect(updatesOf(items, 'all')).toHaveLength(4);
    expect(updatesOf(items, 'team')).toHaveLength(1);
    expect(updatesOf(items, 'clients')).toHaveLength(2);
    expect(unreadCount(items)).toBe(3);
  });

  it('reads the address parameter', () => {
    expect(parseUpdates(undefined)).toBeNull();
    expect(parseUpdates('team')).toBe('team');
    expect(parseUpdates('nonsense')).toBe('all');
    expect(updatesHref('/firm', 'clients')).toBe('/firm?updates=clients');
  });
});

describe('record tabs on a full screen (AF45, phone)', () => {
  it('shows the four tabs without a side sheet and switches between them', async () => {
    renderFirm(<RecordScreen type="clients" id={ID} />, api());
    await waitFor(() => dom.getByTestId('record-panel'));
    expect(dom.queryByTestId('record-sheet')).toBeNull();
    for (const key of ['details', 'comments', 'history', 'how']) {
      expect(dom.getByTestId(`sheet-tab-${key}`).textContent).toBe(
        copy('bg', `firm.sheet.tab.${key}`),
      );
    }
    fireEvent.click(dom.getByTestId('sheet-tab-comments'));
    expect(dom.getByTestId('sheet-no-comments')).toBeTruthy();
    fireEvent.click(dom.getByTestId('sheet-tab-history'));
    expect(dom.getByTestId('record-history')).toBeTruthy();
    fireEvent.click(dom.getByTestId('sheet-tab-how'));
    expect(dom.getByTestId('sheet-how')).toBeTruthy();
    fireEvent.click(dom.getByTestId('sheet-tab-details'));
    expect(dom.getByTestId('record-panel')).toBeTruthy();
  });
});
