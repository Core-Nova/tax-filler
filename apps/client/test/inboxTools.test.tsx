// @vitest-environment jsdom
import type { FirmComment, FirmScreen, RecordAction } from '@taxfiller/api-types';
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InboxScreen } from '../src/features/firm/components/InboxScreen';
import { SettingsTabScreen } from '../src/features/firm/components/SettingsTabs';
import { InboxToolsSection } from '../src/features/firm/components/InboxToolsSection';
import {
  clockOf,
  fillCanned,
  itemRef,
  snoozeDay,
  snoozeFromDate,
  sofiaMorning,
} from '../src/features/firm/model/inbox';
import { commandBody, quickActions, triageLists } from '../src/features/firm/model/triage';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { MEMBER, fakeApi, me, record, screen } from './firmFixtures';

// Only the date is fixed, so a test gives the same result at any hour; timers stay real.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const THREAD = '00000000-0000-4000-8000-0000000000d1';
const COLLEAGUE = '00000000-0000-4000-8000-0000000000a2';
const SNIPPET = '00000000-0000-4000-8000-0000000000e1';

/** Like `renderFirm`, but keeps the `fetch` the test stubbed (the settings and the canned replies come over it). */
function renderFirm(ui: React.ReactElement, api: FirmApi, member = me()) {
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={member} api={api}>
        {ui}
      </FirmProvider>
    </PlatformProvider>,
  );
}

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);

interface Call {
  method: string;
  path: string;
  body: unknown;
}

/** The BFF as fetch sees it: answers by `METHOD path`, records every call; an unknown path is 404 (tools off). */
function bff(answers: Record<string, unknown>) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push({
      method,
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const answer = answers[`${method} ${path}`];
    if (answer === undefined) return new Response('{"code":"not_found"}', { status: 404 });
    return new Response(JSON.stringify(answer), { status: method === 'POST' ? 201 : 200 });
  });
  return calls;
}

const command = (key: string, input?: string[]): RecordAction =>
  ({ key, kind: 'command', ...(input ? { input } : {}) }) as RecordAction;

const waitingItem = () =>
  record({
    id: 'mail-9',
    version: 7,
    type: 'triage_item',
    data: {
      subject: 'Question about VAT',
      fromAddress: 'anna@example.test',
      threadId: THREAD,
      clientId: CLIENT,
      firstReplyDueAt: '2026-12-10T08:00:00Z',
      overdue: true,
    },
    status: { key: 'new', label: 'New', tone: 'warning' },
    actions: [
      command('assign', ['assigneeId']),
      command('wait'),
      command('snooze', ['until']),
      command('done', ['resolution']),
    ],
  });

