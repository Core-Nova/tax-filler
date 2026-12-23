// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordScreen } from '../src/features/firm/components/RecordScreen';
import { WorkspaceFrame } from '../src/features/firm/components/WorkspaceFrame';
import {
  type NotificationInboxItem,
  noticeAudience,
  noticeTarget,
  parseUpdates,
  targetHref,
  unreadCount,
  updateKind,
  updatesHref,
  updatesOf,
} from '../src/features/firm/model/updates';
import { copy } from '../src/i18n/copy';
import { fakeApi, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: () => null,
}));

const ID = '00000000-0000-4000-8000-0000000000c1';
const counters = { mounts: 0 };

const notice = (
  id: string,
  eventKey: string,
  readAt: string | null = null,
  extra: { path?: string; audience?: 'team' | 'clients' | 'all' } = {},
): NotificationInboxItem => ({
  id,
  eventKey,
  title: `Title ${id}`,
  body: `Body ${id}`,
  path: extra.path ?? '/firm',
  createdAt: '2026-12-09T08:30:00Z',
  readAt,
  ...(extra.audience ? { audience: extra.audience } : {}),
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
  it('shows the unread count on its opener, named by its visible text and the count spoken as new', async () => {
    renderFirm(<Harness />, api());
    await waitFor(() => dom.getByTestId('updates-unread'));
    expect(dom.getByTestId('updates-unread').textContent).toBe('3');
    const opener = dom.getByTestId('updates-open');
    // no label of its own: the name is the title and the count, so it contains the visible text (WCAG 2.5.3)
    expect(opener.getAttribute('aria-label')).toBeNull();
    expect(opener.textContent).toContain(copy('bg', 'firm.updates.open'));
    expect(opener.querySelector('[aria-label]')?.getAttribute('aria-label')).toBe(
      copy('bg', 'firm.updates.newCount', { n: '3' }),
    );
  });

  it('shows no count when the notices cannot be read', async () => {
    renderFirm(<Harness />, api({ inbox: vi.fn(async () => Promise.reject(new Error('x'))) }));
    await waitFor(() => expect(dom.getByTestId('updates-open')).toBeTruthy());
    expect(dom.queryByTestId('updates-unread')).toBeNull();
    expect(dom.getByTestId('updates-open').textContent).toBe(copy('bg', 'firm.updates.open'));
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

const target = (path: string) => noticeTarget({ path });
const audienceOf = (eventKey: string, audience?: 'team' | 'clients' | 'all') =>
  noticeAudience(notice('x', eventKey, null, audience ? { audience } : {}));

const JOB = '00000000-0000-4000-8000-0000000000a1';
const NOTE = '00000000-0000-4000-8000-0000000000b1';
const withPaths = (): { items: NotificationInboxItem[] } => ({
  items: [
    notice(NOTE, 'work.job.assigned', null, { path: `/firm/jobs/${JOB}`, audience: 'team' }),
    notice('00000000-0000-4000-8000-0000000000b2', 'conversation.mention', null, {
      path: '/firm',
      audience: 'team',
    }),
  ],
});

describe('Updates notices open their record (AF45)', () => {
  it('taps a notice to open the record in the side sheet and marks it read; one without a record is plain text', async () => {
    const markNoticeRead = vi.fn(() => Promise.resolve());
    renderFirm(
      <Harness />,
      api({ inbox: vi.fn(() => Promise.resolve(withPaths())), markNoticeRead }),
    );
    await waitFor(() => dom.getByTestId('updates-unread'));
    fireEvent.click(dom.getByTestId('updates-open'));
    await waitFor(() => dom.getByTestId(`update-open-${NOTE}`));
    expect(dom.queryByTestId('update-open-00000000-0000-4000-8000-0000000000b2')).toBeNull();
    expect(dom.getByTestId('update-00000000-0000-4000-8000-0000000000b2')).toBeTruthy();
    expect(dom.getByTestId(`update-open-${NOTE}`).getAttribute('aria-label')).toBe(
      copy('bg', 'firm.updates.openRecord', { title: `Title ${NOTE}` }),
    );
    fireEvent.click(dom.getByTestId(`update-open-${NOTE}`));
    expect(router.push).toHaveBeenLastCalledWith(
      expect.stringMatching(new RegExp(`\\?record=jobs%3A${JOB}$`)),
    );
    await waitFor(() => {
      expect(markNoticeRead).toHaveBeenCalledWith(NOTE);
    });
  });

  it('resolves the path of a notice to a record, a screen or nothing', () => {
    expect(target(`/firm/jobs/${JOB}`)).toEqual({ kind: 'record', type: 'jobs', id: JOB });
    expect(target(`/firm/requests/${JOB}`)).toEqual({ kind: 'record', type: 'requests', id: JOB });
    expect(target(`/firm/invoices/${JOB}`)).toEqual({ kind: 'record', type: 'invoices', id: JOB });
    expect(target(`/firm/aml/${JOB}`)).toEqual({ kind: 'record', type: 'aml-files', id: JOB });
    expect(target(`/firm/clients/${JOB}`)).toEqual({ kind: 'route', href: `/firm/clients/${JOB}` });
    expect(target('/firm/registers')).toEqual({ kind: 'route', href: '/firm/registers' });
    expect(target('/firm/unknown')).toBeNull();
    expect(target('/firm/time')).toEqual({ kind: 'route', href: '/firm/time' });
    // the home a notice falls back to, a single reference with no type, a portal path, nonsense
    expect(target('/firm/today')).toBeNull();
    expect(target('/firm')).toBeNull();
    expect(target('/firm/records/abc')).toBeNull();
    expect(target(`/portal/requests/${JOB}`)).toBeNull();
    expect(target('/firm/jobs/../x')).toBeNull();
    expect(target('https://example.org/firm/jobs/x')).toBeNull();
  });

  it('opens a record in the sheet over the list in the wide frame and on its own screen on the phone', () => {
    const record = { kind: 'record', type: 'jobs', id: JOB } as const;
    expect(targetHref(record, true, '/firm/clients')).toBe(`/firm/clients?record=jobs%3A${JOB}`);
    expect(targetHref(record, false, '/firm/clients')).toBe(`/firm/record/jobs/${JOB}`);
    expect(targetHref({ kind: 'route', href: '/firm/time' }, true, '/firm/clients')).toBe(
      '/firm/time',
    );
  });
});

describe('Updates model', () => {
  it('takes the tab from the audience the notice names and guesses from the key only without one', () => {
    // the catalogue keys are not named by prefix: the audience wins over any guess
    expect(audienceOf('conversation.client_message', 'clients')).toBe('clients');
    expect(audienceOf('conversation.mention', 'clients')).toBe('clients');
    expect(audienceOf('practice.poa.expiring_7', 'clients')).toBe('clients');
    expect(audienceOf('work.job.assigned', 'team')).toBe('team');
    expect(audienceOf('conversation.mention')).toBe('team');
    expect(audienceOf('portal.message')).toBe('clients');
    // an older server names none: the guess by prefix; a newer one says all: in All only, whatever the key looks like
    expect(audienceOf('security.login')).toBeNull();
    expect(audienceOf('document.read', 'all')).toBeNull();
    const items = [
      notice('1', 'practice.poa.expiring_7', null, { audience: 'clients' }),
      notice('2', 'work.timesheet.submitted', null, { audience: 'team' }),
      notice('3', 'security.login'),
      notice('4', 'document.read', null, { audience: 'all' }),
    ];
    expect(updatesOf(items, 'clients').map((n) => n.id)).toEqual(['1']);
    expect(updatesOf(items, 'team').map((n) => n.id)).toEqual(['2']);
    expect(updatesOf(items, 'all')).toHaveLength(4);
  });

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
