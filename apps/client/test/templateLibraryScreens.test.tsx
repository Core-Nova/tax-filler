// @vitest-environment jsdom
import type { FirmTemplate } from '@taxfiller/api-types';
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TemplateLibraryScreen } from '../src/features/firm/components/TemplateLibraryScreen';
import { TemplateUseCard } from '../src/features/firm/components/TemplateUseCard';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { fakeApi, me, record } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const JOB = '00000000-0000-4000-8000-0000000000b1';
const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const T1 = '00000000-0000-4000-8000-0000000000d1';
const T2 = '00000000-0000-4000-8000-0000000000d2';

const template = (over: Partial<FirmTemplate> = {}): FirmTemplate => ({
  id: T1,
  kind: 'message',
  name: 'Reminder',
  status: 'active',
  version: 2,
  content: { subject: 'About {job.title}', body: 'Hello {client.name}' },
  fields: ['job.title', 'client.name'],
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-02T10:00:00Z',
  createdBy: 'm1',
  ...over,
});

const FIELDS = {
  fields: ['client.name', 'job.title', 'job.period', 'deadline'].map((key) => ({
    key,
    source: key.startsWith('client') ? 'context' : 'job',
  })),
};

interface Call {
  method: string;
  path: string;
  body: unknown;
  ifMatch: string | null;
}

/** The BFF as fetch sees it: answers by `METHOD path` (query included), records every call. */
function bff(answers: Record<string, unknown>) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    calls.push({
      method,
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      ifMatch: headers.get('if-match'),
    });
    const answer = answers[`${method} ${path}`];
    if (answer === undefined) return new Response('{}', { status: 404 });
    if (typeof answer === 'function') return answer(calls.at(-1));
    return new Response(JSON.stringify(answer), { status: method === 'POST' ? 201 : 200 });
  });
  return calls;
}

const render = (ui: React.ReactElement, permissions = ['firm.read', 'firm.manage', 'job.write']) =>
  renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={me({ permissions })} api={fakeApi()}>
        {ui}
      </FirmProvider>
    </PlatformProvider>,
  );

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });

beforeEach(() => vi.useRealTimers());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LIST = '/api/firm/v1/template-library?status=active';
const PREVIEW = {
  kind: 'message',
  subject: 'About {job.title}',
  body: 'Hello Sample',
  items: [],
  missing: ['job.title'],
  unknown: [],
};

describe('templates library screen (AF38)', () => {
  it('lists the templates, filters by kind and shows an empty state', async () => {
    const calls = bff({
      [`GET ${LIST}`]: {
        items: [template(), template({ id: T2, kind: 'checklist', name: 'Check' })],
      },
      'GET /api/firm/v1/template-library?kind=checklist&status=active': { items: [] },
    });
    render(<TemplateLibraryScreen />);
    await waitFor(() => dom.getByTestId(`tplib-row-${T1}`));
    expect(dom.getByTestId(`tplib-row-${T1}`).textContent).toContain('Reminder');
    expect(dom.getByTestId(`tplib-row-${T1}`).textContent).toContain('2');
    click('tplib-kind-checklist');
    await waitFor(() => dom.getByTestId('tplib-empty'));
    expect(calls.map((c) => c.path)).toContain(
      '/api/firm/v1/template-library?kind=checklist&status=active',
    );
  });

  it('adds the standard templates and says how many', async () => {
    const calls = bff({
      [`GET ${LIST}`]: { items: [] },
      'POST /api/firm/v1/template-library/seed': { items: [template(), template({ id: T2 })] },
    });
    render(<TemplateLibraryScreen />);
    await waitFor(() => dom.getByTestId('tplib-empty'));
    click('tplib-seed');
    await waitFor(() => dom.getByTestId('tplib-seed-notice'));
    expect(dom.getByTestId('tplib-seed-notice').textContent).toContain('2');
    expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/seed'))).toBe(true);
  });

  it('writes a new message with the field picker and a live preview, then saves it', async () => {
    const calls = bff({
      [`GET ${LIST}`]: { items: [] },
      'GET /api/firm/v1/template-library/fields': FIELDS,
      'POST /api/firm/v1/template-library/preview': PREVIEW,
      'POST /api/firm/v1/template-library': template({ version: 1 }),
    });
    render(<TemplateLibraryScreen />);
    click('tplib-new-message');
    await waitFor(() => dom.getByTestId('tplib-editor'));
    await waitFor(() => dom.getByTestId('tplib-field-client.name'));
    type('tplib-name', 'Reminder');
    type('tplib-subject', 'About');
    type('tplib-body', 'Hello');
    click('tplib-field-client.name');
    expect((dom.getByTestId('tplib-body') as HTMLInputElement).value).toBe('Hello {client.name}');
    await waitFor(() => dom.getByTestId('tplib-preview-body'), { timeout: 3000 });
    expect(dom.getByTestId('tplib-missing').textContent).toContain('{job.title}');
    click('tplib-save');
    await waitFor(() =>
      expect(
        calls.some((c) => c.method === 'POST' && c.path === '/api/firm/v1/template-library'),
      ).toBe(true),
    );
    const saved = calls.find(
      (c) => c.method === 'POST' && c.path === '/api/firm/v1/template-library',
    );
    expect(saved?.body).toEqual({
      kind: 'message',
      name: 'Reminder',
      content: { subject: 'About', body: 'Hello {client.name}' },
    });
  });

  it('refuses to save a field no template may use, and names the missing parts first', async () => {
    const calls = bff({
      [`GET ${LIST}`]: { items: [] },
      'GET /api/firm/v1/template-library/fields': FIELDS,
      'POST /api/firm/v1/template-library/preview': { ...PREVIEW, unknown: ['client.nme'] },
    });
    render(<TemplateLibraryScreen />);
    click('tplib-new-message');
    await waitFor(() => dom.getByTestId('tplib-field-client.name'));
    click('tplib-save');
    await waitFor(() => dom.getByText('Напишете име.'));
    type('tplib-name', 'N');
    type('tplib-subject', 'S {client.nme}');
    type('tplib-body', 'B');
    await waitFor(() => dom.getByTestId('tplib-unknown'));
    click('tplib-save');
    expect(
      calls.some((c) => c.method === 'POST' && c.path === '/api/firm/v1/template-library'),
    ).toBe(false);
  });
});

