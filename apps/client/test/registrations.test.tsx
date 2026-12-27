// @vitest-environment jsdom
import type {
  FirmMe,
  RecordAction,
  RecordEnvelope,
  RegistrationData,
  RegistrationType,
} from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DetailsTab, HistoryTab } from '../src/features/firm/components/RecordSheetTabs';
import {
  ClientRegistrationsCard,
  RegistrationsScreen,
} from '../src/features/firm/components/RegistrationsScreen';
import { recordLinks } from '../src/features/firm/model/more';
import { fieldsFor } from '../src/features/firm/model/recordFields';
import {
  type RegistrationForm,
  documentCount,
  formProblem,
  inputsOf,
  moveProblem,
  moveValues,
  movesOf,
  nextDate,
  registrationBody,
  termLine,
  toggledDocument,
} from '../src/features/firm/model/registrations';
import type { SheetData } from '../src/features/firm/model/sheetData';
import { navGroups } from '../src/features/firm/model/workspaceNav';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { copy } from '../src/i18n/copy';
import { Refusal, fakeBff, renderFirmOverBff } from './firmBff';
import { fakeApi, me, record } from './firmFixtures';

const push = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
}));

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const ENTITY = '00000000-0000-4000-8000-0000000000e1';
const CASE = '00000000-0000-4000-8000-0000000000a1';
const JOB = '00000000-0000-4000-8000-0000000000b1';
const BASE = '/api/firm/v1';
const TYPES = `GET ${BASE}/registration-types`;
const FOLLOW = `POST ${BASE}/registrations/${CASE}/follow-ups`;
const TODAY = '2026-12-10';

const worker = me({ permissions: ['firm.read', 'client.read', 'job.read', 'job.write'] });
const reader = me({ permissions: ['firm.read', 'client.read', 'job.read'] });
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const bg = (key: string, values?: Record<string, string>) => copy('bg', key, values);

const change: RegistrationType = {
  key: 'manager_change',
  group: 'registration',
  name: { bg: 'Смяна на управител', en: 'Change of manager' },
  authority: 'registry_agency',
  form: 'А4',
  serviceKey: 'commercial_register_change',
  newEntity: false,
  event: { bg: 'Дата на решението', en: 'Day of the decision' },
  term: { rule: 'register_change', days: 7, law: 'ЗТРРЮЛНЦ чл. 6, ал. 2', verify: true },
  fee: {
    paper: { amount: '20.00', currency: 'EUR' },
    electronic: { amount: '10.00', currency: 'EUR' },
    verify: true,
  },
  checks: [{ bg: 'Мандатът на управителя', en: 'The term of the manager' }],
  documents: [
    { name: { bg: 'Решение', en: 'Decision' }, notarised: true, optional: false },
    { name: { bg: 'Пълномощно', en: 'Power of attorney' }, notarised: false, optional: true },
  ],
  followUps: [
    {
      key: 'bank',
      name: { bg: 'Нови данни в банката', en: 'New data at the bank' },
      serviceKey: 'x',
    },
    { key: 'kep', name: { bg: 'Нов КЕП', en: 'New signature' }, serviceKey: 'x' },
  ],
};

const formation: RegistrationType = {
  key: 'company_formation',
  group: 'registration',
  name: { bg: 'Учредяване', en: 'Formation' },
  authority: 'registry_agency',
  serviceKey: 'company_formation',
  newEntity: true,
  event: { bg: 'Дата на учредителния акт', en: 'Day of the founding act' },
  checks: [],
  documents: [],
  followUps: change.followUps,
};

const answers = (): Record<string, unknown> => ({
  [TYPES]: { country: 'BG', version: 1, verify: true, types: [change, formation] },
});

const move = (key: string, to: string, input: string[] = []): RecordAction => ({
  key,
  kind: 'transition',
  to,
  input,
  label: `Стъпка ${key}`,
});
const edit: RecordAction = { key: 'edit', kind: 'edit', label: 'Редакция' };

const status = (key: string) => ({ key, label: `Статус ${key}`, tone: 'info' as const });

