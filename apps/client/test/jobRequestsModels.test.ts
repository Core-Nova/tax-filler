import { describe, expect, it } from 'vitest';
import {
  bodyOf,
  emptyLine,
  emptyRequest,
  monthOf,
  problemOf,
  requestsOfJob,
  requestView,
} from '../src/features/firm/model/jobRequests';
import {
  arranged,
  lineDetail,
  missingLines,
  type Checklist,
} from '../src/features/portal/model/requests';
import { record } from './firmFixtures';

const JOB = '00000000-0000-4000-8000-0000000000b1';
const CLIENT = '00000000-0000-4000-8000-0000000000c1';

const request = (data: Record<string, unknown>, status = 'sent') =>
  record({ type: 'requests', data, status: { key: status, label: status, tone: 'info' } });

describe('document requests per job (AF09), firm side', () => {
  it('a new line is about the job month, and only a month of the job is taken', () => {
    expect(monthOf('2026-11')).toBe('2026-11');
    expect(monthOf('2026')).toBe('');
    expect(monthOf('2026-Q4')).toBe('');
    expect(emptyRequest('2026-11').lines[0]?.period).toBe('2026-11');
  });

  it('a form needs a title on each line, a valid period and a required line', () => {
    const form = emptyRequest('2026-11');
    expect(problemOf(form)).toBe('validation_failed');
    form.lines[0] = { ...emptyLine('2026-11'), title: 'Bank statements' };
    expect(problemOf(form)).toBeNull();
    form.lines[0] = { ...form.lines[0], period: '11/2026' };
    expect(problemOf(form)).toBe('validation_failed');
    form.lines[0] = { ...form.lines[0], period: '', required: false };
    expect(problemOf(form)).toBe('no_required_line');
    expect(problemOf({ title: '', lines: [] })).toBe('no_lines');
  });

  it('the body names the job, its client group and entity, and leaves out what was not typed', () => {
    const form = emptyRequest('2026-11');
    form.title = ' November ';
    form.lines = [
      {
        kind: 'bank_statements',
        title: ' Statements ',
        period: '2026-11',
        note: '',
        required: true,
      },
      { kind: 'other', title: 'Receipts', period: '', note: 'if any', required: false },
    ];
    expect(bodyOf(form, { id: JOB, clientId: CLIENT, entityId: 'e1' })).toEqual({
      title: 'November',
      clientId: CLIENT,
      entityIds: ['e1'],
      jobId: JOB,
      channels: ['portal', 'email'],
      items: [
        {
          title: 'Statements',
          kind: 'bank_statements',
          period: '2026-11',
          note: undefined,
          required: undefined,
        },
        { title: 'Receipts', kind: 'other', period: undefined, note: 'if any', required: false },
      ],
    });
  });

  it('a request shows its lines, how many required ones are in and whether it is still open', () => {
    const view = requestView(
      request({
        title: 'November',
        jobId: JOB,
        sentOn: '2026-12-01',
        lastReminderOn: '2026-12-04',
        items: [
          { id: 'a', title: 'Statements', kind: 'bank_statements', required: true, received: true },
          { id: 'b', title: 'Invoices', received: false },
          { id: 'c', title: 'Fuel', required: false, received: false },
        ],
      }),
    );
    expect(view).toMatchObject({
      received: 1,
      required: 2,
      open: true,
      sentOn: '2026-12-01',
      lastReminderOn: '2026-12-04',
    });
    expect(view.lines.map((l) => l.required)).toEqual([true, true, false]);
    expect(requestView(request({ items: [] }, 'complete')).open).toBe(false);
  });

  it('only the requests of the job count, and a cancelled one is left out', () => {
    const mine = request({ jobId: JOB, items: [{ id: 'a', title: 'x' }] });
    const other = request({ jobId: 'another', items: [{ id: 'b', title: 'y' }] });
    const cancelled = request({ jobId: JOB, items: [{ id: 'c', title: 'z' }] }, 'cancelled');
    expect(requestsOfJob([mine, other, cancelled], JOB).map((r) => r.id)).toEqual([mine.id]);
  });
});

const list = (over: Partial<Checklist>): Checklist => ({
  id: 'r',
  clientId: CLIENT,
  status: 'sent',
  progress: { received: 0, required: 1 },
  lines: [],
  ...over,
});

describe('the portal checklist (AF09)', () => {
  it('open requests come first, the earliest due date first, complete ones last', () => {
    const items = [
      list({ id: 'done', status: 'complete', due: '2026-12-01' }),
      list({ id: 'late', due: '2026-12-30' }),
      list({ id: 'soon', due: '2026-12-10' }),
      list({ id: 'undated' }),
    ];
    expect(arranged(items).map((c) => c.id)).toEqual(['soon', 'late', 'undated', 'done']);
  });

  it('shows the lines still to send and a line text of its period and note', () => {
    const c = list({
      lines: [
        { id: 'a', title: 'A', required: true, received: true },
        {
          id: 'b',
          title: 'B',
          required: true,
          received: false,
          period: '2026-11',
          note: 'all accounts',
        },
      ],
    });
    expect(missingLines(c).map((l) => l.id)).toEqual(['b']);
    expect(lineDetail(c.lines[1]!)).toBe('2026-11 · all accounts');
    expect(lineDetail(c.lines[0]!)).toBe('');
  });
});
