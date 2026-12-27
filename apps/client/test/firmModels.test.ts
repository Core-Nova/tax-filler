import type { RecordAction } from '@taxfiller/api-types';
import { describe, expect, it, vi } from 'vitest';
import { Api, ApiError } from '../src/api/client';
import { HttpFirmApi, outcomeOf } from '../src/features/firm/api/firmApi';
import { addDays, formatDate, isoWeekOf, mondayOf, tomorrowMorning } from '../src/i18n/dates';
import {
  NO_ACCESS_FILTER,
  actionsIn,
  filterAccessRows,
  isDay,
  memberIdsIn,
  firmDayStart,
  serverFilters,
} from '../src/features/firm/model/accessFilter';
import type { AccessRow } from '../src/features/firm/model/settings';
import { canSeeSettings } from '../src/features/firm/model/more';
import { overviewSections } from '../src/features/firm/model/overview';
import { agenda, capacityOf, weekAt } from '../src/features/firm/model/planner';
import { fieldsFor } from '../src/features/firm/model/recordFields';
import { openableType } from '../src/api/openableTypes';
import { rowOf, titleOf } from '../src/features/firm/model/rows';
import { isPartial } from '../src/features/firm/model/screens';
import { todayBlocks } from '../src/features/firm/model/today';
import { quickActions, quickRequest, triageLists } from '../src/features/firm/model/triage';
import { MEMBER, me, record, screen } from './firmFixtures';

describe('today model', () => {
  const today = screen(
    [
      {
        key: 'my-work',
        count: 5,
        items: [
          { key: 'due-today', count: 2 },
          { key: 'overdue', count: 1 },
        ],
      },
      { key: 'waiting-for-review', count: 1, items: [{ key: 'jobs', count: 1 }] },
      {
        key: 'my-time',
        items: [
          { weekStart: '2026-12-07', hours: '23.50', targetHours: '40.00', submitted: false },
        ],
      },
      {
        key: 'my-jobs',
        count: 1,
        items: [record({ data: { title: 'VAT return', due: '2026-12-14' } })],
      },
    ],
    ['risk'],
  );

  it('stacks the four blocks in order, with my jobs under my work', () => {
    const blocks = todayBlocks(today);
    expect(blocks.map((b) => b.key)).toEqual(['my-work', 'waiting-for-review', 'risk', 'my-time']);
    expect(blocks[0]?.counts).toEqual([
      { key: 'due-today', count: 2 },
      { key: 'overdue', count: 1 },
    ]);
    expect(blocks[0]?.jobs).toHaveLength(1);
    expect(blocks[3]?.time).toEqual({ hours: '23.50', target: '40.00', submitted: false });
  });

  it('marks a failed section as partial, and adds invoices only when sent', () => {
    expect(todayBlocks(today).find((b) => b.key === 'risk')?.partial).toBe(true);
    expect(todayBlocks(today).some((b) => b.key === 'invoices')).toBe(false);
    const withInvoices = screen([
      { key: 'invoices', count: 1, items: [{ key: 'unpaid', count: 1 }] },
    ]);
    expect(todayBlocks(withInvoices).at(-1)?.key).toBe('invoices');
    expect(isPartial(today, 'risk', 'x')).toBe(true);
  });
});

const act = (key: string, to: string, input?: string[]): RecordAction => ({
  key,
  kind: 'transition',
  to,
  ...(input ? { input } : {}),
});