function registration(
  key: string,
  data: Partial<RegistrationData> = {},
  actions: RecordAction[] = [edit],
): RecordEnvelope {
  return record({
    id: CASE,
    type: 'registration',
    version: 3,
    status: status(key),
    actions,
    data: {
      kind: 'manager_change',
      title: 'Смяна на управител',
      clientId: CLIENT,
      entityId: ENTITY,
      channel: 'electronic',
      documents: [
        { title: 'Решение', notarised: true, optional: false },
        { title: 'Пълномощно', notarised: false, optional: true },
      ],
      ...data,
    },
  });
}

const ok = () => Promise.resolve({ ok: true as const });

function sheet(rec: RecordEnvelope, over: Partial<SheetData> = {}): SheetData {
  return {
    type: 'registrations',
    record: rec,
    fields: fieldsFor('registrations', rec),
    history: [],
    onSave: vi.fn(ok),
    onAction: vi.fn(ok),
    onReload: vi.fn(),
    ...over,
  };
}

const lists = (rows: RecordEnvelope[] = []) => {
  const records: Record<string, RecordEnvelope[]> = {
    registrations: rows,
    clients: [record({ id: CLIENT, type: 'client', data: { name: 'Примерен клиент' } })],
    entities: [record({ id: ENTITY, type: 'entity', data: { name: 'Примерна фирма' } })],
  };
  const list = vi.fn((kind: string) => Promise.resolve(page(records[kind] ?? [])));
  const create = vi.fn(() => Promise.resolve(registration('preparing')));
  return { api: fakeApi({ list, create }), list, create };
};

const renderSheet = (data: SheetData, member: FirmMe = worker) =>
  renderFirmOverBff(<DetailsTab data={data} />, lists().api, member);

