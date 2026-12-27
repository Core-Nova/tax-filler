// @vitest-environment jsdom
import type { FirmScreen, FirmSearchResult, RecordAction } from '@taxfiller/api-types';
import { act, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { MoreScreen } from '../src/features/firm/components/MoreScreen';
import { PipelineScreen } from '../src/features/firm/components/PipelineScreen';
import { RecordScreen } from '../src/features/firm/components/RecordScreen';
import { ReportsScreen } from '../src/features/firm/components/ReportsScreen';
import { SearchHost } from '../src/features/firm/components/SearchHost';
import { SearchOverlay } from '../src/features/firm/components/SearchOverlay';
import { FirmLiveProvider, useLiveRefresh } from '../src/features/firm/hooks/FirmLive';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => {
  router.push.mockReset();
  router.back.mockReset();
  vi.useRealTimers();
});

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);
const empty = { items: [], nextCursor: null };
// test-quality: allow-sleep shared settle helper: the screen reads mocked requests with no event that marks the end, a short real wait lets them finish
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const move = (key: string, to: string, input?: string[]): RecordAction =>
  ({ key, kind: 'transition', to, ...(input ? { input } : {}) }) as RecordAction;

const jobOf = (id: string, status: string, service: string, actions: RecordAction[], version = 4) =>
  record({
    id,
    version,
    status: { key: status, label: status, tone: 'info' },
    data: { title: `Job ${id}`, serviceKey: service, due: '2026-12-31' },
    actions,
  });

const waiting = jobOf('ja', 'waiting', 'vat', [move('start', 'in_progress')]);
const inReview = jobOf('jb', 'review', 'payroll', [
  move('approve', 'ready_to_file'),
  move('file', 'filed', ['nraNumber', 'filedAt']),
]);
const filed = jobOf('jc', 'filed', 'vat', []);

const jobCalls = (api: FirmApi) =>
  vi.mocked(api.list).mock.calls.filter((call) => call[0] === 'jobs').length;

/** The lists the board reads: jobs (filtered like the server), the rules, members and clients. */
function boardApi(over: Partial<FirmApi> = {}): FirmApi {
  const list = vi.fn(async (kind: string, params?: { assignee?: string }) => {
    if (kind === 'jobs') {
      const items = [waiting, inReview, filed];
      return { items: params?.assignee ? items.slice(0, 1) : items, nextCursor: null };
    }
    if (kind === 'automations') {
      const data = {
        name: 'Remind on filing',
        trigger: { event: 'job.status_changed' },
        action: { command: 'notify.requested' },
      };
      const status = { key: 'on', label: 'On', tone: 'success' as const };
      return { items: [record({ id: 'rule1', data, status })], nextCursor: null };
    }
    return empty;
  });
  return fakeApi({ list: list as FirmApi['list'], ...over });
}