beforeEach(() => vi.useRealTimers());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('inbox tools: model', () => {
  it('snoozes to 08:00 in Sofia whatever the season', () => {
    expect(sofiaMorning('2026-12-15')).toBe('2026-12-15T06:00:00.000Z');
    expect(sofiaMorning('2027-07-15')).toBe('2027-07-15T05:00:00.000Z');
  });

  it('the presets are tomorrow, three days on and the next Monday; a typed date must be in the future', () => {
    const wed = new Date('2026-12-16T10:00:00Z');
    expect(snoozeDay('tomorrow', wed)).toBe('2026-12-17');
    expect(snoozeDay('three-days', wed)).toBe('2026-12-19');
    expect(snoozeDay('monday', wed)).toBe('2026-12-21');
    expect(snoozeFromDate('2026-12-20', wed)).toBe('2026-12-20T06:00:00.000Z');
    expect(snoozeFromDate('2026-12-16', wed)).toBeNull();
    expect(snoozeFromDate('next week', wed)).toBeNull();
  });

  it('fills the client name into a canned reply on this side only, and leaves other placeholders', () => {
    expect(fillCanned('Hello {{client}}, {{date}}', 'Sample Ltd')).toBe(
      'Hello Sample Ltd, {{date}}',
    );
    expect(fillCanned('Hello {client.name}', 'Sample Ltd')).toBe('Hello Sample Ltd');
    expect(fillCanned('Hello {{client}}', undefined)).toBe('Hello {{client}}');
  });

  it('reads the first-reply clock and the note reference of an item', () => {
    expect(clockOf(waitingItem())).toEqual({
      due: '2026-12-10T08:00:00Z',
      overdue: true,
      replied: false,
    });
    expect(itemRef('x1')).toBe('conversation:triage-item:x1');
  });

  it("offers the service's commands as quick actions, with wait only when the service offers it", () => {
    const keys = quickActions(waitingItem()).map((a) => a.key);
    expect(keys).toEqual(['assign', 'wait', 'snooze', 'done']);
    const request = commandBody(command('done', ['resolution']), {
      memberId: MEMBER,
      now: new Date(),
    });
    expect(request).toEqual({ resolution: 'archived' });
  });

  it('shows the waiting and overdue lists only with the tools', () => {
    const sections: FirmScreen['sections'] = [
      'new',
      'assigned-to-me',
      'snoozed',
      'waiting',
      'overdue',
    ].map((key) => ({ key, count: key === 'overdue' ? 2 : 0, items: [] }));
    const s = screen(sections);
    expect(triageLists(s).map((l) => l.list)).toEqual(['new', 'assigned-to-me', 'snoozed']);
    const withTools = triageLists(s, true);
    expect(withTools.map((l) => l.list)).toEqual([
      'new',
      'assigned-to-me',
      'snoozed',
      'waiting',
      'overdue',
    ]);
    expect(withTools[4]?.count).toBe(2);
  });
});

const inboxLists = () =>
  screen(
    ['new', 'assigned-to-me', 'snoozed', 'waiting', 'overdue'].map((key) => ({
      key,
      count: key === 'new' ? 1 : 0,
      items: key === 'new' ? [waitingItem()] : [],
    })),
  );

describe('inbox tools: the inbox screen', () => {
  it('with the tools on: more lists, an overdue mark and the wait button', async () => {
    bff({ 'GET /api/firm/v1/inbox/settings': { firstReplyHours: 4 } });
    const triageCommand = ok(waitingItem());
    renderFirm(
      <InboxScreen />,
      fakeApi({ triage: ok(inboxLists()), triageCommand }),
      me({ permissions: ['firm.read', 'firm.manage'] }),
    );
    await waitFor(() => dom.getByTestId('inbox-list-overdue'));
    expect(dom.getByTestId('inbox-list-waiting')).toBeTruthy();
    // the first-reply time lives in the firm settings now, not above the list (MB16)
    expect(dom.queryByTestId('first-reply-setting')).toBeNull();
    expect(dom.getByTestId('overdue-mail-9')).toBeTruthy();
    click('wait-mail-9');
    await waitFor(() => expect(triageCommand).toHaveBeenCalledTimes(1));
    expect(triageCommand).toHaveBeenCalledWith('mail-9', 7, 'wait', {});
  });

  it('the first-reply time is on the settings tab for inboxes and shows the current hours', async () => {
    bff({ 'GET /api/firm/v1/inbox/settings': { firstReplyHours: 4 } });
    renderFirm(
      <SettingsTabScreen tab="inboxes" />,
      fakeApi({}),
      me({ permissions: ['firm.read', 'firm.manage'] }),
    );
    await waitFor(() => dom.getByTestId('first-reply-setting'));
    expect(dom.getByTestId('first-reply-setting').textContent).toContain('4');
  });

  it('a manager sets and clears the first-reply time', async () => {
    const calls = bff({
      'GET /api/firm/v1/inbox/settings': { firstReplyHours: null },
      'PUT /api/firm/v1/inbox/settings': { firstReplyHours: 6 },
    });
    renderFirm(
      <SettingsTabScreen tab="inboxes" />,
      fakeApi({}),
      me({ permissions: ['firm.read', 'firm.manage'] }),
    );
    await waitFor(() => dom.getByTestId('sla-hours'));
    expect(dom.getByTestId('sla-save').hasAttribute('disabled')).toBe(true);
    type('sla-hours', '6');
    await waitFor(() => expect(dom.getByTestId('sla-save').hasAttribute('disabled')).toBe(false));
    click('sla-save');
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ firstReplyHours: 6 });
  });

  it('with the tools off (404): the three lists as before and no setting', async () => {
    bff({});
    renderFirm(<InboxScreen />, fakeApi({ triage: ok(inboxLists()) }));
    await waitFor(() => dom.getByTestId('inbox-list-new'));
    expect(dom.queryByTestId('inbox-list-overdue')).toBeNull();
    expect(dom.queryByTestId('first-reply-setting')).toBeNull();
  });

  it('with the tools off the settings tab has no first-reply card', async () => {
    const calls = bff({});
    renderFirm(
      <SettingsTabScreen tab="inboxes" />,
      fakeApi({}),
      me({ permissions: ['firm.read', 'firm.manage'] }),
    );
    await waitFor(() => {
      expect(calls.some((c) => c.path.endsWith('/inbox/settings'))).toBe(true);
    });
    expect(dom.queryByTestId('settings-first-reply')).toBeNull();
  });
});

