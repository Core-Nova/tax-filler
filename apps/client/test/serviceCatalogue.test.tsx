// @vitest-environment jsdom
import type { CatalogueService, RecordEnvelope, ServiceCatalogue } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngagementsScreen } from '../src/features/firm/components/EngagementsScreen';
import { JobDocumentListCard } from '../src/features/firm/components/JobDocumentListCard';
import { ServiceCatalogueScreen } from '../src/features/firm/components/ServiceCatalogueScreen';
import { ServiceSuggestionsCard } from '../src/features/firm/components/ServiceSuggestionsCard';
import { StartWorkScreen } from '../src/features/firm/components/StartWorkScreen';
import { recordLinks } from '../src/features/firm/model/more';
import { commandEntries } from '../src/features/firm/model/palette';
import {
  NO_FILTER,
  addResultLines,
  addableKeys,
  deadlineNames,
  groupedServices,
} from '../src/features/firm/model/serviceCatalogue';
import {
  sentListOf,
  startBody,
  startErrorKey,
  startProblem,
  startWorkHref,
  startableWork,
} from '../src/features/firm/model/startWork';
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
const JOB = '00000000-0000-4000-8000-0000000000b1';
const TEMPLATE = '00000000-0000-4000-8000-0000000000d1';
const BASE = '/api/firm/v1';
const ADD = `POST ${BASE}/service-catalogue/add`;
const LIST = `GET ${BASE}/service-catalogue`;

const manager = me({
  permissions: [
    'firm.read',
    'client.read',
    'job.read',
    'job.write',
    'proposal.write',
    'firm.manage',
  ],
});
const reader = me({ permissions: ['firm.read', 'client.read', 'job.read'] });

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const bg = (key: string, values?: Record<string, string>) => copy('bg', key, values);

function service(key: string, over: Partial<CatalogueService> = {}): CatalogueService {
  return {
    key,
    name: { bg: `Услуга ${key}`, en: `Service ${key}` },
    group: 'vat',
    description: { bg: 'Описание', en: 'Description' },
    buyers: ['company'],
    recurrence: 'monthly',
    stepCount: 2,
    documentCount: 1,
    verify: true,
    ...over,
  };
}

const CATALOGUE: ServiceCatalogue = {
  country: 'BG',
  version: 1,
  verify: true,
  groups: [
    { key: 'vat', name: { bg: 'ДДС', en: 'VAT' }, count: 2 },
    { key: 'registrations', name: { bg: 'Регистрации', en: 'Registrations' }, count: 2 },
  ],
  items: [
    service('vat_monthly', { firmService: { id: JOB, status: 'live' } }),
    service('vat_registration', {
      recurrence: 'once',
      description: { bg: 'Заявление', en: 'Application' },
    }),
    service('manager_change', { group: 'registrations', recurrence: 'event' }),
    service('old_one', {
      group: 'registrations',
      recurrence: 'once',
      firmService: { id: JOB, status: 'retired' },
    }),
  ],
};

const DETAIL = {
  service: CATALOGUE.items[1],
  steps: [
    { bg: 'Провери оборота', en: 'Check the turnover' },
    { bg: 'Подай заявлението', en: 'File the application' },
  ],
  documents: [{ type: 'ledger', name: { bg: 'Оборотна ведомост', en: 'Ledger' }, kind: 'other' }],
  deadlines: ['known_rule', 'unknown_rule_key'],
  deadlineTitles: [
    { ruleKey: 'known_rule', title: { bg: 'Срок за регистрация', en: 'Registration term' } },
    { ruleKey: 'unknown_rule_key', title: null },
  ],
  dueRule: 'unknown_rule_key',
  dueDays: 7,
  preparedBy: 'accountant',
  review: 'second_person',
  clientApproves: true,
  records: ['jobs'],
};

const added = (templates: Record<string, unknown>) => ({
  services: { created: [{ id: JOB, key: 'vat_registration' }], skipped: [] },
  templates: { created: 1, skipped: 0, ruleFallbacks: [], ...templates },
});

