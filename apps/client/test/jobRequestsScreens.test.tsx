// @vitest-environment jsdom
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JobRequestsCard } from '../src/features/firm/components/JobRequestsCard';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import { PortalRequestsApiContext } from '../src/features/portal/api/portalRequestsApi';
import { DocumentsScreen } from '../src/features/portal/components/DocumentsScreen';
import type { Checklist } from '../src/features/portal/model/requests';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform, fakeFile } from '../src/platform/testing';
import { renderDom } from './dom';
import { fakeApi, me, record } from './firmFixtures';
import { fakePortalApi, page, renderPortal } from './portalFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const JOB = '00000000-0000-4000-8000-0000000000b1';
const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const REQ = '00000000-0000-4000-8000-0000000000d1';
const L1 = '00000000-0000-4000-8000-0000000000e1';
const L2 = '00000000-0000-4000-8000-0000000000e2';

interface Call {
  method: string;
  path: string;
  body: unknown;
  key: string | null;
}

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
      key: headers.get('idempotency-key'),
    });
    const answer = answers[`${method} ${path}`];
    if (answer === undefined) return new Response('{}', { status: 404 });
    if (answer === 202) return new Response(null, { status: 202 });
    return new Response(JSON.stringify(answer), { status: method === 'POST' ? 201 : 200 });
  });
  return calls;
}

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });

beforeEach(() => vi.useRealTimers());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LIST = `/api/firm/v1/requests?client=${CLIENT}&limit=100`;
const sent = (over: Record<string, unknown> = {}) =>
  record({
    id: REQ,
    type: 'requests',
    status: { key: 'partial', label: 'Partly in', tone: 'warning' },
    data: {
      title: 'November documents',
      clientId: CLIENT,
      jobId: JOB,
      sentOn: '2026-12-01',
      items: [
        {
          id: L1,
          title: 'Bank statements',
          kind: 'bank_statements',
          period: '2026-11',
          received: true,
        },
        { id: L2, title: 'Sales invoices', kind: 'sales_invoices', received: false },
      ],
      ...over,
    },
  });

const renderCard = () =>
  renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={me()} api={fakeApi()}>
        <JobRequestsCard job={{ id: JOB, clientId: CLIENT, entityId: 'e1', period: '2026-11' }} />
      </FirmProvider>
    </PlatformProvider>,
  );

describe('the job card of document requests (AF09)', () => {
  it('shows each line with its status and progress, and nudges now', async () => {
    const calls = bff({
      [`GET ${LIST}`]: { items: [sent()], nextCursor: null },
      [`POST /api/firm/v1/requests/${REQ}/remind`]: 202,
    });
    renderCard();
    await waitFor(() => dom.getByTestId(`jobreq-${REQ}`));
    expect(dom.getByTestId(`jobreq-status-${REQ}`).textContent).toContain('1');
    expect(dom.getByTestId(`jobreq-${REQ}`).textContent).toContain('01.12.2026');
    expect(dom.getByTestId(`jobreq-line-${L1}`).textContent).toContain('✓');
    expect(dom.getByTestId(`jobreq-line-${L2}`).textContent).toContain('○');
    click(`jobreq-nudge-${REQ}`);
    await waitFor(() => dom.getByTestId('jobreq-line'));
    expect(
      calls.some((c) => c.method === 'POST' && c.path === `/api/firm/v1/requests/${REQ}/remind`),
    ).toBe(true);
  });

  it('sends a new request for the job with its kind and period, then asks the list again', async () => {
    const calls = bff({
      [`GET ${LIST}`]: { items: [], nextCursor: null },
      'POST /api/firm/v1/requests': sent(),
    });
    renderCard();
    await waitFor(() => dom.getByTestId('jobreq-none'));
    click('jobreq-open');
    expect((dom.getByTestId('jobreq-line-period-0') as HTMLInputElement).value).toBe('2026-11');
    click('jobreq-send');
    expect(dom.getByTestId('jobreq-line').textContent).toBeTruthy();
    type('jobreq-title', 'November documents');
    type('jobreq-line-title-0', 'Bank statements');
    click('jobreq-kind-0-bank_statements');
    click('jobreq-send');
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.key).toBeTruthy();
    expect(post.body).toMatchObject({
      clientId: CLIENT,
      jobId: JOB,
      entityIds: ['e1'],
      items: [{ title: 'Bank statements', kind: 'bank_statements', period: '2026-11' }],
    });
    await waitFor(() => expect(calls.filter((c) => c.path === LIST).length).toBeGreaterThan(1));
  });

  it('is not shown when the requests cannot be read', async () => {
    bff({});
    renderCard();
    await waitFor(() => expect(dom.queryByTestId('jobreq')).toBeNull());
  });
});