const note = (body: string): FirmComment =>
  ({
    id: 'c1',
    record: itemRef('mail-9'),
    body,
    authorId: MEMBER,
    createdAt: '2026-12-10T09:00:00Z',
    mentions: [],
  }) as FirmComment;

const members = {
  items: [
    record({ id: MEMBER, data: { name: 'Sample Member', status: 'active' } }),
    record({ id: COLLEAGUE, data: { name: 'Sample Colleague', status: 'active' } }),
  ],
  nextCursor: null,
};
const clients = {
  items: [record({ id: CLIENT, data: { name: 'Sample Ltd' } })],
  nextCursor: null,
};

const itemApi = (over = {}) =>
  fakeApi({
    list: vi.fn(async (type: string) => (type === 'members' ? members : clients)) as never,
    comments: ok({ items: [note('Ask about the second invoice')], nextCursor: null }),
    addComment: ok(note('x')),
    triageCommand: ok(waitingItem()),
    ...over,
  });

const answers = {
  'GET /api/firm/v1/inbox/settings': { firstReplyHours: 4 },
  'GET /api/firm/v1/templates?kind=snippet&status=live&sort=name&limit=100': {
    items: [
      record({
        id: SNIPPET,
        data: { name: 'Receipt', body: 'Dear {{client}}, we have your documents.' },
      }),
    ],
  },
};

describe('inbox tools: one item', () => {
  it("marks the notes internal, writes them to the item's own comment thread and shows the overdue clock", async () => {
    bff(answers);
    const fake = itemApi();
    renderFirm(<InboxToolsSection item={waitingItem()} onReload={vi.fn()} />, fake);
    await waitFor(() => dom.getByTestId('internal-notes-banner'));
    expect(dom.getByTestId('internal-notes-banner').textContent).toContain(
      'клиентът никога не вижда',
    );
    await waitFor(() => dom.getByText('Ask about the second invoice'));
    expect(fake.comments).toHaveBeenCalledWith(itemRef('mail-9'));
    type('comment-input', 'Call the client first');
    click('comment-send');
    await waitFor(() => expect(fake.addComment).toHaveBeenCalledTimes(1));
    expect((fake.addComment as ReturnType<typeof vi.fn>).mock.calls[0]?.slice(0, 2)).toEqual([
      itemRef('mail-9'),
      'Call the client first',
    ]);
    await waitFor(() => dom.getByTestId('inbox-clock'));
    expect(dom.getByTestId('inbox-clock').textContent).toContain('просрочен');
  });
});