const oneOff = record({
  id: TEMPLATE,
  type: 'job_template',
  status: { key: 'active', label: 'Активен', tone: 'success' },
  data: {
    name: 'Регистрация по ДДС',
    serviceKey: 'vat_registration',
    recurrence: 'event',
    requestItems: [
      { title: 'Оборотна ведомост' },
      { title: 'Договори', required: false, note: 'Само новите' },
    ],
  },
});

function shownKeys(filter: Partial<typeof NO_FILTER>): string[] {
  const groups = groupedServices(CATALOGUE, { ...NO_FILTER, ...filter }, 'bg');
  return groups.flatMap((g) => g.services.map((s) => s.key));
}

function resultKeys(templates: Record<string, unknown>): string[] {
  return addResultLines(added(templates) as never).map((l) => `${l.key} ${l.tone}`);
}

const commandIds = (member: typeof manager) =>
  commandEntries(member, (key) => key).map((e) => e.id);

const suggestion = (key: string, over: Record<string, unknown> = {}) => ({
  serviceKey: key,
  name: { bg: `Услуга ${key}`, en: key },
  group: 'vat',
  recurrence: 'once',
  entityId: ENTITY,
  reason: { bg: 'Оборотът приближава прага', en: 'Turnover near the threshold' },
  firmService: { id: JOB, status: 'live' },
  ...over,
});

const entity = record({ id: ENTITY, type: 'entity', data: { name: 'Примерна фирма' } });

const card = (entityId?: string) => (
  <ServiceSuggestionsCard clientId={CLIENT} entities={[entity]} entityId={entityId} />
);

/** The lists the start of work reads: one template, one client with one company. */
const lists = () => {
  const records: Record<string, RecordEnvelope[]> = {
    'job-templates': [oneOff],
    clients: [record({ id: CLIENT, type: 'client', data: { name: 'Примерен клиент' } })],
    entities: [entity],
  };
  return fakeApi({ list: vi.fn((kind: string) => Promise.resolve(page(records[kind] ?? []))) });
};

beforeEach(() => {
  vi.useRealTimers();
  push.mockReset();
  setFlagOverride('firm.service_catalogue', true);
});
afterEach(() => {
  setFlagOverride('firm.service_catalogue', undefined);
  vi.unstubAllGlobals();
});

describe('ready-made services: the model (TX16)', () => {
  it('filters by text in either language, group and how often, and keeps the groups', () => {
    expect(shownKeys({})).toHaveLength(4);
    expect(shownKeys({ text: 'ЗАЯВЛЕНИЕ' })).toEqual(['vat_registration']);
    expect(shownKeys({ text: 'application' })).toEqual(['vat_registration']);
    expect(shownKeys({ group: 'registrations', recurrence: 'event' })).toEqual(['manager_change']);
    expect(groupedServices(CATALOGUE, { ...NO_FILTER, group: 'vat' }, 'en')).toHaveLength(1);
  });

  it('adds only what the firm does not have', () => {
    const chosen = new Set(['vat_monthly', 'manager_change', 'old_one', 'vat_registration']);
    expect(addableKeys(CATALOGUE, chosen)).toEqual(['vat_registration', 'manager_change']);
  });

  it('says what each step of an addition did', () => {
    expect(resultKeys({ status: 'done', ruleFallbacks: ['x'] })).toEqual([
      'firm.cat.result.services ok',
      'firm.cat.result.templates ok',
      'firm.cat.result.fallbacks warn',
    ]);
    expect(resultKeys({ status: 'failed' })).toContain('firm.cat.result.templatesFailed warn');
    expect(resultKeys({ status: 'off' })).toContain('firm.cat.result.templatesOff warn');
  });

  it('counts the dates no rule pack names instead of showing their keys', () => {
    expect(deadlineNames(DETAIL, 'en')).toEqual({ names: ['Registration term'], unnamed: 1 });
  });

  it('lists the page and its commands only while the flag is on', () => {
    expect(recordLinks(manager)).toContain('service-catalogue');
    expect(commandIds(manager)).toEqual(
      expect.arrayContaining(['command:startWork', 'command:addServices']),
    );
    expect(commandIds(reader)).not.toContain('command:startWork');
    setFlagOverride('firm.service_catalogue', false);
    expect(recordLinks(manager)).not.toContain('service-catalogue');
    expect(commandIds(manager)).not.toContain('command:startWork');
  });
});

