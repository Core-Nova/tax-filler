// @vitest-environment jsdom
import type { FirmComment, RecordAction } from '@taxfiller/api-types';
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { CalendarScreen } from '../src/features/firm/components/CalendarScreen';
import { InboxScreen } from '../src/features/firm/components/InboxScreen';
import { RecordScreen } from '../src/features/firm/components/RecordScreen';
import { TodayScreen } from '../src/features/firm/components/TodayScreen';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import {
  type CalendarItem,
  type CalendarMeeting,
  CALENDAR_LAYERS,
} from '../src/features/firm/model/calendar';
import { webAddress } from '../src/features/firm/model/webLink';
import { PlatformProvider } from '../src/platform';
import { type FakePlatform, createFakePlatform } from '../src/platform/testing';
import FirmDocuments from '../src/app/firm/documents';
import FirmPipelines from '../src/app/firm/pipelines';
import FirmRegisters from '../src/app/firm/registers';
import FirmReports from '../src/app/firm/reports';
import { renderDom } from './dom';
import { MEMBER, fakeApi, me, record, screen } from './firmFixtures';

/**
 * AF29: the firm area on a phone (375 px wide, ADR 0001). The five flows an accountant does away from the desk, and the
 * "open on a computer" note that stands in for boards, bulk document views and heavy tables.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}),
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const PHONE = 375;
const DESKTOP = 1280;

function setWidth(width: number) {
  // react-native-web reads the width of the document element (jsdom has none: 0, which every other test lives with)
  Object.defineProperty(document.documentElement, 'clientWidth', {
    value: width,
    configurable: true,
  });
  window.dispatchEvent(new Event('resize'));
}

/** Changes the width in the middle of a test and gives the window-size listeners time to run. */
async function resizeTo(width: number) {
  setWidth(width);
  // test-quality: allow-sleep window-size listeners run on a browser timer and give no event to wait for
  await new Promise((resolve) => setTimeout(resolve, 50));
}

beforeEach(() => {
  setWidth(PHONE);
  router.push.mockReset();
  router.back.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setWidth(0);
});

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);
const empty = { items: [], nextCursor: null };

const THREAD = '00000000-0000-4000-8000-0000000000d1';
const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const COLLEAGUE = '00000000-0000-4000-8000-0000000000a2';
const MEETING = '00000000-0000-4000-8000-0000000000c9';

/** Every button has a name a screen reader can say, and nothing is given a fixed width wider than the phone. */
function expectPhoneSafe() {
  for (const button of dom.queryAllByRole('button')) {
    const name = button.getAttribute('aria-label') ?? button.textContent ?? '';
    expect(name.trim(), button.outerHTML.slice(0, 120)).not.toBe('');
  }
  for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('[style]'))) {
    for (const prop of ['width', 'minWidth'] as const) {
      const px = Number.parseFloat(el.style[prop]);
      if (el.style[prop].endsWith('px'))
        expect(px, `${prop} of ${el.outerHTML.slice(0, 80)}`).toBeLessThanOrEqual(PHONE);
    }
  }
}

function renderPhone(
  ui: React.ReactElement,
  api: FirmApi,
  platform: FakePlatform = createFakePlatform(),
) {
  return renderDom(
    <PlatformProvider adapters={platform}>
      <FirmProvider me={me()} api={api}>
        {ui}
      </FirmProvider>
    </PlatformProvider>,
  );
}

interface Call {
  method: string;
  path: string;
  body: unknown;
}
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
const move = (key: string, to: string, input?: string[]): RecordAction =>
  ({ key, kind: 'transition', to, ...(input ? { input } : {}) }) as RecordAction;