describe('Pipelines', () => {
  it('shows the jobs in their status columns and the automations read only', async () => {
    renderFirm(<PipelineScreen />, boardApi());
    await waitFor(() => dom.getByTestId('job-ja'));
    expect(dom.getByTestId('column-waiting').contains(dom.getByTestId('job-ja'))).toBe(true);
    expect(dom.getByTestId('column-review').contains(dom.getByTestId('job-jb'))).toBe(true);
    expect(dom.getByTestId('column-filed').contains(dom.getByTestId('job-jc'))).toBe(true);
    await waitFor(() => dom.getByTestId('rule-rule1'));
    expect(text('rule-rule1')).toContain('job.status_changed');
  });

  it('filters by service on the screen and by assignee on the server', async () => {
    const api = boardApi();
    renderFirm(<PipelineScreen />, api);
    await waitFor(() => dom.getByTestId('job-jb'));
    click('filter-service-vat');
    expect(dom.queryByTestId('job-jb')).toBeNull();
    expect(dom.getByTestId('job-ja')).toBeTruthy();
    click('filter-assignee-me');
    await waitFor(() => expect(dom.queryByTestId('job-jc')).toBeNull());
    expect(api.list).toHaveBeenCalledWith('jobs', expect.objectContaining({ assignee: 'me' }));
  });

  it('a "Move to" button is a transition with the version read, then the board is read again', async () => {
    const transition = ok(waiting);
    const api = boardApi({ transition });
    renderFirm(<PipelineScreen />, api);
    await waitFor(() => dom.getByTestId('move-ja-in_progress'));
    const before = jobCalls(api);
    click('move-ja-in_progress');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('jobs', 'ja', 4, { to: 'in_progress' }),
    );
    await waitFor(() => expect(jobCalls(api)).toBe(before + 1));
  });

  it('drops a dragged card on another column (web)', async () => {
    const transition = ok(waiting);
    renderFirm(<PipelineScreen />, boardApi({ transition }));
    // The card gets its drag listener in an effect after the board is read; it is draggable once that ran.
    await waitFor(() => expect(dom.getByTestId('job-ja').draggable).toBe(true));
    const data: Record<string, string> = {};
    const dataTransfer = {
      setData: (k: string, v: string) => (data[k] = v),
      getData: (k: string) => data[k] ?? '',
    };
    fireEvent.dragStart(dom.getByTestId('job-ja'), { dataTransfer });
    fireEvent.drop(dom.getByTestId('column-in_progress'), { dataTransfer });
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('jobs', 'ja', 4, { to: 'in_progress' }),
    );
  });

  it('a column the job has no move to says so and sends nothing', async () => {
    const transition = ok(waiting);
    renderFirm(<PipelineScreen />, boardApi({ transition }));
    await waitFor(() => dom.getByTestId('job-ja'));
    const dataTransfer = { setData: () => undefined, getData: () => 'ja' };
    fireEvent.drop(dom.getByTestId('column-invoiced'), { dataTransfer });
    await waitFor(() => dom.getByTestId('board-notice'));
    expect(text('board-notice')).toContain('не може да се премести');
    expect(transition).not.toHaveBeenCalled();
  });

  it('shows the reviewer guard (403 reviewer_must_differ) as its own message', async () => {
    const transition = vi.fn().mockRejectedValue(new ApiError(403, 'reviewer_must_differ'));
    renderFirm(<PipelineScreen />, boardApi({ transition }));
    await waitFor(() => dom.getByTestId('move-jb-ready_to_file'));
    click('move-jb-ready_to_file');
    await waitFor(() => dom.getByTestId('board-notice'));
    expect(text('board-notice')).toContain('Проверяващият не може да е същият');
  });

  it('a 409 record_changed offers a reload and reads the board again', async () => {
    const transition = vi.fn().mockRejectedValue(new ApiError(409, 'record_changed'));
    const api = boardApi({ transition });
    renderFirm(<PipelineScreen />, api);
    await waitFor(() => dom.getByTestId('move-ja-in_progress'));
    click('move-ja-in_progress');
    await waitFor(() => dom.getByTestId('board-reload'));
    await waitFor(() => expect(jobCalls(api)).toBe(2));
  });

  it('filing needs the NRA number: the board sends nothing and opens the job instead', async () => {
    const transition = ok(inReview);
    renderFirm(<PipelineScreen />, boardApi({ transition }));
    await waitFor(() => dom.getByTestId('move-jb-filed'));
    click('move-jb-filed');
    await waitFor(() => dom.getByTestId('board-needs-job'));
    expect(transition).not.toHaveBeenCalled();
    click('board-open-job');
    expect(router.push).toHaveBeenCalledWith('/firm/record/jobs/jb');
  });

  it('is reached from More for a member who may read jobs; reports need report.read', () => {
    renderFirm(<MoreScreen />, fakeApi());
    expect(dom.getByTestId('more-pipelines')).toBeTruthy();
    expect(dom.queryByTestId('more-reports')).toBeNull();
    click('more-pipelines');
    expect(router.push).toHaveBeenCalledWith('/firm/pipelines');
  });
});