describe('ready-made services: the page (TX16)', () => {
  it('shows what the firm has, previews one and adds the chosen ones', async () => {
    const answers: Record<string, unknown> = {
      [LIST]: CATALOGUE,
      [`GET ${BASE}/service-catalogue/vat_registration`]: DETAIL,
      [ADD]: added({ status: 'done' }),
    };
    const calls = fakeBff(answers);
    renderFirmOverBff(<ServiceCatalogueScreen />, fakeApi(), manager);
    expect((await dom.findByTestId('cat-owned-vat_monthly')).textContent).toBe(
      bg('firm.cat.owned.live'),
    );
    expect(dom.getByTestId('cat-owned-old_one').textContent).toBe(bg('firm.cat.owned.retired'));
    expect(dom.queryByTestId('cat-choose-vat_monthly')).toBeNull();
    expect(dom.getByTestId('cat-verify')).toBeTruthy();

    click('cat-open-vat_registration');
    const preview = await dom.findByTestId('cat-preview-vat_registration');
    await waitFor(() => {
      expect(preview.textContent).toContain('1. Провери оборота');
    });
    expect(preview.textContent).toContain('Оборотна ведомост');
    expect(preview.textContent).toContain('Срок за регистрация');
    expect(preview.textContent).toContain(bg('firm.cat.price.note'));
    expect(preview.textContent).toContain('Подготвя: счетоводител');
    expect(preview.textContent).not.toContain('unknown_rule_key');

    expect(dom.getByTestId('cat-count').textContent).toBe(bg('firm.cat.addNone'));
    click('cat-choose-vat_registration');
    expect(dom.getByTestId('cat-choose-vat_registration').getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(dom.getByTestId('cat-count').textContent).toBe(bg('firm.cat.selected', { count: '1' }));
    click('cat-add');
    const result = await dom.findByTestId('cat-result');
    expect(result.textContent).toContain('Добавени в каталога: 1');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      keys: ['vat_registration'],
      language: 'bg',
    });
    click('cat-to-services');
    expect(push).toHaveBeenCalledWith('/firm/engagements?tab=services');
  });

  it('says that only the templates failed and repeats the same request', async () => {
    const answers: Record<string, unknown> = {
      [LIST]: CATALOGUE,
      [ADD]: added({ status: 'failed', code: 'engine_unavailable', created: 0 }),
    };
    const calls = fakeBff(answers);
    renderFirmOverBff(<ServiceCatalogueScreen service="vat_registration" />, fakeApi(), manager);
    await dom.findByTestId('cat-choose-vat_registration');
    click('cat-add');
    expect((await dom.findByTestId('cat-result')).textContent).toContain(
      bg('firm.cat.result.templatesFailed'),
    );
    answers[ADD] = added({ status: 'done' });
    click('cat-retry');
    await waitFor(() => {
      expect(dom.queryByTestId('cat-retry')).toBeNull();
    });
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(posts[1]?.body).toEqual(posts[0]?.body);
  });

  it('keeps the choice when the addition is refused', async () => {
    fakeBff({ [LIST]: CATALOGUE, [ADD]: new Refusal(403, 'permission_missing') });
    renderFirmOverBff(<ServiceCatalogueScreen service="manager_change" />, fakeApi(), manager);
    await dom.findByTestId('cat-choose-manager_change');
    click('cat-add');
    expect((await dom.findByTestId('cat-refused')).textContent).toBe(bg('firm.cat.forbidden'));
    expect(dom.getByTestId('cat-count').textContent).toBe(bg('firm.cat.selected', { count: '1' }));
  });

  it('filters on the page and clears the filters from the empty result', async () => {
    fakeBff({ [LIST]: CATALOGUE });
    renderFirmOverBff(<ServiceCatalogueScreen />, fakeApi(), manager);
    await dom.findByTestId('cat-vat_monthly');
    click('cat-often-event');
    expect(dom.queryByTestId('cat-vat_monthly')).toBeNull();
    type('cat-search', 'nothing like this');
    expect(dom.getByTestId('cat-none')).toBeTruthy();
    click('cat-clear');
    expect(dom.getByTestId('cat-vat_monthly')).toBeTruthy();
  });

  it('is read only without firm.manage and says when it is off for the firm', async () => {
    fakeBff({ [LIST]: CATALOGUE });
    const first = renderFirmOverBff(<ServiceCatalogueScreen />, fakeApi(), reader);
    expect(await dom.findByTestId('cat-read-only')).toBeTruthy();
    expect(dom.queryByTestId('cat-choose-manager_change')).toBeNull();
    first.unmount();
    fakeBff({});
    renderFirmOverBff(<ServiceCatalogueScreen />, fakeApi(), manager);
    expect((await dom.findByTestId('cat-off')).textContent).toBe(bg('firm.cat.off'));
  });

  it('is offered from the firm services, with a sentence while there are none', async () => {
    const api = fakeApi({ list: vi.fn(() => Promise.resolve(page([]))) });
    renderFirmOverBff(<EngagementsScreen tab="services" />, api, manager);
    expect((await dom.findByTestId('services-empty')).textContent).toBe(bg('firm.cat.empty'));
    click('services-ready-made');
    expect(push).toHaveBeenCalledWith('/firm/service-catalogue');
  });
});

