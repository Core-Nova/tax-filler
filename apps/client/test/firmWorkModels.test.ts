import type { RecordAction } from '@taxfiller/api-types';
import { describe, expect, it, vi } from 'vitest';
import { LiveConnection } from '../src/features/firm/hooks/liveConnection';
import {
  JOB_STATUSES,
  NO_FILTERS,
  automationLine,
  boardColumns,
  guardKey,
  moveAction,
  moveTargets,
  needsJobScreen,
  serviceKeys,
} from '../src/features/firm/model/pipeline';
import {
  asksForFiling,
  asksForNote,
  checklistLocked,
  filingInput,
  mentionedIds,
  memberNames,
  progress,
  reviewActions,
  sendBackInput,
  toggled,
  withMention,
} from '../src/features/firm/model/jobReview';
import { RESYNC, backoffMs, isAbout, matches } from '../src/features/firm/model/live';
import {
  COLUMNS,
  REPORTS,
  amountsMissing,
  cellsOf,
  moneyText,
  totalLines,
  rowsOfOthersHidden,
  usesClient,
  usesMember,
  usesPeriod,
  validDay,
} from '../src/features/firm/model/reports';
import { canSearch, hitPath, hitState } from '../src/features/firm/model/search';
import { createFakePlatform } from '../src/platform/testing';
import { record, screen } from './firmFixtures';

const act = (key: string, to: string, input?: string[]): RecordAction =>
  ({ key, kind: 'transition', to, ...(input ? { input } : {}) }) as RecordAction;

const job = (status: string, service: string, actions: RecordAction[] = []) =>
  record({
    status: { key: status, tone: 'info' },
    data: { title: 'T', serviceKey: service },
    actions,
  });

describe('pipeline board', () => {
  it('has the columns of the work-service job state machine, in order', () => {
    expect(JOB_STATUSES).toEqual([
      'waiting',
      'in_progress',
      'review',
      'client_approval',
      'ready_to_file',
      'filed',
      'invoiced',
    ]);
  });

  it('puts each job in its column and filters by service', () => {
    const jobs = [job('waiting', 'vat'), job('review', 'payroll'), job('review', 'vat')];
    const all = boardColumns(jobs, NO_FILTERS);
    expect(all.map((c) => c.jobs.length)).toEqual([1, 0, 2, 0, 0, 0, 0]);
    const vat = boardColumns(jobs, { ...NO_FILTERS, service: 'vat' });
    expect(vat.map((c) => c.jobs.length)).toEqual([1, 0, 1, 0, 0, 0, 0]);
    expect(serviceKeys(jobs)).toEqual(['payroll', 'vat']);
  });

  it('moves only through the transitions the job offers', () => {
    const item = job('review', 'vat', [
      act('approve', 'ready_to_file'),
      act('sendback', 'in_progress', ['comment']),
    ]);
    expect(moveAction(item, 'ready_to_file')?.key).toBe('approve');
    expect(moveAction(item, 'filed')).toBeUndefined();
    expect(moveTargets(item).map((a) => a.to)).toEqual(['ready_to_file', 'in_progress']);
  });

  it('a move that needs a typed value (the NRA number) is left to the job screen; optional notes are not', () => {
    expect(needsJobScreen(act('file', 'filed', ['nraNumber', 'filedAt']))).toBe(true);
    expect(needsJobScreen(act('sendback', 'in_progress', ['comment']))).toBe(false);
    expect(needsJobScreen(act('toreview', 'review', ['reviewerId']))).toBe(false);
    expect(needsJobScreen(act('approve', 'ready_to_file'))).toBe(false);
  });

  it('turns a refused move into the guard text', () => {
    expect(guardKey({ status: 403, code: 'reviewer_must_differ' }).key).toBe(
      'firm.guard.reviewer_must_differ',
    );
    expect(guardKey({ status: 403, code: 'permission_missing' }).key).toBe('firm.guard.forbidden');
    expect(guardKey({ status: 403, code: 'filer_not_authorised' }).key).toBe(
      'firm.guard.filer_not_authorised',
    );
    expect(guardKey({ status: 503, code: 'filers_unavailable' }).key).toBe(
      'firm.guard.filers_unavailable',
    );
    expect(guardKey({ status: 409, code: 'record_changed' })).toEqual({
      key: 'record.conflict.record_changed',
      reload: true,
    });
    expect(guardKey({ status: 409, code: 'transition_not_allowed' }).reload).toBe(false);
    expect(guardKey({ status: 500 }).key).toBe('firm.guard.failed');
  });

  it('reads an automation as name, trigger and command', () => {
    const rule = record({
      data: {
        name: 'Remind',
        trigger: { event: 'job.status_changed' },
        action: { command: 'notify.requested' },
      },
      status: { key: 'on', label: 'On', tone: 'success' },
    });
    expect(automationLine(rule)).toEqual({
      name: 'Remind',
      event: 'job.status_changed',
      command: 'notify.requested',
      statusLabel: 'On',
    });
  });
});

