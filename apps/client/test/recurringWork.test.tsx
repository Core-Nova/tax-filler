// @vitest-environment jsdom
import type { PenaltyRule, RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { RecurringWorkScreen } from '../src/features/firm/components/RecurringWorkScreen';
import {
  EMPTY_FORM,
  formOf,
  ruleChoices,
  templateBody,
  templateProblem,
  templateRow,
} from '../src/features/firm/model/recurring';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
}));

beforeEach(() => vi.useRealTimers());

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const manager = me({ permissions: ['firm.read', 'job.read', 'firm.manage'] });

const rule = (ruleKey: string, period: string, bg: string): PenaltyRule =>
  ({
    ruleKey,
    title: { bg, en: ruleKey },
    period,
    due: '2026-02-14',
    legalRef: 'example',
    verify: true,
    penalty: null,
  }) as unknown as PenaltyRule;

const RULES = [
  rule('vat_return_monthly', '2026-01', 'Справка-декларация по ЗДДС'),
  rule('vat_return_monthly', '2026-02', 'Справка-декларация по ЗДДС'),
  rule('advance_tax_quarterly', '2026-Q1', 'Авансов данък'),
  rule('annual_personal_return', '2026', 'Годишна декларация'),
];

const pause = { key: 'pause', kind: 'transition', to: 'paused', label: 'Пауза' } as RecordAction;
const template = record({
  type: 'job_template',
  status: { key: 'active', label: 'Активен', tone: 'success' },
  actions: [pause],
  data: {
    name: 'ДДС месечно',
    serviceKey: 'vat_monthly',
    recurrence: 'monthly',
    dueRule: 'vat_return_monthly',
    leadDays: 45,
    checklist: ['Събери фактурите'],
    tasks: [{ title: 'Подготви справката', dueOffsetDays: -3 }],
  },
});

describe('recurring work model (AF08)', () => {
  it('checks the form in field order and sends exactly one due source', () => {
    expect(templateProblem(EMPTY_FORM)).toBe('name');
    const form = { ...EMPTY_FORM, name: 'VAT', serviceKey: 'vat_monthly' };
    expect(templateProblem(form)).toBe('dueRule');
    expect(templateProblem({ ...form, dueRule: 'vat_return_monthly', leadDays: '0' })).toBe(
      'leadDays',
    );
    expect(templateProblem({ ...form, dueSource: 'days', dueDays: 'x' })).toBe('dueDays');
    expect(templateProblem({ ...form, dueRule: 'r', checklist: 'A\nA' })).toBe('checklist');
    expect(templateProblem({ ...form, dueRule: 'r', tasks: 'Prepare | soon' })).toBe('tasks');
    const body = templateBody({
      ...form,
      dueRule: 'r',
      tasks: 'Prepare | -3\nFile',
      checklist: ' A \n\nB',
    });
    expect(body).toEqual({
      name: 'VAT',
      serviceKey: 'vat_monthly',
      recurrence: 'monthly',
      dueRule: 'r',
      dueDaysAfterPeriod: null,
      leadDays: 45,
      checklist: ['A', 'B'],
      tasks: [{ title: 'Prepare', dueOffsetDays: -3 }, { title: 'File' }],
    });
    expect(templateBody({ ...form, dueSource: 'days', dueDays: '10' })).toMatchObject({
      dueRule: null,
      dueDaysAfterPeriod: 10,
    });
  });

  it('reads a saved template back into the form and a row, and lists the calendar rules of a recurrence once', () => {
    const back = formOf(template);
    expect(back.tasks).toBe('Подготви справката | -3');
    expect(templateProblem(back)).toBeNull();
    expect(templateRow(template)).toMatchObject({
      steps: 1,
      tasks: 1,
      paused: false,
      leadDays: 45,
    });
    expect(ruleChoices(RULES, 'monthly', 'bg')).toEqual([
      { value: 'vat_return_monthly', label: 'Справка-декларация по ЗДДС' },
    ]);
    expect(ruleChoices(RULES, 'quarterly', 'en').map((c) => c.value)).toEqual([
      'advance_tax_quarterly',
    ]);
    expect(ruleChoices(RULES, 'yearly', 'bg').map((c) => c.value)).toEqual([
      'annual_personal_return',
    ]);
  });
});

describe('recurring work screen (AF08)', () => {
  it('lists the templates, makes a new one from a calendar deadline, pauses one and makes the jobs now', async () => {
    const create = vi.fn(async () => template);
    const transition = vi.fn(async () => template);
    const generateRecurring = vi.fn(async () => ({
      asOf: '2026-12-18',
      created: 4,
      existing: 2,
      templates: 1,
      missingRules: ['no_such_rule'],
    }));
    const api = fakeApi({
      list: vi.fn(async () => page([template])),
      penalties: vi.fn(async () => ({ currency: 'EUR', rules: RULES })) as never,
      create,
      transition,
      generateRecurring,
    });
    renderFirm(<RecurringWorkScreen />, api, manager);
    await waitFor(() => dom.getByTestId(`rec-${template.id}`));
    expect(dom.getByTestId(`rec-${template.id}`).textContent).toContain('ДДС месечно');

    click('rec-new');
    click('rec-save');
    await waitFor(() => dom.getByText('Напиши име до 120 знака.'));
    type('rec-name', 'ДДС месечно 2');
    type('rec-service', 'vat_monthly');
    click('rec-save');
    await waitFor(() => dom.getByText('Избери срок от календара.'));
    click('rec-rule-vat_return_monthly');
    type('rec-checklist', 'Събери фактурите');
    click('rec-save');
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith(
      'job-templates',
      expect.objectContaining({ dueRule: 'vat_return_monthly', leadDays: 45 }),
    );

    await waitFor(() => dom.getByTestId('rec-new'));
    click(`move-${template.id}-pause`);
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('job-templates', template.id, 3, { to: 'paused' }),
    );

    click('rec-generate-run');
    await waitFor(() => dom.getByTestId('rec-generate-result'));
    expect(dom.getByTestId('rec-generate-result').textContent).toContain('4');
    expect(dom.getByTestId('rec-generate-missing').textContent).toContain('no_such_rule');
  });

  it('says the work is not turned on when the service answers 404, and a reader gets no editor', async () => {
    const off = fakeApi({
      list: vi.fn(async () => Promise.reject(new ApiError(404, 'not_found'))),
    });
    renderFirm(<RecurringWorkScreen />, off, manager);
    await waitFor(() => dom.getByTestId('rec-off'));

    const reader = fakeApi({ list: vi.fn(async () => page([template])) });
    renderFirm(<RecurringWorkScreen />, reader, me({ permissions: ['firm.read', 'job.read'] }));
    await waitFor(() => dom.getAllByTestId(`rec-${template.id}`));
    expect(dom.queryByTestId('rec-new')).toBeNull();
    expect(dom.queryByTestId('rec-generate')).toBeNull();
  });
});