const checklist = {
  jobId: 'j1',
  version: 2,
  items: [
    { text: 'Collect invoices', done: false },
    { text: 'Check VAT base', done: true },
  ],
};
const comment = {
  id: 'c1',
  record: 'work:job:j1',
  authorId: 'u2',
  body: 'Please look at line 3',
  mentions: [],
  version: 1,
  createdAt: '2026-12-09T10:00:00Z',
};
const members = {
  items: [
    record({ id: 'm1', data: { userId: 'u1', displayName: 'Ana Sample' } }),
    record({ id: 'm2', data: { userId: 'u2', displayName: 'Boris Sample' } }),
  ],
  nextCursor: null,
};
const reviewJob = (actions: RecordAction[], version = 7) =>
  record({
    id: 'j1',
    version,
    status: { key: 'review', label: 'In review', tone: 'info' },
    data: { title: 'VAT return' },
    actions,
  });

function reviewApi(job: ReturnType<typeof reviewJob>, over: Partial<FirmApi> = {}): FirmApi {
  return fakeApi({
    get: ok(job),
    history: ok(empty),
    checklist: ok(checklist),
    saveChecklist: ok({ ...checklist, version: 3 }),
    comments: ok({ items: [comment], nextCursor: null }),
    addComment: ok(comment),
    list: vi.fn(async (kind: string) => (kind === 'members' ? members : empty)) as FirmApi['list'],
    ...over,
  });
}

const reviewMoves = [
  move('toreview', 'review', ['reviewerId']),
  move('approve', 'ready_to_file'),
  move('sendback', 'in_progress', ['comment']),
  move('request-approval', 'client_approval'),
  move('file', 'filed', ['nraNumber', 'filedAt']),
];

describe('Job review', () => {
  it('shows the checklist and saves it with the version read when a step is ticked', async () => {
    const saveChecklist = ok({ ...checklist, version: 3 });
    renderFirm(<RecordScreen type="jobs" id="j1" />, reviewApi(reviewJob([]), { saveChecklist }));
    await waitFor(() => dom.getByTestId('check-0'));
    expect(text('checklist-progress')).toContain('1 от 2');
    click('check-0');
    await waitFor(() =>
      expect(saveChecklist).toHaveBeenCalledWith(
        'j1',
        [
          { text: 'Collect invoices', done: true },
          { text: 'Check VAT base', done: true },
        ],
        2,
      ),
    );
  });

  it('puts the tick back and says so when the save is refused', async () => {
    const saveChecklist = vi.fn().mockRejectedValue(new ApiError(409, 'record_locked'));
    renderFirm(<RecordScreen type="jobs" id="j1" />, reviewApi(reviewJob([]), { saveChecklist }));
    await waitFor(() => dom.getByTestId('check-0'));
    click('check-0');
    await waitFor(() => dom.getByTestId('review-notice'));
    expect(dom.getByTestId('check-0').getAttribute('aria-checked')).not.toBe('true');
  });

  it('a locked checklist cannot be ticked', async () => {
    const locked = { ...checklist, lock: { reason: 'job_filed' as const } };
    renderFirm(
      <RecordScreen type="jobs" id="j1" />,
      reviewApi(reviewJob([]), { checklist: ok(locked) }),
    );
    await waitFor(() => dom.getByTestId('check-0'));
    expect(dom.getByTestId('check-0').getAttribute('aria-disabled')).toBe('true');
  });

  it('lists the comments with the author name and sends a comment with its @mention ids', async () => {
    const addComment = ok(comment);
    renderFirm(<RecordScreen type="jobs" id="j1" />, reviewApi(reviewJob([]), { addComment }));
    await waitFor(() => dom.getByTestId('sheet-tab-comments'));
    click('sheet-tab-comments');
    await waitFor(() => dom.getByTestId('comment-c1'));
    await waitFor(() => expect(text('comment-c1')).toContain('Boris Sample'));
    expect(text('comment-c1')).toContain('Please look at line 3');
    click('comment-mention');
    click('mention-u1');
    type('comment-input', 'Please check @Ana Sample line 3');
    click('comment-send');
    await waitFor(() =>
      expect(addComment).toHaveBeenCalledWith('work:job:j1', 'Please check @Ana Sample line 3', [
        'u1',
      ]),
    );
  });

  it('a refused mention is shown and the text stays', async () => {
    const addComment = vi.fn().mockRejectedValue(new ApiError(400, 'mention_not_allowed'));
    renderFirm(<RecordScreen type="jobs" id="j1" />, reviewApi(reviewJob([]), { addComment }));
    await waitFor(() => dom.getByTestId('sheet-tab-comments'));
    click('sheet-tab-comments');
    await waitFor(() => dom.getByTestId('comment-input'));
    type('comment-input', 'Hello');
    click('comment-send');
    await waitFor(() => dom.getByTestId('review-notice'));
    expect(text('review-notice')).toContain('Не можеш да споменеш');
    expect((dom.getByTestId('comment-input') as HTMLTextAreaElement).value).toBe('Hello');
  });
});