describe('job review model', () => {
  it('lists the review moves the job offers, in the order of the screen', () => {
    const item = job('review', 'vat', [
      act('file', 'filed', ['nraNumber', 'filedAt']),
      act('approve', 'ready_to_file'),
      act('other', 'x'),
    ]);
    expect(reviewActions(item).map((m) => m.key)).toEqual(['approve', 'file']);
    expect(asksForNote('sendback')).toBe(true);
    expect(asksForFiling('file')).toBe(true);
    expect(asksForFiling('approve')).toBe(false);
  });

  it('builds the filing input: NRA number and a date with offset; refuses an empty number or a bad date', () => {
    const now = new Date('2026-12-10T09:30:00Z');
    expect(filingInput(' 26-1234 ', '2026-12-10', now)).toEqual({
      ok: true,
      input: { nraNumber: '26-1234', filedAt: '2026-12-10T09:30:00.000Z' },
    });
    expect(filingInput('26-1', '2026-12-01', now)).toEqual({
      ok: true,
      input: { nraNumber: '26-1', filedAt: '2026-12-01T12:00:00.000Z' },
    });
    expect(filingInput('  ', '2026-12-10', now)).toEqual({ ok: false, field: 'nraNumber' });
    expect(filingInput('26-1', '10.12.2026', now)).toEqual({ ok: false, field: 'filedAt' });
  });

  it('send back has the note only when one is typed', () => {
    expect(sendBackInput('  ')).toEqual({});
    expect(sendBackInput(' Fix the VAT base ')).toEqual({ comment: 'Fix the VAT base' });
  });

  it('ticks one step and counts progress; a lock stops the list', () => {
    const items = [
      { text: 'A', done: false },
      { text: 'B', done: true },
    ];
    expect(toggled(items, 0)).toEqual([
      { text: 'A', done: true },
      { text: 'B', done: true },
    ]);
    expect(items[0]?.done).toBe(false);
    expect(progress(items)).toEqual({ done: 1, total: 2 });
    const base = { jobId: 'j', version: 1, items };
    expect(checklistLocked(base)).toBe(false);
    expect(checklistLocked({ ...base, lock: { reason: 'job_filed' } as never })).toBe(true);
  });

  it('mentions: the @Name in the text decides which member ids are sent', () => {
    const people = memberNames(
      [
        record({ id: 'm1', data: { userId: 'u1', displayName: 'Ana Sample' } }),
        record({ id: 'm2', data: { userId: 'u2' } }),
      ],
      (n) => `Colleague ${n}`,
    );
    expect(people).toEqual([
      { id: 'u1', name: 'Ana Sample' },
      { id: 'u2', name: 'Colleague 2' },
    ]);
    const body = withMention('Please check', 'Ana Sample');
    expect(body).toBe('Please check @Ana Sample ');
    expect(mentionedIds(body, people)).toEqual(['u1']);
    expect(mentionedIds('no one', people)).toEqual([]);
    expect(withMention('', 'X')).toBe('@X ');
  });
});