const mail = () =>
  record({
    id: 'mail-9',
    version: 7,
    type: 'triage_item',
    data: {
      subject: 'Question about VAT',
      fromAddress: 'anna@example.test',
      threadId: THREAD,
      clientId: CLIENT,
    },
    status: { key: 'new', label: 'New', tone: 'warning' },
    actions: [
      command('assign', ['assigneeId']),
      command('wait'),
      command('snooze', ['until']),
      command('done', ['resolution']),
    ],
  });

const members = {
  items: [
    record({ id: MEMBER, data: { name: 'Sample Member', status: 'active' } }),
    record({ id: COLLEAGUE, data: { name: 'Sample Colleague', status: 'active' } }),
  ],
  nextCursor: null,
};
const clients = { items: [record({ id: CLIENT, data: { name: 'Sample Ltd' } })], nextCursor: null };
const listOf = (type: string) =>
  type === 'members' ? members : type === 'clients' ? clients : empty;
const INBOX_ANSWERS = {
  'GET /api/firm/v1/inbox/settings': { firstReplyHours: 4 },
  'GET /api/firm/v1/templates?kind=snippet&status=live&sort=name&limit=100': { items: [] },
};

const inboxLists = () =>
  screen(
    ['new', 'assigned-to-me', 'snoozed', 'waiting', 'overdue'].map((key) => ({
      key,
      count: key === 'new' ? 1 : 0,
      items: key === 'new' ? [mail()] : [],
    })),
  );

const itemApi = (over: Partial<FirmApi> = {}) =>
  fakeApi({
    get: ok(mail()),
    history: ok(empty),
    list: vi.fn(async (type: string) => listOf(type)) as never,
    comments: ok(empty),
    addComment: ok({ id: 'c1' } as FirmComment),
    triageCommand: ok(mail()),
    ...over,
  });

describe('phone: Today', () => {
  it('shows my work, my time and my jobs in one column, and a job opens its page', async () => {
    const api = fakeApi({
      today: ok(
        screen([
          {
            key: 'my-work',
            count: 3,
            items: [
              { key: 'due-today', count: 2 },
              { key: 'overdue', count: 1 },
            ],
          },
          { key: 'my-time', items: [{ hours: '10.00', targetHours: '40.00', submitted: true }] },
          {
            key: 'my-jobs',
            count: 1,
            items: [record({ id: 'job-1', data: { title: 'VAT return' } })],
          },
        ]),
      ),
    });
    renderPhone(<TodayScreen />, api);
    await waitFor(() => expect(dom.getByTestId('count-my-work-due-today').textContent).toBe('2'));
    expect(dom.getByTestId('today-time').textContent).toContain('10.00');
    expectPhoneSafe();
    fireEvent.click(dom.getByTestId('row-job-1'));
    expect(router.push).toHaveBeenCalledWith('/firm/record/jobs/job-1');
  });
});

describe('phone: Inbox', () => {
  it('switches lists, acts on a mail from its card and opens its page', async () => {
    bff(INBOX_ANSWERS);
    const triageCommand = ok(mail());
    renderPhone(<InboxScreen />, fakeApi({ triage: ok(inboxLists()), triageCommand }));
    await waitFor(() => dom.getByTestId('inbox-list-waiting'));
    expectPhoneSafe();
    click('wait-mail-9');
    await waitFor(() => expect(triageCommand).toHaveBeenCalledWith('mail-9', 7, 'wait', {}));
    click('row-mail-9');
    expect(router.push).toHaveBeenCalled();
    expect(String(router.push.mock.calls[0]?.[0])).toContain('mail-9');
  });

  it('on the item page: assign to me, wait and snooze to tomorrow', async () => {
    bff(INBOX_ANSWERS);
    const triageCommand = ok(mail());
    renderPhone(<RecordScreen type="triage-items" id="mail-9" />, itemApi({ triageCommand }));
    await waitFor(() => dom.getByTestId(`assign-to-${MEMBER}`));
    expectPhoneSafe();
    click(`assign-to-${MEMBER}`);
    await waitFor(() =>
      expect(triageCommand).toHaveBeenCalledWith('mail-9', 7, 'assign', { assigneeId: MEMBER }),
    );
    await waitFor(() => expect(dom.getByTestId('item-wait').hasAttribute('disabled')).toBe(false));
    click('item-wait');
    await waitFor(() => expect(triageCommand).toHaveBeenCalledWith('mail-9', 7, 'wait', {}));
    await waitFor(() =>
      expect(dom.getByTestId('snooze-tomorrow').hasAttribute('disabled')).toBe(false),
    );
    click('snooze-tomorrow');
    await waitFor(() => expect(triageCommand).toHaveBeenCalledTimes(3));
    expect(triageCommand.mock.calls[2]?.[2]).toBe('snooze');
  });
});