const checklist = (over: Partial<Checklist> = {}): Checklist => ({
  id: REQ,
  clientId: CLIENT,
  title: 'November documents',
  status: 'partial',
  progress: { received: 1, required: 2 },
  lines: [
    {
      id: L1,
      title: 'Bank statements',
      kind: 'bank_statements',
      period: '2026-11',
      required: true,
      received: true,
    },
    { id: L2, title: 'Sales invoices', note: 'with VAT', required: true, received: false },
  ],
  ...over,
});

/** The same request once the last line has a file. */
const done = (): Checklist => {
  const open = checklist();
  return {
    ...open,
    status: 'complete',
    progress: { received: 2, required: 2 },
    lines: open.lines.map((l) => ({ ...l, received: true })),
  };
};

describe('the portal checklist (AF09)', () => {
  it('shows progress, uploads against a line and asks the list again', async () => {
    const platform = createFakePlatform();
    const list = vi
      .fn()
      .mockResolvedValueOnce({ items: [checklist()] })
      .mockResolvedValue({ items: [done()] });
    const uploadTarget = vi.fn(async (..._args: unknown[]) => ({
      uploadUrl: 'https://store.example.test/put',
      expiresAt: 'x',
      fileId: 'file-1',
    }));
    const api = fakePortalApi({
      documents: vi.fn(async () => page([])),
      home: vi.fn(async () => ({ todos: [] })),
      uploadTarget,
      putBytes: vi.fn(async () => undefined),
      completeUpload: vi.fn(async () => ({}) as never),
    });
    renderPortal(
      <PortalRequestsApiContext.Provider value={{ list }}>
        <DocumentsScreen />
      </PortalRequestsApiContext.Provider>,
      api,
      [],
      platform,
    );
    await waitFor(() => dom.getByTestId(`checklist-${REQ}`));
    expect(dom.getByTestId(`checklist-progress-${REQ}`).textContent).toContain('1');
    expect(dom.getByTestId(`checklist-received-${L1}`)).toBeTruthy();
    expect(dom.queryByTestId(`file-${L1}`)).toBeNull();
    platform.next.pickedFile = fakeFile('invoices.pdf', 'abc');
    click(`file-${L2}`);
    await waitFor(() => expect(uploadTarget).toHaveBeenCalled());
    expect(uploadTarget.mock.calls[0]?.[0]).toEqual({ requestId: REQ, itemId: L2 });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await waitFor(() => dom.getByTestId(`checklist-received-${L2}`));
    expect(dom.queryByTestId(`file-${L2}`)).toBeNull();
  });

  it('shows no checklist when the firm does not offer them', async () => {
    const list = vi.fn().mockRejectedValue(new Error('404'));
    renderPortal(
      <PortalRequestsApiContext.Provider value={{ list }}>
        <DocumentsScreen />
      </PortalRequestsApiContext.Provider>,
      fakePortalApi({
        documents: vi.fn(async () => page([])),
        home: vi.fn(async () => ({ todos: [] })),
      }),
    );
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(dom.queryByTestId('checklists')).toBeNull();
  });
});