describe('report model', () => {
  const names = { client: (id: string) => `client ${id}`, member: (id: string) => `member ${id}` };

  it('every report has columns, and only some have a period', () => {
    for (const name of REPORTS) expect(COLUMNS[name].length).toBeGreaterThan(0);
    expect(usesPeriod('wip')).toBe(true);
    expect(usesPeriod('aml')).toBe(false);
    expect(usesPeriod('deadlines-at-risk')).toBe(false);
  });

  it('a row shows money per currency; an amount the row lacks is "not available" (undefined)', () => {
    const cells = cellsOf('wip', { clientId: 'c1', openJobs: 2, unbilledHours: '3.50' }, names);
    expect(cells.map((c) => [c.key, c.text])).toEqual([
      ['clientId', 'client c1'],
      ['openJobs', '2'],
      ['unbilledHours', '3.50'],
      ['unbilledAmount', undefined],
    ]);
    const paid = cellsOf(
      'revenue',
      {
        currency: 'EUR',
        invoicesIssued: 1,
        issued: { amount: '120.00', currency: 'EUR' },
        invoicesPaid: 0,
        paid: { amount: '0.00', currency: 'EUR' },
        unpaid: { amount: '120.00', currency: 'EUR' },
      },
      names,
    );
    expect(paid.find((c) => c.key === 'issued')?.text).toBe('120.00 EUR');
    expect(moneyText({ amount: '1.00', currency: 'BGN' })).toBe('1.00 BGN');
    expect(moneyText(undefined)).toBeUndefined();
  });

  it('totals keep each currency apart; the report says when amounts are partial', () => {
    const whole = screen([
      { key: 'rows', count: 0, items: [] },
      { key: 'totals', items: [{ hours: '3.00', 'amount.BGN': '10.00', 'amount.EUR': '5.00' }] },
    ]);
    expect(totalLines(whole)).toEqual([
      { key: 'hours', currency: undefined, value: '3.00' },
      { key: 'amount', currency: 'BGN', value: '10.00' },
      { key: 'amount', currency: 'EUR', value: '5.00' },
    ]);
    expect(amountsMissing(whole)).toBe(false);
    const partial = screen([
      { key: 'rows', count: 0, items: [] },
      { key: 'partial', items: [{ name: 'amounts' }] },
    ]);
    expect(amountsMissing(partial)).toBe(true);
    expect(amountsMissing(screen([], ['amounts']))).toBe(true);
  });

  it('AF26 reports: no period, the filters each takes, and colleagues hidden from roles that cannot manage', () => {
    for (const name of ['overdue-work', 'deadlines-upcoming', 'documents-waiting'] as const) {
      expect(usesPeriod(name)).toBe(false);
      expect(usesClient(name)).toBe(true);
    }
    expect(usesPeriod('response-times')).toBe(true);
    expect(usesMember('response-times')).toBe(true);
    expect(usesMember('documents-waiting')).toBe(false);
    expect(rowsOfOthersHidden('response-times', false)).toBe(true);
    expect(rowsOfOthersHidden('response-times', true)).toBe(false);
    expect(rowsOfOthersHidden('deadlines-upcoming', false)).toBe(false);
    for (const name of ['satisfaction-by-member', 'satisfaction-by-client'] as const) {
      expect(usesPeriod(name)).toBe(true);
      expect(usesMember(name)).toBe(true);
      expect(rowsOfOthersHidden(name, false)).toBe(true);
      expect(rowsOfOthersHidden(name, true)).toBe(false);
    }
    const cells = cellsOf(
      'documents-waiting',
      { clientId: 'c1', openRequests: 2, waitingSince: '2026-12-01', waitingDays: 16 },
      names,
    );
    expect(cells.map((c) => c.key)).toEqual([
      'clientId',
      'openRequests',
      'waitingSince',
      'waitingDays',
    ]);
  });

  it('AF26 reply times: a period, the colleague filter for managers, and a row per member and week', () => {
    expect(usesPeriod('reply-times')).toBe(true);
    expect(usesMember('reply-times')).toBe(true);
    expect(usesClient('reply-times')).toBe(false);
    expect(rowsOfOthersHidden('reply-times', false)).toBe(true);
    expect(rowsOfOthersHidden('reply-times', true)).toBe(false);
    const cells = cellsOf(
      'reply-times',
      {
        memberId: 'm1',
        weekStart: '2026-12-14',
        replies: 3,
        medianHours: '1.50',
        p90Hours: '6.25',
      },
      names,
    );
    expect(cells.map((c) => [c.key, c.text])).toEqual([
      ['memberId', names.member('m1')],
      ['weekStart', '2026-12-14'],
      ['replies', '3'],
      ['medianHours', '1.50'],
      ['p90Hours', '6.25'],
    ]);
  });

  it('checks the period dates', () => {
    expect(validDay('')).toBe(true);
    expect(validDay('2026-12-01')).toBe(true);
    expect(validDay('2026-13-01')).toBe(false);
    expect(validDay('1.12.2026')).toBe(false);
  });
});

