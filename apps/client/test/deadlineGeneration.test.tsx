// @vitest-environment jsdom
import type { ConditionalDeadline, DeadlineGeneration, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { DeadlineGenerationCard } from '../src/features/firm/components/DeadlineGenerationCard';
import {
  type Condition,
  byClient,
  conditionLine,
  deadlineBody,
  notApplicableIds,
} from '../src/features/firm/model/conditionalDeadlines';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { copy } from '../src/i18n/copy';
import { Refusal, fakeBff, renderFirmOverBff } from './firmBff';
import { fakeApi, me, record } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
}));

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const ENTITY = '00000000-0000-4000-8000-0000000000e1';
const DECIDE = 'PUT /api/firm/v1/deadlines/decisions';
const RUN = 'POST /api/firm/v1/deadlines/generate?year=2026';
const manager = me({ permissions: ['firm.read', 'job.read', 'job.write', 'firm.manage'] });
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const bg = (key: string, values?: Record<string, string>) => copy('bg', key, values);
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });

const condition = (over: Partial<Condition> = {}): Condition => ({
  fact: 'dividend_decided',
  op: 'eq',
  value: 'true',
  type: 'boolean',
  title: { bg: 'Взето решение за дивидент', en: 'Dividend decided' },
  perPeriod: true,
  ...over,
});

const entry = (over: Partial<ConditionalDeadline> = {}): ConditionalDeadline => ({
  entityId: ENTITY,
  clientId: CLIENT,
  ruleKey: 'dividend_tax',
  title: { bg: 'Декларация за дивидент', en: 'Dividend return' },
  conditions: [condition()],
  optional: false,
  once: false,
  periods: [
    { period: '2026-Q1', due: '2026-04-30' },
    { period: '2026-Q2', due: '2026-07-31' },
  ],
  notApplicable: false,
  ...over,
});

const single = entry({
  ruleKey: 'first_return',
  title: null,
  conditions: [],
  once: true,
  periods: [{ due: '2026-06-30' }],
});

const generation = (over: Partial<DeadlineGeneration> = {}): DeadlineGeneration => ({
  year: 2026,
  created: 3,
  existing: 1,
  currency: 'EUR',
  conditional: [entry(), single],
  ...over,
});

const line = (over: Partial<Condition>, currency: string | null = 'EUR') => {
  const found = conditionLine(condition(over), currency, 'bg', (key) => bg(key));
  return bg(found.key, found.values);
};

const apiWith = (create: (...args: unknown[]) => Promise<RecordEnvelope>) => {
  const records: Record<string, RecordEnvelope[]> = {
    clients: [record({ id: CLIENT, type: 'client', data: { name: 'Примерен клиент' } })],
    entities: [record({ id: ENTITY, type: 'entity', data: { name: 'Примерна фирма' } })],
  };
  return fakeApi({
    list: vi.fn((kind: string) => Promise.resolve(page(records[kind] ?? []))),
    create,
  });
};

const Q1 = `${ENTITY}|dividend_tax`;
const ONCE = `${ENTITY}|first_return`;

beforeEach(() => {
  vi.useRealTimers();
  setFlagOverride('firm.deadline_generation', true);
});
afterEach(() => {
  setFlagOverride('firm.deadline_generation', undefined);
  vi.unstubAllGlobals();
});

describe('conditions in words (TX15)', () => {
  it('says yes-or-no facts, amounts with the currency of the pack and kinds of entity', () => {
    expect(line({})).toBe('Взето решение за дивидент: да');
    expect(line({ op: 'ne' })).toBe('Взето решение за дивидент: не');
    const money = { type: 'money' as const, title: { bg: 'Каса', en: 'Cash' }, value: '25564.59' };
    expect(line({ ...money, op: 'gt' })).toMatch(/^Каса: над 25\s564,59\s€$/);
    expect(line({ ...money, op: 'lte' })).toMatch(/^Каса: до 25\s564,59\s€ включително$/);
    const kind = { type: 'entity_kind' as const, title: { bg: 'Вид', en: 'Kind' } };
    expect(line({ ...kind, value: 'sole_trader' })).toBe('Вид е едноличен търговец');
  });

  it('never shows a raw key: what the calendar does not name is said as such', () => {
    const unknown = bg('firm.cond.unknown');
    expect(line({ title: null })).toBe(unknown);
    expect(line({ op: 'like' })).toBe(unknown);
    expect(line({ type: 'entity_kind', value: 'new_kind' })).toBe(unknown);
  });
});

