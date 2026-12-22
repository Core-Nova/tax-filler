// @vitest-environment jsdom
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JobRequestsCard } from '../src/features/firm/components/JobRequestsCard';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import { setFlagOverride } from '../src/features/flags/useFlag';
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
const REQ = '00000000-0000-4000-8000-0000000000d1';
const SENT = '00000000-0000-4000-8000-0000000000e1';
const DONT = '00000000-0000-4000-8000-0000000000e2';
const LATER = '00000000-0000-4000-8000-0000000000e3';
const REJ = '00000000-0000-4000-8000-0000000000e4';
const LIST = `/api/firm/v1/requests?client=${CLIENT}&limit=100`;

interface Call {
  method: string;
  path: string;
  body: unknown;
  ifMatch: string | null;
}

function bff(post: { status: number; body: unknown } = { status: 200, body: {} }) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push({
      method,
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      ifMatch: new Headers(init.headers).get('if-match'),
    });
    if (method === 'GET' && path === LIST) {
      return new Response(JSON.stringify({ items: [request()], nextCursor: null }), {
        status: 200,
      });
    }
    if (method === 'POST') {
      return Promise.resolve(
        new Response(JSON.stringify(post.body), {
          status: post.status,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  });
  return calls;
}

const request = () =>
  record({
    id: REQ,
    type: 'requests',
    version: 7,
    status: { key: 'partial', label: 'Partly in', tone: 'warning' },
    data: {
      title: 'Return documents',
      clientId: CLIENT,
      jobId: JOB,
      items: [
        { id: SENT, title: 'Employer certificate', received: true, state: 'sent' },
        {
          id: DONT,
          title: 'Rent contract',
          received: false,
          state: 'dont_have',
          stateNote: 'Landlord has it',
        },
        {
          id: LATER,
          title: 'Bank statement',
          received: false,
          state: 'not_available_yet',
          availableFrom: '2027-02-15',
        },
        {
          id: REJ,
          title: 'Insurance',
          received: false,
          state: 'rejected',
          rejectReason: { code: 'unreadable', note: 'Too dark' },
        },
      ],
    },
  });

const click = (id: string) => fireEvent.click(dom.getByTestId(id));

function show(permissions: string[] = ['firm.read', 'job.write']) {
  renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={me({ permissions })} api={fakeApi()}>
        <JobRequestsCard job={{ id: JOB, clientId: CLIENT, period: '2026-11' }} />
      </FirmProvider>
    </PlatformProvider>,
  );
}

beforeEach(() => {
  setFlagOverride('portal.return_documents', true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setFlagOverride('portal.return_documents', undefined);
});

describe('the firm side of the return document lines (AF58)', () => {
  it('flag off: no state, no buttons', async () => {
    setFlagOverride('portal.return_documents', false);
    bff();
    show();
    await waitFor(() => dom.getByTestId(`jobreq-${REQ}`));
    expect(dom.queryByTestId(`ri-${SENT}`)).toBeNull();
  });

  it('shows her note, her day and the reason a file was sent back, with the state in words', async () => {
    bff();
    show();
    await waitFor(() => dom.getByTestId(`ri-${DONT}`));
    expect(dom.getByTestId(`ri-answer-${DONT}`).textContent).toContain('Landlord has it');
    expect(dom.getByTestId(`ri-answer-${LATER}`).textContent).toContain('2027');
    expect(dom.getByTestId(`ri-answer-${REJ}`).textContent).toContain('Too dark');
    expect(dom.getByTestId(`ri-state-${SENT}`).textContent).toBeTruthy();
  });

  it('accepts a sent file with If-Match on the request version', async () => {
    const calls = bff();
    show();
    await waitFor(() => dom.getByTestId(`ri-accept-${SENT}`));
    click(`ri-accept-${SENT}`);
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST')).toBe(true);
    });
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.path).toBe(`/api/firm/v1/requests/${REQ}/items/${SENT}/accept`);
    expect(post?.ifMatch).toBe('"7"');
  });

  it('reject needs a reason code, then sends code and note', async () => {
    const calls = bff();
    show();
    await waitFor(() => dom.getByTestId(`ri-reject-${SENT}`));
    click(`ri-reject-${SENT}`);
    click(`ri-send-${SENT}`);
    expect(dom.getByTestId(`ri-need-reason-${SENT}`).getAttribute('role')).toBe('alert');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    click(`ri-code-${SENT}-wrong_year`);
    fireEvent.change(dom.getByTestId(`ri-note-${SENT}`), { target: { value: 'Use 2026' } });
    click(`ri-send-${SENT}`);
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST')).toBe(true);
    });
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      code: 'wrong_year',
      note: 'Use 2026',
    });
  });

  it('reopens a line she answered, and not a sent one', async () => {
    const calls = bff();
    show();
    await waitFor(() => dom.getByTestId(`ri-reopen-${DONT}`));
    expect(dom.queryByTestId(`ri-reopen-${SENT}`)).toBeNull();
    expect(dom.getByTestId(`ri-reopen-${LATER}`)).toBeTruthy();
    click(`ri-reopen-${DONT}`);
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST')).toBe(true);
    });
    expect(calls.find((c) => c.method === 'POST')?.path).toContain(`/items/${DONT}/reopen`);
  });

  it('a 409 says the request changed and reads the list again', async () => {
    const calls = bff({ status: 409, body: { code: 'record_changed' } });
    show();
    await waitFor(() => dom.getByTestId(`ri-accept-${SENT}`));
    click(`ri-accept-${SENT}`);
    const alert = await dom.findByTestId(`ri-problem-${SENT}`);
    expect(alert.getAttribute('role')).toBe('alert');
    await waitFor(() => {
      expect(calls.filter((c) => c.method === 'GET').length).toBeGreaterThan(1);
    });
  });

  it('another failure is a plain alert', async () => {
    bff({ status: 502, body: { code: 'upstream_unavailable' } });
    show();
    await waitFor(() => dom.getByTestId(`ri-accept-${SENT}`));
    click(`ri-accept-${SENT}`);
    expect((await dom.findByTestId(`ri-problem-${SENT}`)).textContent).toBeTruthy();
  });

  it('without job.write the answers show and no button does', async () => {
    bff();
    show(['firm.read']);
    await waitFor(() => dom.getByTestId(`ri-answer-${DONT}`));
    expect(dom.queryByTestId(`ri-accept-${SENT}`)).toBeNull();
    expect(dom.queryByTestId(`ri-reopen-${DONT}`)).toBeNull();
  });
});