describe('templates library editor (AF38)', () => {
  it('edits a saved template with If-Match, shows its versions and loads an old one', async () => {
    const saved = template({
      versions: [
        {
          templateId: T1,
          version: 2,
          name: 'Reminder',
          content: template().content,
          createdAt: 'x',
          createdBy: 'm',
        },
        {
          templateId: T1,
          version: 1,
          name: 'Old name',
          content: { subject: 'Old', body: 'Old body' },
          createdAt: 'x',
          createdBy: 'm',
        },
      ],
    });
    const calls = bff({
      [`GET ${LIST}`]: { items: [template()] },
      [`GET /api/firm/v1/template-library/${T1}`]: saved,
      'GET /api/firm/v1/template-library/fields': FIELDS,
      'POST /api/firm/v1/template-library/preview': PREVIEW,
      [`PUT /api/firm/v1/template-library/${T1}`]: template({ version: 3 }),
    });
    render(<TemplateLibraryScreen />);
    await waitFor(() => dom.getByTestId(`tplib-open-${T1}`));
    click(`tplib-open-${T1}`);
    await waitFor(() => dom.getByTestId('tplib-version-1'));
    expect((dom.getByTestId('tplib-name') as HTMLInputElement).value).toBe('Reminder');
    click('tplib-load-1');
    expect((dom.getByTestId('tplib-name') as HTMLInputElement).value).toBe('Old name');
    expect((dom.getByTestId('tplib-body') as HTMLInputElement).value).toBe('Old body');
    click('tplib-save');
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = calls.find((c) => c.method === 'PUT');
    expect(put?.ifMatch).toBe('"2"');
    expect(put?.body).toEqual({ name: 'Old name', content: { subject: 'Old', body: 'Old body' } });
  });

  it('archives a template, and a reader without firm.manage cannot change anything', async () => {
    const calls = bff({
      [`GET ${LIST}`]: { items: [template()] },
      [`GET /api/firm/v1/template-library/${T1}`]: template(),
      'GET /api/firm/v1/template-library/fields': FIELDS,
      'POST /api/firm/v1/template-library/preview': PREVIEW,
      [`POST /api/firm/v1/template-library/${T1}/archive`]: template({ status: 'archived' }),
    });
    render(<TemplateLibraryScreen />);
    await waitFor(() => dom.getByTestId(`tplib-open-${T1}`));
    click(`tplib-open-${T1}`);
    await waitFor(() => dom.getByTestId('tplib-archive'));
    click('tplib-archive');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/archive'))).toBe(true));
    cleanup();
    bff({
      [`GET ${LIST}`]: { items: [template()] },
      [`GET /api/firm/v1/template-library/${T1}`]: template(),
      'GET /api/firm/v1/template-library/fields': FIELDS,
      'POST /api/firm/v1/template-library/preview': PREVIEW,
    });
    render(<TemplateLibraryScreen />, ['firm.read']);
    await waitFor(() => dom.getByTestId(`tplib-open-${T1}`));
    expect(dom.queryByTestId('tplib-new-message')).toBeNull();
    expect(dom.queryByTestId('tplib-seed')).toBeNull();
    click(`tplib-open-${T1}`);
    await waitFor(() => dom.getByTestId('tplib-editor'));
    expect(dom.queryByTestId('tplib-save')).toBeNull();
    expect(dom.queryByTestId('tplib-archive')).toBeNull();
  });
});