describe('Job review moves', () => {
  it('offers the five review moves and leaves them out of the generic panel', async () => {
    renderFirm(<RecordScreen type="jobs" id="j1" />, reviewApi(reviewJob(reviewMoves)));
    await waitFor(() => dom.getByTestId('move-approve'));
    for (const key of ['toreview', 'approve', 'sendback', 'request-approval', 'file']) {
      expect(dom.getByTestId(`move-${key}`)).toBeTruthy();
      expect(dom.queryByTestId(`action-${key}`)).toBeNull();
    }
  });

  it('approve and ask-the-client run at once with the version read', async () => {
    const transition = ok(reviewJob([]));
    renderFirm(
      <RecordScreen type="jobs" id="j1" />,
      reviewApi(reviewJob(reviewMoves), { transition }),
    );
    await waitFor(() => dom.getByTestId('move-approve'));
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

  it('send back asks for a note and sends it as the comment of the move', async () => {
    const transition = ok(reviewJob([]));
    renderFirm(
      <RecordScreen type="jobs" id="j1" />,
      reviewApi(reviewJob(reviewMoves), { transition }),
    );
    await waitFor(() => dom.getByTestId('move-sendback'));
    click('move-sendback');
    type('move-note', 'Fix the VAT base');
    click('move-confirm');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('jobs', 'j1', 7, {
        to: 'in_progress',
        input: { comment: 'Fix the VAT base' },
      }),
    );
  });

  it('file needs the NRA number, then sends it with the filing moment', async () => {
    const transition = ok(reviewJob([]));
    renderFirm(
      <RecordScreen type="jobs" id="j1" />,
      reviewApi(reviewJob(reviewMoves), { transition }),
    );
    await waitFor(() => dom.getByTestId('move-file'));
    click('move-file');
    click('move-confirm');
    expect(transition).not.toHaveBeenCalled();
    await waitFor(() => dom.getByText('Въведи номера от НАП.'));
    type('move-nra', '26-1234');
    type('move-day', '2026-12-01');
    click('move-confirm');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('jobs', 'j1', 7, {
        to: 'filed',
        input: { nraNumber: '26-1234', filedAt: '2026-12-01T12:00:00.000Z' },
      }),
    );
  });

  it('shows reviewer_must_differ when the approver is the preparer', async () => {
    const transition = vi.fn().mockRejectedValue(new ApiError(403, 'reviewer_must_differ'));
    renderFirm(
      <RecordScreen type="jobs" id="j1" />,
      reviewApi(reviewJob(reviewMoves), { transition }),
    );
    await waitFor(() => dom.getByTestId('move-approve'));
    click('move-approve');
    await waitFor(() => dom.getByTestId('review-notice'));
    expect(text('review-notice')).toContain('Проверяващият не може да е същият');
  });

  it('a record that is not a job has no review section', async () => {
    renderFirm(<RecordScreen type="requests" id="j1" />, reviewApi(reviewJob([])));
    await waitFor(() => dom.getByTestId('record-panel'));
    expect(dom.queryByTestId('job-review')).toBeNull();
  });
});

const reportMe = me({ permissions: ['firm.read', 'report.read'] });

const revenueRow = (currency: string, issued: string, paid: string, unpaid: string) => ({
  currency,
  invoicesIssued: 1,
  issued: { amount: issued, currency },
  invoicesPaid: 1,
  paid: { amount: paid, currency },
  unpaid: { amount: unpaid, currency },
});