describe('triage model', () => {
  const ctx = { memberId: MEMBER, now: new Date('2026-12-11T10:00:00Z') };

  it('offers assign, snooze and done in that order, only when the server allows them', () => {
    const item = record({
      actions: [
        act('done', 'done'),
        act('snooze', 'snoozed', ['until']),
        act('assign', 'assigned', ['assigneeId']),
      ],
    });
    expect(quickActions(item).map((a) => a.key)).toEqual(['assign', 'snooze', 'done']);
    expect(quickActions(record({ actions: [act('done', 'done')] })).map((a) => a.key)).toEqual([
      'done',
    ]);
  });

  it('hides actions that ask for something it cannot fill in, and locked records', () => {
    expect(quickActions(record({ actions: [act('assign', 'assigned', ['reason'])] }))).toEqual([]);
    expect(
      quickActions(record({ actions: [act('done', 'done')], lock: { reason: 'mail_sent' } })),
    ).toEqual([]);
  });

  it('builds the transition: me for assign, tomorrow morning for snooze', () => {
    expect(quickRequest(act('assign', 'assigned', ['assigneeId']), ctx)).toEqual({
      to: 'assigned',
      input: { assigneeId: MEMBER },
    });
    expect(quickRequest(act('snooze', 'snoozed', ['until']), ctx)).toEqual({
      to: 'snoozed',
      input: { until: '2026-12-12T09:00:00.000Z' },
    });
    expect(quickRequest(act('done', 'done'), ctx)).toEqual({ to: 'done' });
  });

  it('reads the three lists with counts and partial flags', () => {
    const lists = triageLists(
      screen([{ key: 'new', count: 2, items: [record(), record()] }], ['snoozed']),
    );
    expect(lists.map((l) => [l.list, l.count, l.partial, l.items.length])).toEqual([
      ['new', 2, false, 2],
      ['assigned-to-me', 0, false, 0],
      ['snoozed', 0, true, 0],
    ]);
  });
});