describe('what is left to decide (TX15)', () => {
  it('groups by client without the hidden entries and the periods added', () => {
    const all = byClient(generation(), new Set(), new Set());
    expect(all.map((g) => [g.clientId, g.entries.length])).toEqual([[CLIENT, 2]]);
    const less = byClient(generation(), new Set([ONCE]), new Set([`${Q1}|2026-Q1`]));
    expect(less[0]?.entries[0]?.periods.map((p) => p.period)).toEqual(['2026-Q2']);
    expect(byClient(generation({ conditional: [single] }), new Set([ONCE]), new Set())).toEqual([]);
  });

  it('takes what the service keeps, corrected by what was decided since', () => {
    const kept = generation({ conditional: [entry({ notApplicable: true }), single] });
    expect([...notApplicableIds(kept, new Map())]).toEqual([Q1]);
    const since = new Map([
      [Q1, false],
      [ONCE, true],
    ]);
    expect([...notApplicableIds(kept, since)]).toEqual([ONCE]);
  });

  it('makes an ordinary deadline with the date of the rule pack', () => {
    expect(deadlineBody(entry(), { period: '2026-Q1', due: '2026-04-30' }, 2026, 'Име')).toEqual({
      entityId: ENTITY,
      clientId: CLIENT,
      ruleKey: 'dividend_tax',
      year: 2026,
      period: '2026-Q1',
      title: 'Име · 2026-Q1',
      due: '2026-04-30',
    });
    expect(deadlineBody(single, { due: '2026-06-30' }, 2026, 'Име')).not.toHaveProperty('period');
  });
});