describe('Reports', () => {
  it('reads a report with names for ids, and shows amounts and totals per currency', async () => {
    const revenue: FirmScreen = screen([
      {
        key: 'rows',
        count: 2,
        items: [
          revenueRow('BGN', '100.00', '0.00', '100.00'),
          revenueRow('EUR', '50.00', '20.00', '30.00'),
        ],
      },
      { key: 'totals', items: [{ 'amount.BGN': '100.00', 'amount.EUR': '50.00' }] },
    ]);
    const atRisk: FirmScreen = screen([
      {
        key: 'rows',
        count: 1,
        items: [{ due: '2026-12-20', state: 'due_soon', daysLeft: 3, clientId: 'c1' }],
      },
    ]);
    const report = vi.fn(async (name: string) => (name === 'revenue' ? revenue : atRisk));
    const clientRow = record({ id: 'c1', data: { name: 'Sample Trade EOOD' } });
    const list = vi.fn(async (kind: string) =>
      kind === 'clients' ? { items: [clientRow], nextCursor: null } : empty,
    );
    renderFirm(<ReportsScreen />, fakeApi({ report, list: list as FirmApi['list'] }), reportMe);
    await waitFor(() => dom.getByTestId('report-row-0'));
    expect(report).toHaveBeenCalledWith('deadlines-at-risk', {});
    await waitFor(() => expect(text('report-cell-0-clientId')).toBe('Sample Trade EOOD'));
    expect(text('report-cell-0-state')).toBe('Скоро изтича');
    click('report-pick-revenue');
    await waitFor(() => dom.getByTestId('report-row-1'));
    expect(report).toHaveBeenLastCalledWith(
      'revenue',
      expect.objectContaining({ from: expect.any(String), to: expect.any(String) }),
    );
    expect(text('report-cell-0-issued')).toBe('100.00 BGN');
    expect(text('report-cell-1-issued')).toBe('50.00 EUR');
    expect(text('report-total-amount-BGN')).toBe('100.00 BGN');
    expect(text('report-total-amount-EUR')).toBe('50.00 EUR');
  });

  it('partial amounts are shown as "not available right now" next to what the report has', async () => {
    const partial = screen([
      { key: 'rows', count: 1, items: [{ clientId: 'c1', openJobs: 2, unbilledHours: '3.50' }] },
      { key: 'partial', items: [{ name: 'amounts' }] },
    ]);
    const report = vi.fn(async () => partial);
    renderFirm(<ReportsScreen />, fakeApi({ report, list: ok(empty) }), reportMe);
    await waitFor(() => dom.getByTestId('report-pick-wip'));
    click('report-pick-wip');
    await waitFor(() => dom.getByTestId('report-amounts-missing'));
    expect(text('report-amounts-missing')).toContain('Сумите не са налични');
    expect(text('report-cell-0-unbilledAmount')).toBe('Не е налично в момента');
    expect(text('report-cell-0-unbilledHours')).toBe('3.50');
  });

  it('a new period reads the report again; a bad date does not', async () => {
    const report = vi.fn(async () => screen([{ key: 'rows', count: 0, items: [] }]));
    renderFirm(<ReportsScreen />, fakeApi({ report, list: ok(empty) }), reportMe);
    await waitFor(() => dom.getByTestId('report-pick-workload'));
    click('report-pick-workload');
    await waitFor(() => dom.getByTestId('report-empty'));
    type('report-from', '2026-11-01');
    await waitFor(() =>
      expect(report).toHaveBeenLastCalledWith(
        'workload',
        expect.objectContaining({ from: '2026-11-01' }),
      ),
    );
    const afterGood = report.mock.calls.length;
    type('report-from', '1.11.2026');
    await waitFor(() => dom.getByText('Датата трябва да е във вид ГГГГ-ММ-ДД.'));
    expect(report.mock.calls.length).toBe(afterGood);
  });

  it('a 403 says the member may not see the report', async () => {
    const report = vi.fn().mockRejectedValue(new ApiError(403, 'permission_missing'));
    renderFirm(<ReportsScreen />, fakeApi({ report, list: ok(empty) }), reportMe);
    await waitFor(() => dom.getByTestId('report-forbidden'));
  });

  it('is reached from More with report.read', () => {
    renderFirm(<MoreScreen />, fakeApi(), reportMe);
    click('more-reports');
    expect(router.push).toHaveBeenCalledWith('/firm/reports');
  });
});