describe('planner and dates', () => {
  it('ISO weeks, Mondays and week offsets', () => {
    expect(isoWeekOf('2026-12-11')).toBe('2026-W50');
    expect(isoWeekOf('2027-01-01')).toBe('2026-W53');
    expect(mondayOf('2026-12-13')).toBe('2026-12-07');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(weekAt('2026-12-11', 1)).toEqual({ week: '2026-W51', monday: '2026-12-14' });
    expect(weekAt('2026-12-11', -1).week).toBe('2026-W49');
    expect(tomorrowMorning(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01T09:00:00.000Z');
  });

  it('formats dates in the language and leaves other text alone', () => {
    expect(formatDate('2026-12-11', 'bg')).toBe('11.12.2026');
    expect(formatDate('2026-12-11T08:00:00Z', 'en')).toBe('11/12/2026');
    expect(formatDate('soon', 'en')).toBe('soon');
  });

  it('groups items by day, meetings by time first, and finds my capacity', () => {
    const planner = screen([
      {
        key: 'items',
        items: [
          { date: '2026-12-09', kind: 'job_due', refId: 'j1' },
          { date: '2026-12-08', kind: 'meeting', refId: 'm2', startsAt: '2026-12-08T13:00:00Z' },
          { date: '2026-12-08', kind: 'meeting', refId: 'm1', startsAt: '2026-12-08T09:00:00Z' },
          { date: '2026-12-08', kind: 'deadline', refId: 'd1', stateLabel: 'Open' },
        ],
      },
      {
        key: 'capacity',
        items: [
          { memberId: MEMBER, capacityHours: '32.00', plannedHours: '12.50', absenceHours: '0.00' },
        ],
      },
    ]);
    const days = agenda(planner);
    expect(days.map((d) => d.date)).toEqual(['2026-12-08', '2026-12-09']);
    expect(days[0]?.items.map((i) => i.refId)).toEqual(['m1', 'm2', 'd1']);
    expect(days[0]?.items[2]?.state).toBe('Open');
    expect(capacityOf(planner, MEMBER)?.plannedHours).toBe('12.50');
    expect(capacityOf(planner, 'someone-else')).toBeUndefined();
  });
});

describe('rows, fields and overview', () => {
  it('a row shows title, second line, due date and the status label', () => {
    const row = rowOf(
      record({ data: { title: 'VAT', serviceKey: 'vat', due: '2026-12-14' } }),
      'bg',
    );
    expect(row).toMatchObject({
      title: 'VAT',
      subtitle: 'vat',
      due: '14.12.2026',
      statusLabel: 'Open',
      tone: 'info',
    });
    // a standard service is shown by its name, one of the firm's own by its key
    expect(
      rowOf(record({ data: { title: 'ДДС', serviceKey: 'vat_monthly' } }), 'bg').subtitle,
    ).toBe('Месечно ДДС обслужване');
    // the kind of client is said in words; a kind without words is left out, never shown as a code
    const kindOf = (kind: string) => rowOf(record({ data: { name: 'Алфа', kind } }), 'bg').subtitle;
    expect(kindOf('company')).toBe('дружество');
    expect(kindOf('family')).toBe('семейство');
    expect(kindOf('a_new_kind')).toBeUndefined();
    expect(titleOf(record({ data: { subject: 'Question', fromAddress: 'a@example.test' } }))).toBe(
      'Question',
    );
    expect(titleOf(record({ data: {} }))).toHaveLength(8);
  });

  it('a job the system titled with codes is named after its service, a title a person wrote stays', () => {
    const made = { title: 'vat_monthly 2026-12', serviceKey: 'vat_monthly', period: '2026-12' };
    const row = rowOf(record({ data: made }), 'bg');
    expect(row.title).toBe('Месечно ДДС обслужване · 2026-12');
    expect(row.subtitle).toBeUndefined();
    expect(titleOf(record({ data: made }), 'en')).toBe('Monthly VAT · 2026-12');
    expect(titleOf(record({ data: { ...made, title: 'ДДС декември' } }), 'bg')).toBe(
      'ДДС декември',
    );
    // a service of the firm's own has no name here
    const own = { title: 'own_service', serviceKey: 'own_service' };
    expect(titleOf(record({ data: own }), 'bg')).toBe('own_service');
  });

  it('known types have their own fields; others list their scalar data read-only without ids', () => {
    const job = record();
    expect(fieldsFor('jobs', job).map((f) => f.key)).toContain('due');
    const other = record({ data: { number: 'INV-1', clientId: 'x', total: 5, nested: { a: 1 } } });
    expect(fieldsFor('invoices', other).map((f) => [f.key, f.readOnly])).toEqual([
      ['number', true],
      ['total', true],
    ]);
    expect(openableType('jobs')).toBe('jobs');
    expect(openableType('facts')).toBeUndefined();
  });

  it('the client overview lists group first; facts cannot be opened; a failed list is partial', () => {
    const sections = overviewSections(
      screen(
        [{ key: 'group', count: 1, items: [record({ data: { name: 'Sample Family' } })] }],
        ['invoices'],
      ),
    );
    expect(sections.map((s) => s.key)).toEqual([
      'group',
      'entities',
      'people',
      'facts',
      'jobs',
      'requests',
      'invoices',
    ]);
    expect(sections.find((s) => s.key === 'facts')?.type).toBeUndefined();
    expect(sections.find((s) => s.key === 'people')?.type).toBe('contacts');
    expect(sections.find((s) => s.key === 'invoices')?.partial).toBe(true);
  });

  it('the settings summary is for those who hold firm.manage', () => {
    expect(canSeeSettings(me())).toBe(false);
    expect(canSeeSettings(me({ permissions: ['firm.manage'] }))).toBe(true);
  });
});

function setup() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response('{"id":"r1"}', { status: 200 });
  }) as unknown as typeof fetch;
  const api = new HttpFirmApi(new Api({ baseUrl: 'http://bff.test', fetchImpl }), () => 'en');
  return { api, calls };
}

const header = (init: RequestInit, name: string) => (init.headers as Record<string, string>)[name];