describe('inbox tools: one item, its commands and reply', () => {
  it('assigns to a colleague, waits on the client and snoozes to 08:00 Sofia, each with the version read', async () => {
    bff(answers);
    const fake = itemApi();
    renderFirm(<InboxToolsSection item={waitingItem()} onReload={vi.fn()} />, fake);
    await waitFor(() => dom.getByTestId(`assign-to-${COLLEAGUE}`));
    click(`assign-to-${COLLEAGUE}`);
    await waitFor(() => expect(fake.triageCommand).toHaveBeenCalledTimes(1));
    expect(fake.triageCommand).toHaveBeenLastCalledWith('mail-9', 7, 'assign', {
      assigneeId: COLLEAGUE,
    });
    await waitFor(() => expect(dom.getByTestId('item-wait').hasAttribute('disabled')).toBe(false));
    click('item-wait');
    await waitFor(() => expect(fake.triageCommand).toHaveBeenCalledTimes(2));
    expect(fake.triageCommand).toHaveBeenLastCalledWith('mail-9', 7, 'wait', {});
    await waitFor(() =>
      expect(dom.getByTestId('snooze-tomorrow').hasAttribute('disabled')).toBe(false),
    );
    click('snooze-tomorrow');
    await waitFor(() => expect(fake.triageCommand).toHaveBeenCalledTimes(3));
    const until = (fake.triageCommand as ReturnType<typeof vi.fn>).mock.calls[2]?.[3] as {
      until: string;
    };
    expect(until.until).toMatch(/T0[56]:00:00\.000Z$/);
    expect(new Date(until.until).getTime()).toBeGreaterThan(Date.now());
  });

  it('a date that is not in the future is refused before any call', async () => {
    bff(answers);
    const fake = itemApi();
    renderFirm(<InboxToolsSection item={waitingItem()} onReload={vi.fn()} />, fake);
    await waitFor(() => dom.getByTestId('snooze-date'));
    type('snooze-date', '2020-01-01');
    click('snooze-custom');
    await waitFor(() => dom.getByTestId('field-error'));
    expect(fake.triageCommand).not.toHaveBeenCalled();
  });

  it('a canned reply is filled with the client name here, then sent to the thread the client sees', async () => {
    const calls = bff({
      ...answers,
      'POST /api/firm/v1/messages': { id: 'm1' },
    });
    renderFirm(<InboxToolsSection item={waitingItem()} onReload={vi.fn()} />, itemApi());
    await waitFor(() => dom.getByTestId(`canned-${SNIPPET}`));
    await waitFor(() =>
      expect(calls.some((c) => c.path.startsWith('/api/firm/v1/templates'))).toBe(true),
    );
    await waitFor(() => dom.getByText('Receipt'));
    await waitFor(() => expect(dom.getByTestId(`canned-${SNIPPET}`)).toBeTruthy());
    click(`canned-${SNIPPET}`);
    await waitFor(() =>
      expect((dom.getByTestId('reply-input') as HTMLTextAreaElement).value).toBe(
        'Dear Sample Ltd, we have your documents.',
      ),
    );
    click('reply-send');
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      threadId: THREAD,
      body: 'Dear Sample Ltd, we have your documents.',
    });
    expect(JSON.stringify(calls.filter((c) => c.path.includes('comments')))).not.toContain('Dear');
  });

  it('an assignment the service refuses is said, and a mail not filed to a client takes no reply', async () => {
    bff(answers);
    const refused = vi
      .fn()
      .mockRejectedValue(
        new (await import('../src/api/client')).ApiError(400, 'validation_failed', undefined, [
          { field: 'input.assigneeId', code: 'not_a_member' },
        ]),
      );
    const unfiled = record({ ...waitingItem(), data: { subject: 'Hi', threadId: THREAD } });
    renderFirm(
      <InboxToolsSection item={unfiled} onReload={vi.fn()} />,
      itemApi({ triageCommand: refused }),
    );
    await waitFor(() => dom.getByTestId('reply-needs-client'));
    click(`assign-to-${COLLEAGUE}`);
    await waitFor(() => dom.getByTestId('inbox-tools-notice'));
    expect(dom.getByTestId('inbox-tools-notice').textContent).toContain('действащ член');
  });

  it('with the tools off only the internal notes show', async () => {
    bff({});
    renderFirm(<InboxToolsSection item={waitingItem()} onReload={vi.fn()} />, itemApi());
    await waitFor(() => dom.getByTestId('internal-notes'));
    expect(dom.queryByTestId('inbox-item-tools')).toBeNull();
    expect(dom.queryByTestId('reply-composer')).toBeNull();
  });
});