describe('Reports (AF26)', () => {
  it('AF26: documents waiting, overdue work and response times read with their columns and totals', async () => {
    const report = vi.fn(async (name: string) =>
      name === 'documents-waiting'
        ? screen([
            {
              key: 'rows',
              count: 1,
              items: [
                { clientId: 'c1', openRequests: 2, waitingSince: '2026-12-01', waitingDays: 16 },
              ],
            },
            { key: 'totals', items: [{ clients: '1', requests: '2' }] },
          ])
        : name === 'overdue-work'
          ? screen([
              {
                key: 'rows',
                count: 1,
                items: [{ due: '2026-12-10', daysLeft: -7, status: 'in_progress', clientId: 'c1' }],
              },
              { key: 'totals', items: [{ jobs: '1', oldestDaysOverdue: '7' }] },
            ])
          : screen([
              {
                key: 'rows',
                count: 1,
                items: [
                  {
                    memberId: 'm1',
                    handled: 3,
                    averageHours: '4.00',
                    medianHours: '3.50',
                    waiting: 1,
                  },
                ],
              },
              { key: 'totals', items: [{ handled: '3', waiting: '1', averageHours: '4.00' }] },
            ]),
    );
    renderFirm(<ReportsScreen />, fakeApi({ report, list: ok(empty) }), reportMe);
    await waitFor(() => dom.getByTestId('report-pick-documents-waiting'));
    click('report-pick-documents-waiting');
    await waitFor(() => dom.getByTestId('report-cell-0-waitingDays'));
    expect(report).toHaveBeenLastCalledWith('documents-waiting', {});
    expect(text('report-cell-0-openRequests')).toBe('2');
    expect(text('report-total-requests')).toBe('2');
    expect(dom.queryByTestId('report-from')).toBeNull();
    click('report-pick-overdue-work');
    await waitFor(() => dom.getByTestId('report-cell-0-daysLeft'));
    expect(text('report-cell-0-status')).toBe('В работа');
    expect(text('report-cell-0-daysLeft')).toBe('-7');
    expect(text('report-total-oldestDaysOverdue')).toBe('7');
    click('report-pick-response-times');
    await waitFor(() => dom.getByTestId('report-cell-0-medianHours'));
    expect(text('report-cell-0-averageHours')).toBe('4.00');
    expect(text('report-total-handled')).toBe('3');
    // a role without firm.manage reads only its own rows: no colleague filter for this report
    expect(dom.queryByTestId('report-member-all')).toBeNull();
    // the period still applies to response times
    dom.getByTestId('report-from');
  });

  it('AF26: time to first reply reads per member and week with its median and 90th percentile', async () => {
    const report = vi.fn(() =>
      Promise.resolve(
        screen([
          {
            key: 'rows',
            count: 1,
            items: [
              {
                memberId: 'm1',
                weekStart: '2026-12-14',
                replies: 3,
                medianHours: '1.50',
                p90Hours: '6.25',
              },
            ],
          },
          { key: 'totals', items: [{ replies: '3', medianHours: '1.50', p90Hours: '6.25' }] },
        ]),
      ),
    );
    renderFirm(<ReportsScreen />, fakeApi({ report, list: ok(empty) }), reportMe);
    await waitFor(() => dom.getByTestId('report-pick-reply-times'));
    click('report-pick-reply-times');
    await waitFor(() => dom.getByTestId('report-cell-0-p90Hours'));
    expect(text('report-cell-0-weekStart')).toBe('14.12.2026');
    expect(text('report-cell-0-medianHours')).toBe('1.50');
    expect(text('report-total-p90Hours')).toBe('6.25');
    expect(dom.queryByTestId('report-member-all')).toBeNull();
    dom.getByTestId('report-from');
  });

  it('a partner (firm.manage) may filter the member reports by colleague', async () => {
    const report = vi.fn(async () => screen([{ key: 'rows', count: 0, items: [] }]));
    const partner = me({ permissions: ['firm.read', 'report.read', 'firm.manage'] });
    renderFirm(<ReportsScreen />, fakeApi({ report, list: ok(empty) }), partner);
    await waitFor(() => dom.getByTestId('report-pick-response-times'));
    click('report-pick-response-times');
    await waitFor(() => dom.getByTestId('report-member-all'));
  });
});