describe('search model', () => {
  it('needs two characters and opens the record of a hit', () => {
    expect(canSearch(' a ')).toBe(false);
    expect(canSearch('ab')).toBe(true);
    expect(hitPath({ type: 'clients', id: 'c1', title: 'X' })).toBe('/firm/clients/c1');
    expect(hitPath({ type: 'jobs', id: 'j1', title: 'X' })).toBe('/firm/record/jobs/j1');
    expect(hitPath({ type: 'mailboxes', id: 't1', title: 'X' })).toBeNull();
    expect(hitState({ type: 'jobs', id: 'j1', title: 'X', stateLabel: 'In review' } as never)).toBe(
      'In review',
    );
  });
});

describe('live events model', () => {
  it('matches an event to the lists that show its type; a resync matches all', () => {
    expect(matches({ type: 'job.changed', id: 'j' }, ['job'])).toBe(true);
    expect(matches({ type: 'invoice.changed', id: 'j' }, ['job'])).toBe(false);
    expect(matches(RESYNC, ['job'])).toBe(true);
    expect(isAbout({ type: 'job.changed', id: 'j1' }, 'jobs', 'j1')).toBe(true);
    expect(isAbout({ type: 'job.changed', id: 'j2' }, 'jobs', 'j1')).toBe(false);
    expect(isAbout({ type: 'client.changed', id: 'j1' }, 'jobs', 'j1')).toBe(false);
  });

  it('waits 1 s, then doubles up to 30 s', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(backoffMs)).toEqual([
      1000, 2000, 4000, 8000, 16000, 30000, 30000,
    ]);
  });

  it('opens the stream again after the platform gave up, tells the listener to resync, and stops on close', () => {
    const platform = createFakePlatform();
    const waits: number[] = [];
    const queued: (() => void)[] = [];
    const events: string[] = [];
    const connection = new LiveConnection(
      platform.liveEvents,
      'http://x/events',
      (e) => events.push(e.type),
      (run, ms) => {
        waits.push(ms);
        queued.push(run);
        return 0 as unknown as ReturnType<typeof setTimeout>;
      },
    );
    connection.open();
    const first = platform.live[0]!;
    first.handlers.onOpen();
    first.handlers.onEvent({ type: 'job.changed', id: 'j' });
    first.handlers.onClosed();
    expect(first.closed).toBe(true);
    expect(waits).toEqual([1000]);
    queued.shift()!();
    const second = platform.live[1]!;
    second.handlers.onClosed();
    expect(waits).toEqual([1000, 2000]);
    queued.shift()!();
    const third = platform.live[2]!;
    third.handlers.onOpen();
    expect(events).toEqual(['job.changed', 'resync']);
    connection.close();
    expect(third.closed).toBe(true);
    third.handlers.onClosed();
    expect(queued).toHaveLength(0);
    vi.clearAllMocks();
  });
});