describe('phone: chat in a client conversation', () => {
  it('writes a reply to the client thread from the item page, visible apart from the internal notes', async () => {
    const calls = bff({ ...INBOX_ANSWERS, 'POST /api/firm/v1/messages': { id: 'm1' } });
    renderPhone(<RecordScreen type="triage-items" id="mail-9" />, itemApi());
    await waitFor(() => dom.getByTestId('reply-composer'));
    expect(dom.getByTestId('internal-notes-banner')).toBeTruthy();
    expect(dom.getByTestId('reply-send').hasAttribute('disabled')).toBe(true);
    type('reply-input', 'We have your documents.');
    click('reply-send');
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      threadId: THREAD,
      body: 'We have your documents.',
    });
    await waitFor(() =>
      expect((dom.getByTestId('reply-input') as HTMLTextAreaElement).value).toBe(''),
    );
    expectPhoneSafe();
  });
});

const NOW = () => new Date('2026-12-09T10:00:00Z');
const items: CalendarItem[] = [
  {
    layer: 'meetings',
    id: MEETING,
    date: '2026-12-09',
    start: '2026-12-09T08:00:00Z',
    end: '2026-12-09T09:00:00Z',
    timeZone: 'Europe/Sofia',
    title: 'Sample planning',
    status: 'scheduled',
    organiserId: COLLEAGUE,
    response: 'needs_action',
    hasVideo: false,
  },
  { layer: 'deadlines', id: 'd1', date: '2026-12-10', title: 'Sample return', status: 'upcoming' },
];
const calendarView = () => ({
  scope: 'firm' as const,
  from: '2026-12-07',
  to: '2026-12-13',
  layers: [...CALENDAR_LAYERS],
  items,
});
const meeting = (over: Partial<CalendarMeeting> = {}): CalendarMeeting => ({
  id: MEETING,
  organiserId: COLLEAGUE,
  title: 'Sample planning',
  start: '2026-12-09T08:00:00Z',
  end: '2026-12-09T09:00:00Z',
  timeZone: 'Europe/Sofia',
  reminders: [15],
  status: 'scheduled',
  sequence: 0,
  version: 1,
  attendees: [{ accountId: MEMBER, kind: 'member', response: 'needs_action' }],
  myResponse: 'needs_action',
  ...over,
});

describe('phone: calendar', () => {
  it('starts as an agenda, opens a meeting on its own, and an answer is sent', async () => {
    const answerMeeting = ok(meeting({ myResponse: 'accepted' }));
    renderPhone(
      <CalendarScreen now={NOW} />,
      fakeApi({
        calendar: ok(calendarView()),
        calendarMeeting: ok(meeting()),
        answerMeeting,
      }),
    );
    await waitFor(() => dom.getByTestId('cal-agenda'));
    expect(dom.queryByTestId('cal-week')).toBeNull();
    expectPhoneSafe();
    click(`cal-item-${MEETING}`);
    await waitFor(() => dom.getByTestId('meeting-detail'));
    // the open meeting takes the screen: the list is out of the way
    expect(dom.queryByTestId('cal-agenda')).toBeNull();
    click('meeting-answer-accepted');
    await waitFor(() => expect(answerMeeting).toHaveBeenCalledWith(MEETING, 'accepted'));
    await waitFor(() => dom.getByTestId('cal-agenda'));
  });

  it('keeps the week of seven days as the start on a desktop, and the week view one tap away on a phone', async () => {
    await resizeTo(DESKTOP);
    renderPhone(<CalendarScreen now={NOW} />, fakeApi({ calendar: ok(calendarView()) }));
    await waitFor(() => dom.getByTestId('cal-week'));
    cleanup();
    await resizeTo(PHONE);
    renderPhone(<CalendarScreen now={NOW} />, fakeApi({ calendar: ok(calendarView()) }));
    await waitFor(() => dom.getByTestId('cal-agenda'));
    click('cal-mode-week');
    expect(dom.getByTestId('cal-week')).toBeTruthy();
  });
});