const menuKeys = () => navGroups(worker).flatMap((g) => g.items.map((i) => i.key));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T10:00:00Z`) });
  push.mockReset();
  setFlagOverride('firm.registrations', true);
});
afterEach(() => {
  vi.useRealTimers();
  setFlagOverride('firm.registrations', undefined);
  vi.unstubAllGlobals();
});

describe('registrations: the model (TX19)', () => {
  it('orders the moves and knows what each asks for', () => {
    const rec = registration('filed', {}, [
      edit,
      move('withdraw', 'withdrawn', ['comment']),
      move('refuse', 'refused', ['refusedOn', 'comment']),
      move('enter', 'entered', ['enteredOn', 'entryNumber']),
    ]);
    expect(movesOf(rec).map((m) => m.key)).toEqual(['enter', 'refuse', 'withdraw']);
    const file = inputsOf(move('file', 'filed', ['incomingNumber', 'filedOn']));
    expect(moveProblem(file, {}, TODAY)).toEqual({ name: 'incomingNumber', code: 'required' });
    const number = { incomingNumber: 'ВХ-1' };
    expect(moveProblem(file, number, TODAY)).toBeNull();
    expect(moveProblem(file, { ...number, filedOn: 'вчера' }, TODAY)?.code).toBe('day');
    expect(moveProblem(file, { ...number, filedOn: '2026-12-11' }, TODAY)?.code).toBe('future');
    const instruct = inputsOf(move('instruct', 'instructions', ['instructionsDue', 'comment']));
    expect(moveProblem(instruct, {}, TODAY)?.code).toBe('required');
    expect(moveProblem(instruct, { instructionsDue: '2026-12-20' }, TODAY)).toBeNull();
    expect(moveValues({ filedOn: ' ', incomingNumber: ' ВХ-1 ' })).toEqual(number);
  });

  it('names the day that matters in each status', () => {
    const dates = { due: '2026-12-09', expectedOn: '2026-12-15', instructionsDue: '2026-12-12' };
    expect(nextDate(registration('signed', dates), TODAY)).toEqual({
      key: 'firm.regs.due',
      date: '2026-12-09',
      late: true,
    });
    expect(nextDate(registration('filed', dates), TODAY)?.date).toBe('2026-12-15');
    expect(nextDate(registration('instructions', dates), TODAY)).toMatchObject({
      date: '2026-12-12',
      late: false,
    });
    expect(nextDate(registration('entered', dates), TODAY)).toBeNull();
  });

  it('counts the needed documents and marks one as received and back', () => {
    const documents = registration('preparing').data.documents as { title: string }[];
    const once = toggledDocument(documents, 0, TODAY);
    expect(documentCount(once)).toEqual({ got: 1, all: 1 });
    expect(toggledDocument(once, 0, TODAY)).toEqual(documents);
  });

  it('checks a new one in order and lets a company being founded wait for its entity', () => {
    const form: RegistrationForm = {
      kind: 'manager_change',
      clientId: '',
      entityId: '',
      eventDate: '',
      channel: 'electronic',
      note: ' ',
    };
    expect(formProblem(form, undefined)).toBe('kind');
    expect(formProblem(form, change)).toBe('client');
    expect(formProblem({ ...form, clientId: CLIENT }, change)).toBe('entity');
    expect(formProblem({ ...form, clientId: CLIENT }, formation)).toBeNull();
    expect(formProblem({ ...form, clientId: CLIENT, eventDate: 'x' }, formation)).toBe('eventDate');
    expect(registrationBody({ ...form, clientId: CLIENT })).toEqual({
      kind: 'manager_change',
      clientId: CLIENT,
      channel: 'electronic',
    });
  });

  it('says a term only when the data has one', () => {
    expect(termLine({ days: 7, verify: true })?.values).toEqual({ count: '7' });
    expect(termLine({ months: 1, verify: true })?.key).toBe('firm.regs.term.months');
    expect(termLine(undefined)).toBeNull();
  });

  it('is in the menus only while the flag is on', () => {
    expect(menuKeys()).toContain('registrations');
    expect(recordLinks(worker)).toContain('registrations');
    setFlagOverride('firm.registrations', false);
    expect(menuKeys()).not.toContain('registrations');
    expect(recordLinks(worker)).not.toContain('registrations');
  });
});

describe('registrations: the list (TX19)', () => {
  it('shows each case with its day, filters by kind and status, and opens the sheet', async () => {
    fakeBff(answers());
    const { api, list } = lists([registration('signed', { due: '2026-12-09' })]);
    renderFirmOverBff(<RegistrationsScreen />, api, reader);
    const row = await dom.findByTestId(`registrations-${CASE}`);
    await waitFor(() => {
      expect(row.textContent).toContain('Примерен клиент');
    });
    expect(row.textContent).toContain('Получени задължителни документи: 0 от 1');
    expect(dom.getByTestId(`registrations-warn-${CASE}`).textContent).toBe(
      'Подай до 09.12.2026 · срокът е минал',
    );
    expect(dom.queryByTestId('regs-new')).toBeNull();
    click('regs-kind-manager_change');
    click('regs-status-signed');
    await waitFor(() => {
      expect(list).toHaveBeenCalledWith('registrations', {
        limit: 100,
        status: 'signed',
        kind: 'manager_change',
      });
    });
    await dom.findByTestId(`registrations-open-${CASE}`);
    click(`registrations-open-${CASE}`);
    expect(push).toHaveBeenCalledWith(expect.stringContaining(CASE));
  });

  it('starts a new one after showing what its kind needs', async () => {
    fakeBff(answers());
    const { api, create } = lists();
    renderFirmOverBff(<RegistrationsScreen />, api, worker);
    await dom.findByTestId('registrations-empty');
    click('regs-new');
    click('regs-create');
    expect(dom.getByTestId('regs-problem-kind')).toBeTruthy();
    click('regs-new-kind-manager_change');
    const facts = dom.getByTestId('regs-kind-facts');
    expect(facts.textContent).toContain('Агенция по вписванията · заявление А4');
    expect(facts.textContent).toContain('Срок: до 7 дни · ЗТРРЮЛНЦ чл. 6, ал. 2');
    expect(facts.textContent).toContain('Държавна такса: 10.00 EUR');
    expect(facts.textContent).toContain('Мандатът на управителя');
    expect(within(facts).getByTestId('regs-kind-fee-verify').textContent).toBe(
      bg('firm.regs.fee.verify'),
    );
    click('regs-new-channel-paper');
    expect(facts.textContent).toContain('Държавна такса: 20.00 EUR');
    fireEvent.click(await dom.findByTestId(`regs-new-client-${CLIENT}`));
    fireEvent.click(await dom.findByTestId(`regs-new-entity-${ENTITY}`));
    type('regs-new-event', '2026-12-08');
    click('regs-create');
    await waitFor(() => {
      expect(create).toHaveBeenCalledWith('registrations', {
        kind: 'manager_change',
        clientId: CLIENT,
        entityId: ENTITY,
        eventDate: '2026-12-08',
        channel: 'paper',
      });
    });
    expect(await dom.findByTestId('regs-new')).toBeTruthy();
  });

  it('is on the client page for that client, and says when it is off for the firm', async () => {
    fakeBff(answers());
    const { api, list } = lists();
    const card = <ClientRegistrationsCard clientId={CLIENT} entityId={ENTITY} />;
    const first = renderFirmOverBff(card, api, worker);
    await dom.findByTestId('registrations-empty');
    expect(list).toHaveBeenCalledWith('registrations', {
      limit: 100,
      client: CLIENT,
      entity: ENTITY,
    });
    first.unmount();
    fakeBff({});
    const second = renderFirmOverBff(<RegistrationsScreen />, api, worker);
    expect(await dom.findByTestId('regs-off')).toBeTruthy();
    second.unmount();
    setFlagOverride('firm.registrations', false);
    renderFirmOverBff(card, api, worker);
    expect(dom.queryByTestId('registrations')).toBeNull();
  });
});

describe('registrations: the record sheet (TX19)', () => {
  it('shows form, term, fee with its mark and the documents, and no raw keys', async () => {
    fakeBff(answers());
    const data = sheet(
      registration('preparing', {
        fee: { amount: '10.00', currency: 'EUR' },
        feeVerify: true,
        due: '2026-12-15',
        form: 'А4',
        authority: 'registry_agency',
      }),
    );
    renderSheet(data);
    const card = await dom.findByTestId('registration');
    await waitFor(() => {
      expect(card.textContent).toContain('заявление А4');
    });
    expect(dom.getByTestId('regs-next').textContent).toBe('Подай до 15.12.2026');
    expect(dom.getByTestId('regs-kind-fee-verify').textContent).toBe(bg('firm.regs.fee.verify'));
    expect(dom.queryByTestId('regs-fee-verify')).toBeNull();
    expect(dom.getByTestId('regs-doc-0').textContent).toContain(
      'с нотариална заверка · още не е получен',
    );
    expect(document.body.textContent).not.toMatch(/registry_agency|manager_change|\[object/);
    click('regs-doc-toggle-0');
    await waitFor(() => {
      expect(data.onSave).toHaveBeenCalledWith(
        {
          documents: [
            { title: 'Решение', notarised: true, optional: false, receivedOn: TODAY },
            { title: 'Пълномощно', notarised: false, optional: true },
          ],
        },
        3,
      );
    });
  });

  it('keeps the mark on the fee and the documents when the kinds cannot be read', async () => {
    fakeBff({ [TYPES]: new Refusal(503, 'unavailable') });
    renderSheet(sheet(registration('preparing', { feeVerify: true })));
    expect(await dom.findByTestId('regs-types-failed')).toBeTruthy();
    expect(dom.getByTestId('regs-fee-verify')).toBeTruthy();
    expect(dom.getByTestId('regs-doc-0')).toBeTruthy();
    expect(document.body.textContent).not.toContain('manager_change');
  });

  it('runs a move that asks for nothing at once and one with inputs after they fit', async () => {
    fakeBff(answers());
    const file = move('file', 'filed', ['incomingNumber', 'filedOn']);
    const back = move('back', 'preparing');
    const data = sheet(registration('signed', {}, [edit, back, file]));
    renderSheet(data);
    click('regs-move-back');
    await waitFor(() => {
      expect(data.onAction).toHaveBeenCalledWith(back, {}, 3);
    });
    await waitFor(() => {
      expect(dom.getByTestId('regs-move-file').getAttribute('aria-disabled')).not.toBe('true');
    });
    click('regs-move-file');
    click('regs-move-confirm');
    expect(data.onAction).toHaveBeenCalledTimes(1);
    expect(dom.getByTestId('regs-move-form-file').textContent).toContain(
      bg('firm.regs.problem.required'),
    );
    type('regs-input-incomingNumber', 'ВХ-1');
    click('regs-move-confirm');
    await waitFor(() => {
      expect(data.onAction).toHaveBeenLastCalledWith(file, { incomingNumber: 'ВХ-1' }, 3);
    });
  });

  it('says why a move was refused and offers the record again after a conflict', async () => {
    fakeBff(answers());
    const withdraw = move('withdraw', 'withdrawn', ['comment']);
    const data = sheet(registration('signed', {}, [withdraw]), {
      onAction: vi.fn(() =>
        Promise.resolve({ ok: false as const, problem: { status: 409, code: 'record_changed' } }),
      ),
    });
    renderSheet(data);
    click('regs-move-withdraw');
    expect(dom.getByTestId('regs-move-form-withdraw').textContent).toContain(
      bg('firm.regs.withdraw.note'),
    );
    click('regs-move-confirm');
    expect(await dom.findByTestId('regs-notice')).toBeTruthy();
    expect(dom.queryByTestId('regs-doc-toggle-0')).toBeNull();
  });
});

describe('registrations: after the entry (TX19)', () => {
  it('makes the chosen jobs after the entry and opens the ones that exist', async () => {
    const calls = fakeBff({ ...answers(), [FOLLOW]: registration('entered') });
    const data = sheet(registration('entered', { followUps: [{ key: 'bank', jobId: JOB }] }));
    renderSheet(data);
    fireEvent.click(await dom.findByTestId('regs-follow-open-bank'));
    expect(push).toHaveBeenCalledWith(expect.stringContaining(JOB));
    expect(dom.queryByTestId('regs-follow-pick-bank')).toBeNull();
    click('regs-follow-pick-kep');
    click('regs-follow-make');
    await waitFor(() => {
      expect(data.onReload).toHaveBeenCalled();
    });
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ keys: ['kep'] });
  });

  it('asks which company a founded one is before its jobs, and keeps the jobs for later before the entry', async () => {
    fakeBff({ ...answers(), [FOLLOW]: new Refusal(409, 'not_entered') });
    const founded = registration('entered', { kind: 'company_formation' });
    delete founded.data.entityId;
    const data = sheet(founded);
    const first = renderSheet(data);
    fireEvent.click(await dom.findByTestId(`regs-company-${ENTITY}`));
    await waitFor(() => {
      expect(data.onSave).toHaveBeenCalledWith({ entityId: ENTITY }, 3);
    });
    expect(dom.queryByTestId('regs-follow-make')).toBeNull();
    first.unmount();
    renderSheet(sheet(registration('filed')));
    expect((await dom.findByTestId('regs-follow-ups')).textContent).toContain(
      bg('firm.regs.follow.later'),
    );
    expect(dom.queryByTestId('regs-follow-make')).toBeNull();
  });

  it('names every changed field in the history', () => {
    fakeBff(answers());
    const line = {
      at: '2026-12-09T10:00:00Z',
      actor: 'system',
      kind: 'edited',
      changes: ['documents', 'followUps', 'eventDate'],
    };
    const data = sheet(registration('entered'), { history: [line as never] });
    renderFirmOverBff(<HistoryTab data={data} />, lists().api, worker);
    const text = dom.getByTestId('record-history').textContent;
    expect(text).toContain('Документи, Работа след вписването, Начало на срока');
  });
});
