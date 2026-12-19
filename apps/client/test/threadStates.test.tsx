// @vitest-environment jsdom
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InboxToolsSection } from '../src/features/firm/components/InboxToolsSection';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import {
  attachmentsOf,
  sizeLabel,
  threadStatesOf,
  toggled,
} from '../src/features/firm/model/threadStates';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { fakeApi, me, record } from './firmFixtures';

const push = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const THREAD = '00000000-0000-4000-8000-0000000000d1';
const ENTITY_A = '00000000-0000-4000-8000-0000000000e1';
const ENTITY_B = '00000000-0000-4000-8000-0000000000e2';
const DOC = '00000000-0000-4000-8000-0000000000f1';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  push.mockClear();
});

const item = () =>
  record({
    id: 'mail-9',
    version: 7,
    type: 'triage_item',
    data: { subject: 'Question about VAT', threadId: THREAD, clientId: CLIENT },
    status: { key: 'new', label: 'New', tone: 'warning' },
    actions: [],
  });

const thread = (data: Record<string, unknown>) =>
  record({ id: THREAD, version: 3, type: 'thread', data });

/** The BFF as fetch sees it: answers by `METHOD path` (404 when unknown, as with the flag off) and records the calls. */
function bff(answers: Record<string, unknown>) {
  const calls: { method: string; path: string }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push({ method, path });
    const answer = answers[`${method} ${path}`];
    if (answer === undefined) return new Response('{"code":"not_found"}', { status: 404 });
    return new Response(JSON.stringify(answer), { status: 200 });
  });
  return calls;
}

const api = (over: Partial<FirmApi> = {}) =>
  fakeApi({
    list: vi.fn(async () => ({
      items: [
        record({ id: ENTITY_A, data: { name: 'Sample Ltd' } }),
        record({ id: ENTITY_B, data: { name: 'Sample Sole Trader' } }),
      ],
      nextCursor: null,
    })) as never,
    comments: vi.fn(async () => ({ items: [], nextCursor: null })) as never,
    edit: vi.fn(async () => thread({})) as never,
    ...over,
  });

function show(fake: FirmApi) {
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={me()} api={fake}>
        <InboxToolsSection item={item()} onReload={vi.fn()} />
      </FirmProvider>
    </PlatformProvider>,
  );
}

const THREAD_PATH = `GET /api/firm/v1/threads/${THREAD}`;
const MESSAGES_PATH = `GET /api/firm/v1/messages?thread=${THREAD}&limit=100`;

describe('thread states: model', () => {
  it('reads the states only when the service sends them', () => {
    expect(threadStatesOf(thread({ entityIds: [] }))).toBeNull();
    expect(
      threadStatesOf(
        thread({ waiting: 'us', overdue: true, unreadForMe: 2, entityIds: [ENTITY_A] }),
      ),
    ).toMatchObject({ waiting: 'us', overdue: true, unreadForMe: 2, entityIds: [ENTITY_A] });
  });

  it('lists attachments with and without a filed document and toggles tags', () => {
    const messages = [
      record({
        data: {
          attachments: [
            { documentId: DOC, mimeType: 'application/pdf', sizeBytes: 2048 },
            { mimeType: 'image/png', sizeBytes: 12, status: 'not_filed' },
          ],
        },
      }),
    ];
    expect(attachmentsOf(messages).map((a) => a.documentId)).toEqual([DOC, null]);
    expect(sizeLabel(2048)).toBe('2 KB');
    expect(toggled([ENTITY_A], ENTITY_B)).toEqual([ENTITY_A, ENTITY_B]);
    expect(toggled([ENTITY_A], ENTITY_A)).toEqual([]);
  });
});

describe('thread states: the inbox item page', () => {
  it('shows nothing while the firm has the flag off', async () => {
    bff({});
    show(api());
    await waitFor(() => dom.getByTestId('inbox-tools'));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 50));
    expect(dom.queryByTestId('thread-waiting')).toBeNull();
  });

  it('shows who owes the answer with the overdue time, unread for me, marks it read, tags entities and links attachments', async () => {
    const calls = bff({
      [THREAD_PATH]: thread({
        waiting: 'us',
        replyDueAt: '2026-12-10T08:00:00Z',
        overdue: true,
        unreadForMe: 2,
        entityIds: [ENTITY_A],
        attachmentsPending: 1,
      }),
      [MESSAGES_PATH]: {
        items: [
          record({
            data: {
              attachments: [
                { documentId: DOC, mimeType: 'application/pdf', sizeBytes: 2048 },
                { mimeType: 'image/png', sizeBytes: 12 },
              ],
            },
          }),
        ],
      },
      [`POST /api/firm/v1/threads/${THREAD}/read`]: thread({ unreadForMe: 0 }),
    });
    const fake = api();
    show(fake);
    await waitFor(() => dom.getByTestId('thread-waiting'));
    expect(dom.getByTestId('thread-waiting').textContent).toContain('Чака отговор от нас');
    expect(dom.getByTestId('thread-waiting').textContent).toContain('Просрочен');
    expect(dom.getByTestId('thread-unread').textContent).toContain('2');
    expect(dom.getByTestId('thread-attachments-pending').textContent).toContain('1');
    fireEvent.click(dom.getByTestId('thread-mark-read'));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/read'))).toBe(true),
    );
    await waitFor(() => dom.getByTestId(`thread-entity-${ENTITY_B}`));
    fireEvent.click(dom.getByTestId(`thread-entity-${ENTITY_B}`));
    await waitFor(() => expect(fake.edit).toHaveBeenCalledTimes(1));
    expect(fake.edit).toHaveBeenCalledWith(
      'threads',
      THREAD,
      { entityIds: [ENTITY_A, ENTITY_B] },
      3,
    );
    await waitFor(() => dom.getByTestId(`thread-attachment-${DOC}`));
    fireEvent.click(dom.getByTestId(`thread-attachment-${DOC}`));
    expect(push).toHaveBeenCalledWith(`/firm/record/files/${DOC}`);
    expect(dom.getByTestId('thread-attachment-unfiled').textContent).toContain('PNG');
  });

  it('says the client owes the answer when the firm wrote last, and offers mark unread when all is read', async () => {
    bff({
      [THREAD_PATH]: thread({ waiting: 'client', unreadForMe: 0, entityIds: [] }),
      [MESSAGES_PATH]: { items: [] },
    });
    show(api());
    await waitFor(() => dom.getByTestId('thread-waiting'));
    expect(dom.getByTestId('thread-waiting').textContent).toContain('клиента');
    expect(dom.getByTestId('thread-mark-unread')).toBeTruthy();
  });
});