describe('suggestions on a client page (TX16)', () => {
  const PATH = `GET ${BASE}/clients/${CLIENT}/service-suggestions`;
  it('gives the reason and leads to a proposal, to the start of work or to the catalogue', async () => {
    fakeBff({
      [PATH]: {
        clientId: CLIENT,
        items: [
          suggestion('vat_registration'),
          suggestion('vat_monthly', { recurrence: 'monthly' }),
          suggestion('payroll', { firmService: undefined }),
        ],
        missingFacts: [{ entityId: ENTITY, fact: 'employees' }],
      },
    });
    renderFirmOverBff(card(), fakeApi(), manager);
    const row = await dom.findByTestId(`sug-vat_registration-${ENTITY}`);
    expect(row.textContent).toContain('Защо: Оборотът приближава прага');
    expect(row.textContent).toContain('Примерна фирма');
    click(`sug-start-vat_registration-${ENTITY}`);
    expect(push).toHaveBeenLastCalledWith(
      startWorkHref({ client: CLIENT, entity: ENTITY, service: 'vat_registration' }),
    );
    click(`sug-proposal-vat_monthly-${ENTITY}`);
    expect(push).toHaveBeenLastCalledWith(
      `/firm/proposals/new?client=${CLIENT}&service=vat_monthly`,
    );
    expect(dom.queryByTestId(`sug-start-vat_monthly-${ENTITY}`)).toBeNull();
    click(`sug-add-payroll-${ENTITY}`);
    expect(push).toHaveBeenLastCalledWith('/firm/service-catalogue?service=payroll');
    expect(dom.getByTestId(`sug-missing-employees-${ENTITY}`).textContent).toContain(
      'Примерна фирма',
    );
  });

  it('follows the company chosen on the page, and is not there while the flag is off', async () => {
    fakeBff({
      [PATH]: { clientId: CLIENT, items: [suggestion('vat_registration')], missingFacts: [] },
    });
    const first = renderFirmOverBff(card('other'), fakeApi(), manager);
    expect(await dom.findByTestId('sug-none')).toBeTruthy();
    first.unmount();
    setFlagOverride('firm.service_catalogue', false);
    const calls = fakeBff({});
    renderFirmOverBff(card(), fakeApi(), manager);
    expect(calls.filter((c) => c.path.includes('suggestions'))).toHaveLength(0);
  });
});