const hits: FirmSearchResult = {
  items: [
    { type: 'jobs', id: 'j1', title: 'VAT return, November', stateLabel: 'In review' },
    { type: 'clients', id: 'c1', title: 'Sample Trade EOOD' },
    { type: 'mailboxes', id: 't1', title: 'Welcome text' },
  ],
};

describe('Search', () => {
  it('asks after two characters, lists the hits and opens the record of one', async () => {
    const search = ok(hits);
    const onClose = vi.fn();
    renderFirm(<SearchOverlay onClose={onClose} />, fakeApi({ search }));
    type('search-input', 'S');
    await wait(400);
    expect(search).not.toHaveBeenCalled();
    type('search-input', 'Sam');
    await waitFor(() => dom.getByTestId('hit-j1'));
    expect(search).toHaveBeenCalledWith('Sam');
    expect(text('hit-j1')).toContain('In review');
    click('hit-j1');
    expect(router.push).toHaveBeenCalledWith('/firm/record/jobs/j1');
    expect(onClose).toHaveBeenCalled();
    click('hit-c1');
    expect(router.push).toHaveBeenLastCalledWith('/firm/clients/c1');
    expect(dom.getByTestId('hit-t1').getAttribute('aria-disabled')).toBe('true');
  });

  it('says nothing was found, and offers a retry when the search fails', async () => {
    const search = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue({ items: [] });
    renderFirm(<SearchOverlay onClose={() => undefined} />, fakeApi({ search }));
    type('search-input', 'zzz');
    await waitFor(() => dom.getByTestId('search-error'));
    click('search-retry');
    await waitFor(() => dom.getByTestId('search-none'));
  });

  it('a partial answer says the search did not answer', async () => {
    const search = ok({ items: [], partial: ['search'] });
    renderFirm(<SearchOverlay onClose={() => undefined} />, fakeApi({ search }));
    type('search-input', 'abc');
    await waitFor(() => dom.getByTestId('partial-search'));
    expect(dom.queryByTestId('search-none')).toBeNull();
  });

  it('opens with Ctrl+K and Cmd+K, closes with Escape, and has a button for the phone', async () => {
    renderFirm(
      <SearchHost>{createElement('div', { 'data-testid': 'tabs' })}</SearchHost>,
      fakeApi({ search: ok(hits) }),
    );
    expect(dom.queryByTestId('search-overlay')).toBeNull();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    await waitFor(() => dom.getByTestId('search-input'));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(dom.queryByTestId('search-overlay')).toBeNull());
    fireEvent.keyDown(document, { key: 'K', metaKey: true });
    await waitFor(() => dom.getByTestId('search-overlay'));
    click('search-close');
    await waitFor(() => expect(dom.queryByTestId('search-overlay')).toBeNull());
    click('search-open');
    await waitFor(() => dom.getByTestId('search-overlay'));
  });
});

function Probe({ refresh }: { refresh: () => void }) {
  useLiveRefresh(refresh, ['job'], (event) => event.id !== 'ignored');
  return createElement('div', { 'data-testid': 'probe' });
}

const realTimer = globalThis.setTimeout;

/** `setTimeout` as a browser has it: called as a method of another object it throws. */
function strictTimer(this: unknown, run: () => void, ms?: number) {
  if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
  return realTimer(run, ms);
}