describe('HttpFirmApi', () => {
  it('reads with the language of the labels and the cursor and query of a list', async () => {
    const { api, calls } = setup();
    await api.list('clients', { q: 'Sam ple', cursor: 'c1', limit: 30 });
    await api.planner('2026-W50');
    expect(calls[0]?.url).toBe('http://bff.test/api/firm/v1/clients?q=Sam+ple&cursor=c1&limit=30');
    expect(header(calls[0]!.init, 'accept-language')).toBe('en');
    expect(calls[1]?.url).toBe('http://bff.test/api/firm/v1/planner?week=2026-W50');
  });

  it('edits with a merge patch and If-Match, transitions with If-Match', async () => {
    const { api, calls } = setup();
    await api.edit('jobs', 'j1', { title: 'New' }, 4);
    await api.transition('triage-items', 't1', 7, { to: 'done' });
    await api.remove('jobs', 'j1', 5);
    expect(calls[0]?.init.method).toBe('PATCH');
    expect(header(calls[0]!.init, 'content-type')).toBe('application/merge-patch+json');
    expect(header(calls[0]!.init, 'if-match')).toBe('"4"');
    expect(calls[1]?.url).toBe('http://bff.test/api/firm/v1/triage-items/t1/transitions');
    expect(header(calls[1]!.init, 'if-match')).toBe('"7"');
    expect(calls[2]?.init.method).toBe('DELETE');
  });

  it('outcomeOf turns a refusal into a problem and lets other errors through', async () => {
    expect(await outcomeOf(async () => 1)).toEqual({ ok: true });
    expect(
      await outcomeOf(async () => {
        throw new ApiError(409, 'record_changed');
      }),
    ).toEqual({ ok: false, problem: { status: 409, code: 'record_changed' } });
    await expect(
      outcomeOf(async () => {
        throw new Error('bug');
      }),
    ).rejects.toThrow('bug');
  });
});

const logRow = (id: string, who: string, actorId: string, extra: Record<string, unknown>) => ({
  id,
  who,
  actorId,
  service: 'work-service',
  resourceType: 'job',
  time: '2026-12-01T10:00:00Z',
  permission: 'job.read',
  allowed: true,
  clientId: null,
  ...extra,
});
const logRows = [
  logRow('a', 'member', 'm1', {}),
  logRow('b', 'member', 'm2', {
    permission: 'invoice.read',
    allowed: false,
    time: '2026-12-10T22:30:00Z',
  }),
  logRow('c', 'staff', 'm1', { time: '2026-12-11T10:00:00Z' }),
] as AccessRow[];
const idsOf = (f: Partial<typeof NO_ACCESS_FILTER>) =>
  filterAccessRows(logRows, { ...NO_ACCESS_FILTER, ...f }).map((r) => r.id);

const filterFor = (f: Partial<typeof NO_ACCESS_FILTER>) =>
  serverFilters({ ...NO_ACCESS_FILTER, ...f });

describe('access log filter (AF04)', () => {
  it('narrows by each filter, and a half-typed date filters nothing', () => {
    expect(idsOf({})).toEqual(['a', 'b', 'c']);
    expect(idsOf({ member: 'm1' })).toEqual(['a']);
    expect(idsOf({ action: 'job.read' })).toEqual(['a', 'c']);
    expect(idsOf({ result: 'denied' })).toEqual(['b']);
    expect(idsOf({ from: '2026-12-05', to: '2026-12-10' })).toEqual([]);
    // 22:30 UTC on the 10th is already the 11th in Sofia (UTC+2)
    expect(idsOf({ from: '2026-12-11' })).toEqual(['b', 'c']);
    expect(idsOf({ from: '2026-12' })).toEqual(['a', 'b', 'c']);
    expect(memberIdsIn(logRows)).toEqual(['m1', 'm2']);
    expect(actionsIn(logRows)).toEqual(['invoice.read', 'job.read']);
    expect(isDay('2026-02-30')).toBe(false);
  });

  it('AF04: the same filters for the service, days as instants of the firm day (Europe/Sofia)', () => {
    expect(filterFor({})).toBeUndefined();
    expect(filterFor({ member: 'm1', action: 'job.read', result: 'allowed' })).toEqual({
      actorId: 'm1',
      permission: 'job.read',
      result: 'allow',
    });
    expect(filterFor({ result: 'denied' })).toEqual({ result: 'deny' });
    // winter: UTC+2; the "to" day is included, so the range ends where the next day starts
    expect(filterFor({ from: '2026-12-01', to: '2026-12-02' })).toEqual({
      from: '2026-11-30T22:00:00.000Z',
      to: '2026-12-02T22:00:00.000Z',
    });
    // summer: UTC+3
    expect(firmDayStart('2026-07-01')).toBe('2026-06-30T21:00:00.000Z');
    // a half-typed date or a range given backwards is not sent
    expect(filterFor({ from: '2026-12' })).toBeUndefined();
    expect(filterFor({ from: '2026-12-05', to: '2026-12-04' })).toBeUndefined();
  });
});