describe('one-off work (TX16)', () => {
  it('offers active templates for work done once or after an event, and checks the form in order', () => {
    const paused = { ...oneOff, id: 'p', status: { key: 'paused', tone: 'neutral' as const } };
    const monthly = record({ status: oneOff.status, data: { name: 'M', recurrence: 'monthly' } });
    const [work, ...rest] = startableWork([oneOff, paused, monthly]);
    expect(rest).toEqual([]);
    expect(work?.documents.map((d) => d.required)).toEqual([true, false]);
    const form = { templateId: '', clientId: '', entityId: '', date: '', send: true };
    expect(startProblem(form)).toBe('template');
    expect(startProblem({ ...form, templateId: 't' })).toBe('client');
    expect(startProblem({ ...form, templateId: 't', clientId: 'c' })).toBe('entity');
    const full = { templateId: 't', clientId: 'c', entityId: 'e', date: '2026-12-01', send: true };
    expect(startProblem({ ...full, date: '' })).toBe('date');
    expect(startProblem(full)).toBeNull();
    expect(startBody(full, work)).toEqual({
      clientId: 'c',
      entityId: 'e',
      date: '2026-12-01',
      sendRequest: true,
    });
    expect(startBody(full, undefined)).not.toHaveProperty('sendRequest');
    expect(startErrorKey(409, 'template_paused')).toBe('firm.start.error.template_paused');
    expect(startErrorKey(500, 'boom')).toBe('firm.start.error.generic');
  });

  const PATH = `POST ${BASE}/job-templates/${TEMPLATE}/start`;

  it('starts what the suggestion named and writes to the client only when told to', async () => {
    const answers: Record<string, unknown> = { [PATH]: new Refusal(409, 'template_paused') };
    const calls = fakeBff(answers);
    renderFirmOverBff(
      <StartWorkScreen client={CLIENT} entity={ENTITY} service="vat_registration" />,
      lists(),
      manager,
    );
    expect((await dom.findByTestId('start-documents')).textContent).toContain('Само новите');
    expect(dom.queryByTestId('start-send-warning')).toBeNull();
    expect(dom.getByTestId('start-submit').textContent).toBe(bg('firm.start.submit'));
    type('start-date', '2026-12-09');
    click('start-submit');
    expect((await dom.findByTestId('start-error')).textContent).toBe(
      bg('firm.start.error.template_paused'),
    );
    click('start-send-now');
    expect(dom.getByTestId('start-send-warning').textContent).toBe(bg('firm.start.send.warning'));
    expect(dom.getByTestId('start-submit').textContent).toBe(bg('firm.start.submitSend'));
    answers[PATH] = { jobId: JOB, due: '2026-12-16', dueSource: 'days', requestId: TEMPLATE };
    click('start-submit');
    const done = await dom.findByTestId('start-done');
    expect(done.textContent).toContain('16.12.2026');
    expect(done.textContent).toContain(bg('firm.start.done.sent'));
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts.map((c) => c.body)).toEqual([
      { clientId: CLIENT, entityId: ENTITY, date: '2026-12-09' },
      { clientId: CLIENT, entityId: ENTITY, date: '2026-12-09', sendRequest: true },
    ]);
    expect(posts[0]?.key).not.toBe(posts[1]?.key);
    click('start-open-job');
    expect(push).toHaveBeenLastCalledWith(expect.stringContaining(JOB));
  });

  it('asks for what is missing and leads to the catalogue when there is nothing to start', async () => {
    fakeBff({});
    const first = renderFirmOverBff(
      <StartWorkScreen client="" entity="" service="" />,
      lists(),
      manager,
    );
    await dom.findByTestId('start-form');
    click('start-submit');
    expect(dom.getByTestId('start-problem-template')).toBeTruthy();
    first.unmount();
    renderFirmOverBff(
      <StartWorkScreen client="" entity="" service="" />,
      fakeApi({ list: vi.fn(() => Promise.resolve(page([]))) }),
      manager,
    );
    await dom.findByTestId('start-none');
    click('start-to-catalogue');
    expect(push).toHaveBeenLastCalledWith('/firm/service-catalogue');
  });
});