describe('use a template on a job (AF38)', () => {
  const task = template({
    id: T2,
    kind: 'task_list',
    name: 'Return tasks',
    content: { items: [{ text: 'File' }] },
  });
  const rendered = { kind: 'task_list', items: ['File 2026'], missing: [], unknown: [] };

  it('previews a task list for the job and makes the tasks, and lists what the job used', async () => {
    const calls = bff({
      [`GET /api/firm/v1/template-library/uses?target=${JOB}`]: {
        items: [
          {
            templateId: T2,
            version: 1,
            kind: 'task_list',
            targetType: 'job',
            targetId: JOB,
            usedBy: 'm',
            usedAt: 'x',
          },
        ],
      },
      'GET /api/firm/v1/template-library?status=active': { items: [task, template()] },
      [`POST /api/firm/v1/jobs/${JOB}/templates/${T2}/render`]: () =>
        new Response(JSON.stringify(rendered), { status: 200 }),
      [`POST /api/firm/v1/jobs/${JOB}/templates/${T2}/apply`]: {
        templateId: T2,
        version: 1,
        kind: 'task_list',
        taskIds: ['a', 'b'],
        stepsAdded: 0,
        missing: [],
      },
    });
    const api = fakeApi({
      get: vi.fn(async () => record({ type: 'clients', data: { name: 'Sample Client' } })),
    });
    renderDom(
      <PlatformProvider adapters={createFakePlatform()}>
        <FirmProvider me={me()} api={api}>
          <TemplateUseCard jobId={JOB} clientId={CLIENT} />
        </FirmProvider>
      </PlatformProvider>,
    );
    await waitFor(() => dom.getByTestId('tplib-used-0'));
    expect(dom.getByTestId('tplib-used-0').textContent).toContain('1');
    click('tplib-use-open');
    await waitFor(() => dom.getByTestId(`tplib-pick-${T2}`));
    click(`tplib-pick-${T2}`);
    await waitFor(() => dom.getByTestId('use-preview'));
    expect(dom.getByTestId('use-preview').textContent).toContain('File 2026');
    click('tplib-use-apply');
    await waitFor(() => dom.getByTestId('tplib-use-line'));
    expect(dom.getByTestId('tplib-use-line').textContent).toContain('2');
    const apply = calls.find((c) => c.path.endsWith('/apply'));
    expect(apply?.body).toMatchObject({ context: { 'sender.name': 'Sample Member' } });
  });

  it('previews a message and makes a draft e-mail for the typed recipient', async () => {
    const calls = bff({
      [`GET /api/firm/v1/template-library/uses?target=${JOB}`]: { items: [] },
      'GET /api/firm/v1/template-library?status=active': { items: [template()] },
      [`POST /api/firm/v1/jobs/${JOB}/templates/${T1}/render`]: {
        ...PREVIEW,
        subject: 'About Job',
        missing: [],
      },
      [`POST /api/firm/v1/jobs/${JOB}/templates/${T1}/draft-mail`]: { id: 'mail1' },
    });
    const api = fakeApi({
      get: vi.fn(async () => record({ type: 'clients', data: { name: 'Sample Client' } })),
    });
    renderDom(
      <PlatformProvider adapters={createFakePlatform()}>
        <FirmProvider me={me()} api={api}>
          <TemplateUseCard jobId={JOB} clientId={CLIENT} />
        </FirmProvider>
      </PlatformProvider>,
    );
    click('tplib-use-open');
    await waitFor(() => dom.getByTestId(`tplib-pick-${T1}`));
    click(`tplib-pick-${T1}`);
    await waitFor(() => dom.getByTestId('use-preview-subject'));
    expect(dom.getByTestId('use-preview-subject').textContent).toBe('About Job');
    type('tplib-use-to', 'client@example.test');
    click('tplib-use-draft');
    await waitFor(() => dom.getByTestId('tplib-use-line'));
    const draft = calls.find((c) => c.path.endsWith('/draft-mail'));
    expect(draft?.body).toMatchObject({ to: ['client@example.test'] });
  });

  it('is not offered when the library is off (404)', async () => {
    bff({});
    renderDom(
      <PlatformProvider adapters={createFakePlatform()}>
        <FirmProvider me={me()} api={fakeApi()}>
          <TemplateUseCard jobId={JOB} clientId={undefined} />
        </FirmProvider>
      </PlatformProvider>,
    );
    await waitFor(() => expect(dom.queryByTestId('tplib-use')).toBeNull());
  });
});