describe('the yearly deadlines on the page (TX15)', () => {
  it('runs, explains the open ones, adds the chosen period and keeps the other', async () => {
    fakeBff({ [RUN]: generation() });
    const create = vi.fn(() => Promise.resolve(record({ type: 'deadline' })));
    const api = apiWith(create);
    const changed = vi.fn();
    renderFirmOverBff(<DeadlineGenerationCard year={2026} onChanged={changed} />, api, manager);
    click('cond-run');
    expect((await dom.findByTestId('cond-result')).textContent).toBe(
      bg('firm.cond.result', { created: '3', existing: '1' }),
    );
    const row = dom.getByTestId(`cond-${Q1}`);
    await waitFor(() => {
      expect(row.textContent).toContain('Примерна фирма');
    });
    expect(row.textContent).toContain('Взето решение за дивидент: да');
    expect(dom.getByTestId(`cond-client-${CLIENT}`).textContent).toContain('Примерен клиент');
    expect(dom.getByTestId(`cond-${ONCE}`).textContent).toContain(bg('firm.cond.untitled'));
    expect(dom.getByTestId(`cond-${ONCE}`).textContent).not.toContain('first_return');
    expect(dom.getByTestId(`cond-add-${Q1}`).getAttribute('aria-disabled')).toBe('true');
    click(`cond-period-${Q1}-2026-Q1`);
    click(`cond-add-${Q1}`);
    expect((await dom.findByTestId('cond-added')).textContent).toBe(
      bg('firm.cond.added', { count: '1' }),
    );
    expect(create).toHaveBeenCalledWith(
      'deadlines',
      expect.objectContaining({ period: '2026-Q1', due: '2026-04-30' }),
    );
    expect(dom.getByTestId(`cond-${Q1}`).textContent).toContain('31.07.2026');
    expect(changed).toHaveBeenCalled();
  });

  it('keeps that an entry does not apply, and takes it back', async () => {
    const answers: Record<string, unknown> = {
      [RUN]: generation({ conditional: [single, entry({ notApplicable: true })] }),
      [DECIDE]: new Refusal(503, 'audit_unavailable'),
    };
    const calls = fakeBff(answers);
    const create = vi.fn(() => Promise.resolve(record()));
    const api = apiWith(create);
    renderFirmOverBff(<DeadlineGenerationCard year={2026} onChanged={vi.fn()} />, api, manager);
    click('cond-run');
    await dom.findByTestId(`cond-${ONCE}`);
    expect(dom.queryByTestId(`cond-${Q1}`)).toBeNull();
    click(`cond-hide-${ONCE}`);
    expect(await dom.findByTestId('cond-decide-failed')).toBeTruthy();
    expect(dom.getByTestId(`cond-${ONCE}`)).toBeTruthy();
    answers[DECIDE] = {};
    click(`cond-hide-${ONCE}`);
    await waitFor(() => {
      expect(dom.queryByTestId(`cond-${ONCE}`)).toBeNull();
    });
    const sent = calls.filter((c) => `${c.method} ${c.path}` === DECIDE);
    expect(sent.at(-1)?.body).toEqual({
      entityId: ENTITY,
      ruleKey: 'first_return',
      year: 2026,
      notApplicable: true,
    });
    expect(create).not.toHaveBeenCalled();
    click('cond-show-hidden');
    click(`cond-back-${Q1}`);
    expect(await dom.findByTestId(`cond-${Q1}`)).toBeTruthy();
    expect(dom.queryByTestId(`cond-back-${Q1}`)).toBeNull();
    expect(dom.getByTestId(`cond-back-${ONCE}`)).toBeTruthy();
  });

  it('counts a deadline somebody else added as added and keeps the ones refused', async () => {
    fakeBff({ [RUN]: generation({ conditional: [single, entry()] }) });
    const answers = [new ApiError(409, 'duplicate'), new ApiError(403, 'permission_missing')];
    const api = apiWith(() => Promise.reject(answers.shift() ?? new ApiError(500, 'x')));
    renderFirmOverBff(<DeadlineGenerationCard year={2026} onChanged={vi.fn()} />, api, manager);
    click('cond-run');
    await dom.findByTestId(`cond-${ONCE}`);
    click(`cond-add-${ONCE}`);
    await waitFor(() => {
      expect(dom.queryByTestId(`cond-${ONCE}`)).toBeNull();
    });
    click(`cond-period-${Q1}-2026-Q2`);
    await waitFor(() => {
      expect(dom.getByTestId(`cond-add-${Q1}`).getAttribute('aria-disabled')).not.toBe('true');
    });
    click(`cond-add-${Q1}`);
    expect((await dom.findByTestId('cond-add-failed')).textContent).toBe(bg('firm.cond.addFailed'));
    expect(dom.getByTestId(`cond-${Q1}`)).toBeTruthy();
  });

  it('says when it is off for the firm, and is not there without the right or the flag', async () => {
    const answers: Record<string, unknown> = { [RUN]: new Refusal(404, 'not_found') };
    fakeBff(answers);
    const api = apiWith(() => Promise.resolve(record()));
    const card = <DeadlineGenerationCard year={2026} onChanged={vi.fn()} />;
    const first = renderFirmOverBff(card, api, manager);
    click('cond-run');
    expect((await dom.findByTestId('cond-error')).textContent).toBe(bg('firm.cond.off'));
    first.unmount();
    const second = renderFirmOverBff(card, api, me());
    expect(dom.queryByTestId('cond-run')).toBeNull();
    second.unmount();
    setFlagOverride('firm.deadline_generation', false);
    renderFirmOverBff(card, api, manager);
    expect(dom.queryByTestId('cond-run')).toBeNull();
  });
});