describe('Live updates (stream)', () => {
  it('refreshes the screens that show the changed record type, once for a burst', async () => {
    const platform = createFakePlatform();
    const refresh = vi.fn();
    renderDom(
      <FirmLiveProvider source={platform.liveEvents} url="http://x/events" active>
        <Probe refresh={refresh} />
      </FirmLiveProvider>,
    );
    expect(platform.live[0]?.url).toBe('http://x/events');
    const handlers = platform.live[0]!.handlers;
    act(() => {
      handlers.onEvent({ type: 'invoice.changed', id: 'i1' });
      handlers.onEvent({ type: 'job.changed', id: 'ignored' });
    });
    await wait(450);
    expect(refresh).not.toHaveBeenCalled();
    act(() => {
      handlers.onEvent({ type: 'job.changed', id: 'j1' });
      handlers.onEvent({ type: 'job.changed', id: 'j2' });
    });
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    await wait(450);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('reopens the stream after it ended for good and refreshes everything (resync)', async () => {
    const platform = createFakePlatform();
    const refresh = vi.fn();
    const queued: (() => void)[] = [];
    renderDom(
      <FirmLiveProvider
        source={platform.liveEvents}
        url="http://x/events"
        active
        schedule={(run) => {
          queued.push(run);
          return 0 as unknown as ReturnType<typeof setTimeout>;
        }}
      >
        <Probe refresh={refresh} />
      </FirmLiveProvider>,
    );
    act(() => platform.live[0]!.handlers.onClosed());
    expect(queued).toHaveLength(1);
    act(() => queued[0]!());
    expect(platform.live).toHaveLength(2);
    act(() => platform.live[1]!.handlers.onOpen());
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it('reopens the stream with the timer of the browser, which refuses to be called as a method', async () => {
    vi.stubGlobal('setTimeout', strictTimer);
    const platform = createFakePlatform();
    renderDom(
      <FirmLiveProvider source={platform.liveEvents} url="https://x/events" active>
        <Probe refresh={() => undefined} />
      </FirmLiveProvider>,
    );
    act(() => {
      platform.live[0]?.handlers.onClosed();
    });
    await waitFor(
      () => {
        expect(platform.live).toHaveLength(2);
      },
      { timeout: 3_000 },
    );
    vi.unstubAllGlobals();
  });

  it('opens no stream when signed out, and closes it on unmount', () => {
    const platform = createFakePlatform();
    const off = renderDom(
      <FirmLiveProvider source={platform.liveEvents} url="http://x/events" active={false}>
        <Probe refresh={() => undefined} />
      </FirmLiveProvider>,
    );
    expect(platform.live).toHaveLength(0);
    off.unmount();
    const on = renderDom(
      <FirmLiveProvider source={platform.liveEvents} url="http://x/events" active>
        <Probe refresh={() => undefined} />
      </FirmLiveProvider>,
    );
    on.unmount();
    expect(platform.live[0]?.closed).toBe(true);
  });
});

describe('Live updates (phone and screens)', () => {
  it('where no stream exists (phone) the screen is refreshed every 30 seconds', () => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    renderDom(
      <FirmLiveProvider
        source={{ available: false, open: () => () => undefined }}
        url="http://x/events"
        active
      >
        <Probe refresh={refresh} />
      </FirmLiveProvider>,
    );
    act(() => vi.advanceTimersByTime(29_000));
    expect(refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('the pipeline board re-reads when a job changes', async () => {
    const platform = createFakePlatform();
    const api = boardApi();
    renderFirm(
      <FirmLiveProvider source={platform.liveEvents} url="http://x/events" active>
        <PipelineScreen />
      </FirmLiveProvider>,
      api,
    );
    await waitFor(() => dom.getByTestId('job-ja'));
    act(() => platform.live[0]!.handlers.onEvent({ type: 'job.changed', id: 'ja' }));
    await waitFor(() => expect(jobCalls(api)).toBeGreaterThanOrEqual(2));
  });

  it('an open job re-reads only when that job changes', async () => {
    const platform = createFakePlatform();
    const get = ok(reviewJob([]));
    renderFirm(
      <FirmLiveProvider source={platform.liveEvents} url="http://x/events" active>
        <RecordScreen type="jobs" id="j1" />
      </FirmLiveProvider>,
      reviewApi(reviewJob([]), { get }),
    );
    await waitFor(() => dom.getByTestId('record-panel'));
    const handlers = platform.live[0]!.handlers;
    act(() => handlers.onEvent({ type: 'job.changed', id: 'other' }));
    await wait(450);
    expect(get).toHaveBeenCalledTimes(1);
    act(() => handlers.onEvent({ type: 'job.changed', id: 'j1' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });
});
