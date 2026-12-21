// @vitest-environment jsdom
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InboxScreen } from '../src/features/firm/components/InboxScreen';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { idParam, inboxHref } from '../src/features/firm/model/inbox';
import { copy } from '../src/i18n/copy';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { fakeApi, me, record, screen } from './firmFixtures';

const layout = vi.hoisted(() => ({ narrow: false }));
vi.mock('../src/features/firm/hooks/useNarrow', () => ({ useNarrow: () => layout.narrow }));
vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
}));

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const THREAD = '00000000-0000-4000-8000-0000000000d1';

const label = (key: string, params?: Record<string, string>) => copy('bg', key, params);

function renderInbox(ui: React.ReactElement, api: FirmApi) {
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={me()} api={api}>
        {ui}
      </FirmProvider>
    </PlatformProvider>,
  );
}

/** The BFF as fetch sees it: a thread by path; any other path is 404 (also a thread that is not available). */
function bff(answers: Record<string, unknown>) {
  const paths: string[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    paths.push(`${(init.method ?? 'GET').toUpperCase()} ${path}`);
    const answer = answers[path];
    if (answer === undefined) {
      return Promise.resolve(new Response('{"code":"not_found"}', { status: 404 }));
    }
    return Promise.resolve(new Response(JSON.stringify(answer), { status: 200 }));
  });
  return paths;
}

const thread = () =>
  record({
    id: THREAD,
    type: 'thread',
    data: { clientId: CLIENT, unreadForMe: 2, waiting: 'us', entityIds: [] },
    status: { key: 'open', label: 'Open', tone: 'info' },
  });

const lists = () =>
  screen(['new', 'assigned-to-me', 'snoozed'].map((key) => ({ key, count: 0, items: [] })));

const api = (over: Partial<FirmApi> = {}) =>
  fakeApi({
    triage: vi.fn(() => Promise.resolve(lists())),
    get: vi.fn(() =>
      Promise.resolve(record({ type: 'client', data: { name: 'Sample Trade EOOD' } })),
    ),
    list: vi.fn(() => Promise.resolve({ items: [], nextCursor: null })),
    ...over,
  });

beforeEach(() => {
  layout.narrow = false;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('inbox address (model)', () => {
  it('builds the address from the thread and the client, and reads only UUIDs', () => {
    expect(inboxHref({})).toBe('/firm/inbox');
    expect(inboxHref({ client: CLIENT })).toBe(`/firm/inbox?client=${CLIENT}`);
    expect(inboxHref({ thread: THREAD, client: CLIENT })).toBe(
      `/firm/inbox?thread=${THREAD}&client=${CLIENT}`,
    );
    expect(idParam(CLIENT)).toBe(CLIENT);
    expect(idParam('x')).toBeUndefined();
    expect(idParam([CLIENT])).toBeUndefined();
    expect(idParam(undefined)).toBeUndefined();
  });
});

describe('inbox: the client filter (?client=)', () => {
  it('asks the BFF for that client and shows a chip with the name; removing it clears the parameter', async () => {
    bff({});
    const onFocus = vi.fn();
    const triage = vi.fn(() => Promise.resolve(lists()));
    renderInbox(<InboxScreen clientId={CLIENT} onFocus={onFocus} />, api({ triage }));
    await waitFor(() => {
      expect(triage).toHaveBeenCalledWith(CLIENT);
    });
    await waitFor(() => {
      expect(dom.getByTestId('inbox-client-filter').textContent).toContain('Sample Trade EOOD');
    });
    expect(dom.getByTestId('inbox-client-filter').getAttribute('aria-label')).toBe(
      label('firm.inbox.filter.remove', { name: 'Sample Trade EOOD' }),
    );
    fireEvent.click(dom.getByTestId('inbox-client-filter'));
    expect(onFocus).toHaveBeenCalledWith({ client: undefined, thread: undefined });
  });

  it('without a client there is no chip and the plain lists are read', async () => {
    bff({});
    const triage = vi.fn(() => Promise.resolve(lists()));
    renderInbox(<InboxScreen />, api({ triage }));
    await waitFor(() => dom.getByTestId('inbox-list-new'));
    expect(triage).toHaveBeenCalledWith(undefined);
    expect(dom.queryByTestId('inbox-client-filter')).toBeNull();
  });
});

describe('inbox: a thread opened by link (?thread=)', () => {
  it('wide: the list stays and the thread pane is beside it, read by id', async () => {
    const paths = bff({ [`/api/firm/v1/threads/${THREAD}`]: thread() });
    renderInbox(<InboxScreen threadId={THREAD} clientId={CLIENT} />, api());
    await waitFor(() => dom.getByTestId('inbox-thread-pane'));
    expect(dom.getByTestId('inbox-list-new')).toBeTruthy();
    expect(dom.getByTestId('inbox-thread-pane').getAttribute('aria-label')).toBe(
      label('firm.thread.title'),
    );
    await waitFor(() => dom.getByTestId('thread-waiting'));
    expect(paths).toContain(`GET /api/firm/v1/threads/${THREAD}`);
    expect(dom.queryByTestId('inbox-thread-unavailable')).toBeNull();
  });

  it('phone: the thread shows instead of the list, and closing it asks for the thread to go', async () => {
    layout.narrow = true;
    bff({ [`/api/firm/v1/threads/${THREAD}`]: thread() });
    const onFocus = vi.fn();
    renderInbox(<InboxScreen threadId={THREAD} clientId={CLIENT} onFocus={onFocus} />, api());
    await waitFor(() => dom.getByTestId('inbox-thread-pane'));
    expect(dom.queryByTestId('inbox-list-new')).toBeNull();
    fireEvent.click(dom.getByTestId('inbox-thread-close'));
    expect(onFocus).toHaveBeenCalledWith({ client: CLIENT, thread: undefined });
  });

  it('a thread that does not resolve gives a short notice and the inbox as usual', async () => {
    bff({});
    renderInbox(<InboxScreen threadId={THREAD} />, api());
    await waitFor(() => dom.getByTestId('inbox-thread-unavailable'));
    expect(dom.getByTestId('inbox-thread-unavailable').textContent).toBe(
      label('firm.inbox.thread.unavailable'),
    );
    expect(dom.getByTestId('inbox-list-new')).toBeTruthy();
    expect(dom.queryByTestId('inbox-thread-pane')).toBeNull();
  });

  it('has the notice and the chip text in English too', () => {
    expect(copy('en', 'firm.inbox.thread.unavailable')).toBe('This conversation is not available.');
    expect(copy('en', 'firm.inbox.filter.client', { name: 'A' })).toBe('Client: A');
  });
});
