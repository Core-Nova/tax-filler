// @vitest-environment jsdom
import type { RecordEnvelope, RecordType } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi, ListParams } from '../src/features/firm/api/firmApi';
import { AutomationSettings } from '../src/features/firm/components/AutomationSettings';
import { MyTasksCard } from '../src/features/firm/components/MyTasksCard';
import { SearchHost } from '../src/features/firm/components/SearchHost';
import {
  EMPTY_RULE,
  formOfRule,
  ruleBody,
  ruleProblem,
  toggleOf,
} from '../src/features/firm/model/automations';
import { commandEntries } from '../src/features/firm/model/palette';
import {
  canCreate,
  emptyJob,
  emptyTask,
  jobBody,
  jobProblem,
  openTasks,
  taskBody,
  taskProblem,
} from '../src/features/firm/model/quickCreate';
import { ApiError } from '../src/api/client';
import { copy } from '../src/i18n/copy';
import { quickCreateMessages } from '../src/i18n/quickCreateMessages';
import { MEMBER, fakeApi, me, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

const label = (key: string) => copy('en', key);
const status = (key: string) => ({ key, label: key, tone: 'info' as const });
const CLIENT = '00000000-0000-4000-8000-00000000c001';
const ENTITY = '00000000-0000-4000-8000-00000000e001';

const rule = (over: Partial<RecordEnvelope> = {}, data: Record<string, unknown> = {}) =>
  record({
    type: 'automation',
    status: status('on'),
    actions: [{ key: 'pause', kind: 'transition', to: 'off', label: 'Pause' }],
    data: {
      name: 'Tell the team',
      trigger: { event: 'job.status_changed', afterDays: 2 },
      conditions: [{ field: 'to', op: 'eq', value: 'filed' }],
      action: {
        command: 'notify.requested',
        params: { eventKey: 'work.automation', recipients: 'job_members' },
      },
      ...data,
    },
    ...over,
  });

/** A list fake by record type; every other call fails. */
function listing(lists: Partial<Record<RecordType, RecordEnvelope[]>>) {
  return vi.fn((type: RecordType, _p?: ListParams) =>
    Promise.resolve({
      items: lists[type] ?? [],
      nextCursor: null,
    }),
  );
}

const PARTNER = [
  'firm.read',
  'job.read',
  'job.write',
  'client.read',
  'client.write',
  'proposal.write',
  'automation.manage',
  'firm.manage',
];
const partner = me({ permissions: PARTNER });
const reader = me({ permissions: ['firm.read', 'job.read', 'client.read'] });

beforeEach(() => router.push.mockReset());
afterEach(() => vi.restoreAllMocks());

/** The action the editor sends back for a rule that names [eventKey]. */
function savedAction(eventKey: string) {
  const params = { eventKey, recipients: 'job_members' };
  const stored = rule({}, { action: { command: 'notify.requested', params } });
  return ruleBody(formOfRule(stored), true).action;
}

describe('automation rules (model)', () => {
  it('checks the name, the days, the condition and the command parameters', () => {
    const ok = { ...EMPTY_RULE, name: 'Remind' };
    expect(ruleProblem(ok)).toBeNull();
    expect(ruleProblem(EMPTY_RULE)).toBe('name');
    expect(ruleProblem({ ...ok, afterDays: '400' })).toBe('afterDays');
    expect(ruleProblem({ ...ok, conditionField: 'to' })).toBe('condition');
    expect(ruleProblem({ ...ok, conditionField: 'bad field', conditionValue: 'x' })).toBe(
      'condition',
    );
    const template = { ...ok, command: 'work.create_from_template' as const };
    expect(ruleProblem(template)).toBe('serviceKey');
    expect(ruleProblem({ ...template, serviceKey: 'vat', period: '2026-13' })).toBe('period');
    expect(ruleProblem({ ...template, serviceKey: 'vat', period: '2026-Q4' })).toBeNull();
    expect(ruleProblem({ ...ok, repeatEveryDays: '0' })).toBe('repeat');
  });

  it('builds AutomationData: empty fields left out on create, cleared with null on edit', () => {
    const form = {
      ...EMPTY_RULE,
      name: ' Remind ',
      conditionField: 'to',
      conditionValue: 'filed',
      recipients: 'client_contacts',
      right: 'upload',
    };
    expect(ruleBody(form)).toEqual({
      name: 'Remind',
      trigger: { event: 'job.status_changed' },
      conditions: [{ field: 'to', op: 'eq', value: 'filed' }],
      action: {
        command: 'notify.requested',
        params: { recipients: 'client_contacts', right: 'upload' },
      },
    });
    const edit = ruleBody({ ...form, afterDays: '3' }, true);
    expect(edit.trigger).toEqual({ event: 'job.status_changed', afterDays: 3 });
    expect(edit.repeatEveryDays).toBeNull();
  });

  it('leaves the notice to the service, and keeps one that was set outside the editor', () => {
    expect(savedAction('work.automation')).toEqual({
      command: 'notify.requested',
      params: { recipients: 'job_members' },
    });
    expect(savedAction('work.budget.warning')).toEqual({
      command: 'notify.requested',
      params: { eventKey: 'work.budget.warning', recipients: 'job_members' },
    });
  });

  it('reads a rule back into the form and keeps the conditions it cannot show', () => {
    const r = rule(
      {},
      {
        conditions: [
          { field: 'to', op: 'eq', value: 'filed' },
          { field: 'days', op: 'gte', value: 3 },
        ],
        repeatEveryDays: 7,
      },
    );
    const form = formOfRule(r);
    expect(form).toMatchObject({ name: 'Tell the team', afterDays: '2', conditionField: 'to' });
    expect(form.otherConditions).toEqual([{ field: 'days', op: 'gte', value: 3 }]);
    expect(ruleBody(form, true).conditions).toHaveLength(2);
    expect(toggleOf(r)?.key).toBe('pause');
    expect(toggleOf(rule({ actions: [] }))).toBeUndefined();
  });
});

describe('create flows (model)', () => {
  it('tasks: a title is needed, the due date is a day; no client is firm work', () => {
    const start = emptyTask(MEMBER);
    expect(taskProblem(start)).toBe('title');
    expect(taskProblem({ ...start, title: 'Call', due: '15.01' })).toBe('due');
    expect(taskBody({ ...start, title: ' Call ', due: '2027-01-15' })).toEqual({
      title: 'Call',
      source: 'manual',
      priority: 'normal',
      assigneeId: MEMBER,
      due: '2027-01-15',
    });
  });

  it('jobs: client, company, service and title are needed; the period has the service shape', () => {
    const start = emptyJob(MEMBER);
    expect(jobProblem(start)).toBe('client');
    const full = { ...start, clientId: CLIENT, entityId: ENTITY, serviceKey: 'vat', title: 'VAT' };
    expect(jobProblem({ ...full, period: 'December' })).toBe('period');
    expect(jobProblem(full)).toBeNull();
    expect(jobBody({ ...full, period: '2026-12' })).toMatchObject({
      clientId: CLIENT,
      entityId: ENTITY,
      serviceKey: 'vat',
      period: '2026-12',
      preparerId: MEMBER,
    });
  });

  it('my tasks: open and started only, due first', () => {
    const later = record({ type: 'task', status: status('open'), data: { due: '2027-02-01' } });
    const sooner = record({
      type: 'task',
      status: status('in_progress'),
      data: { due: '2027-01-01' },
    });
    const none = record({ type: 'task', status: status('open'), data: {} });
    const done = record({ type: 'task', status: status('done'), data: { due: '2026-01-01' } });
    expect(openTasks([none, done, later, sooner])).toEqual([sooner, later, none]);
  });

  it('the roles decide which flows a member may start', () => {
    expect(canCreate(partner, 'task')).toBe(true);
    expect(canCreate(reader, 'task')).toBe(false);
    expect(canCreate(reader, 'proposal')).toBe(false);
    expect(canCreate(me({ permissions: undefined }), 'job')).toBe(true);
  });

  it('palette: New … commands open create dialogs, only for the roles that allow them', () => {
    const entries = commandEntries(partner, label);
    const task = entries.find((e) => e.id === 'command:newTask');
    expect(task?.action).toEqual({ kind: 'create', flow: 'task' });
    expect(entries.find((e) => e.id === 'command:newJob')?.action).toEqual({
      kind: 'create',
      flow: 'job',
    });
    const ids = commandEntries(reader, label).map((e) => e.id);
    expect(ids).not.toContain('command:newTask');
    expect(ids).not.toContain('command:newJob');
    expect(ids).not.toContain('command:newProposal');
  });

  it('has every text in Bulgarian and English', () => {
    expect(Object.keys(quickCreateMessages.bg).sort((a, b) => a.localeCompare(b))).toEqual(
      Object.keys(quickCreateMessages.en).sort((a, b) => a.localeCompare(b)),
    );
  });
});

describe('Settings → Automations', () => {
  it('lists the rules as when … then, and the switch pauses a rule', async () => {
    const r = rule();
    const transition = vi.fn((..._a: unknown[]) => Promise.resolve(r));
    renderFirm(
      <AutomationSettings />,
      fakeApi({ list: listing({ automations: [r] }), transition }),
      partner,
    );
    await waitFor(() => dom.getByTestId(`rule-${r.id}`));
    expect(dom.getByTestId(`rule-${r.id}`).textContent).toContain(
      'Задача смени статуса си, след 2 дни, само ако to = filed',
    );
    const toggle = dom.getByTestId(`rule-toggle-${r.id}`);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    await waitFor(() => {
      expect(transition).toHaveBeenCalledWith('automations', r.id, r.version, { to: 'off' });
    });
  });

  it('creates a rule from the form, and refuses an empty name first', async () => {
    const create = vi.fn((..._a: unknown[]) => Promise.resolve(rule()));
    renderFirm(<AutomationSettings />, fakeApi({ list: listing({}), create }), partner);
    await waitFor(() => dom.getByTestId('automations-empty'));
    fireEvent.click(dom.getByTestId('rule-new'));
    fireEvent.click(dom.getByTestId('rule-save'));
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(dom.getByTestId('rule-name'), { target: { value: 'Ask for papers' } });
    fireEvent.click(dom.getByTestId('rule-event-request.sent'));
    fireEvent.change(dom.getByTestId('rule-after'), { target: { value: '3' } });
    fireEvent.click(dom.getByTestId('rule-save'));
    await waitFor(() => {
      expect(create).toHaveBeenCalled();
    });
    expect(create).toHaveBeenCalledWith('automations', {
      name: 'Ask for papers',
      trigger: { event: 'request.sent', afterDays: 3 },
      conditions: [],
      action: {
        command: 'notify.requested',
        params: { recipients: 'job_members' },
      },
    });
    await waitFor(() => {
      expect(dom.queryByTestId('rule-form')).toBeNull();
    });
  });

  it('edits a rule with its version and deletes one after a confirmation', async () => {
    const r = rule();
    const edit = vi.fn((..._a: unknown[]) => Promise.resolve(r));
    const remove = vi.fn((..._a: unknown[]) => Promise.resolve());
    renderFirm(
      <AutomationSettings />,
      fakeApi({ list: listing({ automations: [r] }), edit, remove }),
      partner,
    );
    await waitFor(() => dom.getByTestId(`rule-edit-${r.id}`));
    fireEvent.click(dom.getByTestId(`rule-edit-${r.id}`));
    expect(dom.getByTestId<HTMLInputElement>('rule-name').value).toBe('Tell the team');
    fireEvent.change(dom.getByTestId('rule-name'), { target: { value: 'Tell everyone' } });
    fireEvent.click(dom.getByTestId('rule-save'));
    await waitFor(() => {
      expect(edit).toHaveBeenCalled();
    });
    expect(edit.mock.calls[0]).toEqual([
      'automations',
      r.id,
      expect.objectContaining({ name: 'Tell everyone', repeatEveryDays: null }),
      r.version,
    ]);
    fireEvent.click(dom.getByTestId(`rule-delete-${r.id}`));
    fireEvent.click(dom.getByTestId(`confirm-rule-delete-${r.id}-yes`));
    await waitFor(() => {
      expect(remove).toHaveBeenCalledWith('automations', r.id, r.version);
    });
  });

  it('reads nothing and offers no editor to a member who may not manage rules', () => {
    const list = listing({});
    renderFirm(<AutomationSettings />, fakeApi({ list }), me({ permissions: ['firm.manage'] }));
    expect(dom.getByTestId('automations-not-allowed')).toBeTruthy();
    expect(list).not.toHaveBeenCalled();
    expect(dom.queryByTestId('rule-new')).toBeNull();
  });
});

describe('Today → My tasks', () => {
  it('reads my tasks by member and offers New task to those who may create one', async () => {
    const task = record({
      type: 'task',
      status: status('open'),
      data: { title: 'Call the bank', due: '2020-01-01' },
    });
    const list = listing({ tasks: [task] });
    const onNewTask = vi.fn();
    renderFirm(
      <MyTasksCard onOpen={() => undefined} onNewTask={onNewTask} />,
      fakeApi({ list }),
      partner,
    );
    await waitFor(() => dom.getByText('Call the bank'));
    expect(list).toHaveBeenCalledWith('tasks', { assignee: MEMBER, limit: 100 });
    expect(dom.getByTestId(`my-tasks-warn-${task.id}`)).toBeTruthy();
    fireEvent.click(dom.getByTestId('my-tasks-new'));
    expect(onNewTask).toHaveBeenCalled();
  });

  it('has no New task button without job.write', async () => {
    renderFirm(
      <MyTasksCard onOpen={() => undefined} onNewTask={() => undefined} />,
      fakeApi({ list: listing({}) }),
      reader,
    );
    await waitFor(() => dom.getByTestId('my-tasks-empty'));
    expect(dom.queryByTestId('my-tasks-new')).toBeNull();
  });
});

/** Renders the palette host for a partner and opens it with Ctrl K. */
function openPalette(api: FirmApi) {
  renderFirm(
    <SearchHost>
      <div />
    </SearchHost>,
    api,
    partner,
  );
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
}

describe('palette create dialogs', () => {
  it('New task opens its dialog over the page, creates the task and closes', async () => {
    const create = vi.fn((..._a: unknown[]) => Promise.resolve(record({ type: 'task' })));
    openPalette(fakeApi({ list: listing({}), create }));
    await waitFor(() => dom.getByTestId('palette-command-newTask'));
    fireEvent.click(dom.getByTestId('palette-command-newTask'));
    await waitFor(() => dom.getByTestId('create-dialog'));
    expect(dom.queryByTestId('search-overlay')).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.change(dom.getByTestId('task-title'), { target: { value: 'Send the reminder' } });
    fireEvent.click(dom.getByTestId('task-priority-urgent'));
    fireEvent.click(dom.getByTestId('task-create'));
    await waitFor(() => {
      expect(create).toHaveBeenCalled();
    });
    expect(create).toHaveBeenCalledWith('tasks', {
      title: 'Send the reminder',
      source: 'manual',
      priority: 'urgent',
      assigneeId: MEMBER,
    });
    await waitFor(() => {
      expect(dom.queryByTestId('create-dialog')).toBeNull();
    });
  });

  it('New job asks for the client, company and kind of work, and keeps the form on a refusal', async () => {
    const client = record({ type: 'client', id: CLIENT, data: { name: 'Sample group' } });
    const entity = record({ type: 'entity', id: ENTITY, data: { name: 'Sample EOOD' } });
    const service = record({
      type: 'service',
      status: status('live'),
      data: { key: 'vat', name: 'VAT' },
    });
    const list = listing({ clients: [client], entities: [entity], services: [service] });
    const create = vi.fn((..._a: unknown[]) =>
      Promise.reject(new ApiError(403, 'permission_missing')),
    );
    openPalette(fakeApi({ list, create }));
    await waitFor(() => dom.getByTestId('palette-command-newJob'));
    fireEvent.click(dom.getByTestId('palette-command-newJob'));
    await waitFor(() => dom.getByTestId(`job-client-${CLIENT}`));
    fireEvent.click(dom.getByTestId('job-create'));
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(dom.getByTestId(`job-client-${CLIENT}`));
    await waitFor(() => dom.getByTestId(`job-entity-${ENTITY}`));
    fireEvent.click(dom.getByTestId(`job-entity-${ENTITY}`));
    fireEvent.click(dom.getByTestId('job-service-vat'));
    fireEvent.change(dom.getByTestId('job-title'), { target: { value: 'December VAT' } });
    fireEvent.click(dom.getByTestId('job-create'));
    await waitFor(() => {
      expect(create).toHaveBeenCalled();
    });
    expect(create.mock.calls[0]?.[0]).toBe('jobs');
    await waitFor(() => dom.getByTestId('create-notice'));
    expect(dom.getByTestId('create-dialog')).toBeTruthy();
  });

  it('Esc and Close leave the dialog without creating anything', async () => {
    const create = vi.fn();
    openPalette(fakeApi({ list: listing({}), create }));
    await waitFor(() => dom.getByTestId('palette-command-newClient'));
    fireEvent.click(dom.getByTestId('palette-command-newClient'));
    await waitFor(() => dom.getByTestId('lead-form'));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(dom.queryByTestId('create-dialog')).toBeNull();
    });
    expect(create).not.toHaveBeenCalled();
  });
});