const job = (actions: RecordAction[]) =>
  record({
    id: 'j1',
    version: 7,
    status: { key: 'review', label: 'In review', tone: 'info' },
    data: { title: 'VAT return' },
    actions,
  });
const checklist = { jobId: 'j1', items: [], version: 1 };

const reviewApi = (over: Partial<FirmApi> = {}) =>
  fakeApi({
    get: ok(job([move('approve', 'ready_to_file'), move('request-approval', 'client_approval')])),
    history: ok(empty),
    checklist: ok(checklist),
    comments: ok(empty),
    list: vi.fn(async (type: string) => listOf(type)) as never,
    ...over,
  });

describe('phone: approvals and review', () => {
  it('approves a job and asks the client to approve, each with one tap', async () => {
    bff({});
    const transition = ok(job([]));
    renderPhone(<RecordScreen type="jobs" id="j1" />, reviewApi({ transition }));
    await waitFor(() => dom.getByTestId('move-approve'));
    expectPhoneSafe();
    click('move-approve');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('jobs', 'j1', 7, { to: 'ready_to_file' }),
    );
    await waitFor(() =>
      expect(dom.getByTestId('move-request-approval').hasAttribute('disabled')).toBe(false),
    );
    click('move-request-approval');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('jobs', 'j1', 7, { to: 'client_approval' }),
    );
  });
});

describe('phone: screens that stay on the web (ADR 0001)', () => {
  const routes = [
    ['pipelines', FirmPipelines],
    ['documents', FirmDocuments],
    ['reports', FirmReports],
    ['registers', FirmRegisters],
  ] as const;

  it.each(routes)(
    '%s shows the "open on a computer" note and a way to send the link',
    async (name, Route) => {
      const platform = createFakePlatform();
      renderPhone(<Route />, fakeApi(), platform);
      expect(dom.getByTestId('web-only-note').textContent).toContain('компютър');
      expect(dom.getByTestId('web-only-url').textContent).toContain(`/firm/${name}`);
      expect(dom.getByTestId('firm-title')).toBeTruthy();
      expectPhoneSafe();
      click('web-only-share');
      await waitFor(() => expect(platform.shared).toHaveLength(1));
      expect(platform.shared[0]?.url).toBe(webAddress(`/firm/${name}`));
      click('web-only-back');
      expect(router.back).toHaveBeenCalled();
    },
  );

  it('shows the board itself on a desktop', async () => {
    await resizeTo(DESKTOP);
    renderPhone(
      <FirmPipelines />,
      fakeApi({ list: vi.fn(async () => empty) as never, planner: ok(screen([])) }),
    );
    await waitFor(() => expect(dom.queryByTestId('web-only-note')).toBeNull());
  });

  it('builds the address from the origin and the path only', () => {
    expect(webAddress('/firm/pipelines', 'https://app.example.test/')).toBe(
      'https://app.example.test/firm/pipelines',
    );
    expect(webAddress('firm/reports', 'https://app.example.test')).toBe(
      'https://app.example.test/firm/reports',
    );
  });
});