describe('the document list of a job (TX16)', () => {
  const job = record({
    id: JOB,
    type: 'job',
    data: { clientId: CLIENT, entityId: ENTITY, templateId: TEMPLATE },
  });
  const REQUESTS = `GET ${BASE}/requests?client=${CLIENT}&limit=100`;
  const TEMPLATE_READ = `GET ${BASE}/job-templates/${TEMPLATE}`;
  const SEND = `POST ${BASE}/jobs/${JOB}/document-request`;
  const sentRequest = record({
    type: 'request',
    status: { key: 'sent', label: 'Изпратено', tone: 'info' },
    data: { clientId: CLIENT, jobId: JOB, templateId: TEMPLATE, sentOn: '2026-12-02', items: [] },
  });

  it('counts a request of the template unless it was cancelled', () => {
    expect(sentListOf([sentRequest], JOB, TEMPLATE)).toEqual({ sentOn: '2026-12-02' });
    const cancelled = { ...sentRequest, status: { key: 'cancelled', tone: 'neutral' as const } };
    expect(sentListOf([cancelled], JOB, TEMPLATE)).toBeNull();
    expect(sentListOf([sentRequest], JOB, 'another')).toBeNull();
  });

  it('shows what will be asked, says that it writes to the client, and sends it once', async () => {
    const answers: Record<string, unknown> = {
      [TEMPLATE_READ]: oneOff,
      [REQUESTS]: page([]),
      [SEND]: sentRequest,
    };
    const calls = fakeBff(answers);
    renderFirmOverBff(<JobDocumentListCard job={job} />, fakeApi(), manager);
    const card = await dom.findByTestId('doclist');
    expect(card.textContent).toContain('Договори · по желание');
    expect(within(card).getByTestId('doclist-warning').textContent).toBe(
      bg('firm.doclist.warning'),
    );
    type('doclist-due', 'soon');
    click('doclist-send');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    type('doclist-due', '2026-12-15');
    answers[REQUESTS] = page([sentRequest]);
    await waitFor(() => {
      expect(dom.getByTestId('doclist-send').getAttribute('aria-disabled')).not.toBe('true');
    });
    click('doclist-send');
    await waitFor(() => {
      expect(dom.getByTestId('doclist-sent').textContent).toBe(
        bg('firm.doclist.alreadyOn', { date: '02.12.2026' }),
      );
    });
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ due: '2026-12-15' });
    expect(dom.getByTestId('doclist-send').getAttribute('aria-disabled')).toBe('true');
  });

  it('turns the refusal of a second list into the reason, and is not there without a template', async () => {
    fakeBff({
      [TEMPLATE_READ]: oneOff,
      [REQUESTS]: page([]),
      [SEND]: new Refusal(409, 'already_requested'),
    });
    const first = renderFirmOverBff(<JobDocumentListCard job={job} />, fakeApi(), manager);
    await dom.findByTestId('doclist');
    await waitFor(() => {
      expect(dom.getByTestId('doclist-send').getAttribute('aria-disabled')).not.toBe('true');
    });
    click('doclist-send');
    expect((await dom.findByTestId('doclist-sent')).textContent).toBe(bg('firm.doclist.already'));
    expect(dom.queryByTestId('doclist-error')).toBeNull();
    first.unmount();
    const plain = record({ type: 'job', data: { clientId: CLIENT } });
    renderFirmOverBff(<JobDocumentListCard job={plain} />, fakeApi(), manager);
    expect(dom.queryByTestId('doclist')).toBeNull();
  });
});
