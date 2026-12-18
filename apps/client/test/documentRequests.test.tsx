// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentRequestsSection } from '../src/features/documentRequests/components/DocumentRequestsSection';
import {
  askBody,
  askProblem,
  kindsOf,
  openItems,
} from '../src/features/documentRequests/model/documentRequests';
import { setFlagOverride } from '../src/features/flags/model/flagStore';
import { useAuth } from '../src/providers';
import type { RequiredDoc } from '../src/documents/types';
import { renderDom } from './dom';

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: { key: string; body: unknown }[];
let uploads: string[];

const CASE = 'c1';
const base = `/api/v1/cases/${CASE}/document-requests`;
const required: RequiredDoc[] = [
  {
    docType: 'sb_45_1',
    required: true,
    title: { bg: 'Служебна бележка', en: 'Employer certificate' },
  },
  { docType: 'donation', required: false, title: { bg: 'Дарение', en: 'Donation' } },
];
const item = (id: string, docType: string, status = 'requested', note?: string) => ({
  id,
  docType,
  status,
  updatedAt: '2026-12-01T10:00:00Z',
  ...(note ? { note } : {}),
});
const request = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  caseId: CASE,
  requestedBy: 'acc-1',
  status: 'open',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  items: [
    item('i1', 'sb_45_1', 'requested', 'From the second employer'),
    item('i2', 'donation', 'received'),
  ],
  ...over,
});
const meBody = (extra: Record<string, unknown> = {}) => ({
  status: 200,
  body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1', ...extra },
});
const acting = {
  grantId: 'g',
  clientUserId: 'cu',
  expiresAt: '2026-12-10T10:05:00.000Z',
  grantExpiresAt: null,
  scopes: ['case:read', 'filing:prepare'],
  taxYears: [2026],
};

beforeEach(() => {
  calls = [];
  uploads = [];
  setFlagOverride('accountant.network', true);
  replies = {
    'GET /api/v1/me': meBody(),
    [`GET ${base}`]: { status: 200, body: { requests: [request()] } },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

afterEach(() => setFlagOverride('accountant.network', undefined));

function Section() {
  const { api } = useAuth();
  return (
    <DocumentRequestsSection
      api={api}
      caseId={CASE}
      required={required}
      revision={0}
      onUpload={(docType) => uploads.push(docType)}
    />
  );
}

const render = () => renderDom(<Section />);
const called = (key: string) => calls.filter((c) => c.key === key);

describe('document requests model (N12)', () => {
  it('lists the waiting items of open requests, oldest first', () => {
    const older = request({
      id: 'r0',
      createdAt: '2026-11-01T10:00:00Z',
      items: [item('i0', 'other')],
    });
    const closed = request({ id: 'r9', status: 'cancelled' });
    const open = openItems([request(), closed, older] as never);
    expect(open.map((o) => o.item.id)).toEqual(['i0', 'i1']);
  });

  it('checks the checklist and builds the body with the one note on each kind', () => {
    expect(askProblem([], '')).toBe('requests.ask.none');
    expect(askProblem(['other'], 'x'.repeat(201))).toBe('requests.ask.long');
    expect(askProblem(['other'], ' ok ')).toBeNull();
    expect(askBody(['sb_45_1', 'other'], ' Acme ')).toEqual({
      items: [
        { docType: 'sb_45_1', note: 'Acme' },
        { docType: 'other', note: 'Acme' },
      ],
    });
    expect(askBody(['other'], '  ')).toEqual({ items: [{ docType: 'other' }] });
    expect(
      kindsOf([
        { docType: 'a', title: 'A' },
        { docType: 'a', title: 'A' },
      ]),
    ).toHaveLength(1);
  });
});

describe('document requests on the documents screen (N12)', () => {
  it('the client sees what the accountant asked for, uploads one and says they do not have it', async () => {
    replies[`POST ${base}/r1/items/i1/dismiss`] = {
      status: 200,
      body: request({ status: 'complete' }),
    };
    render();
    await waitFor(() => expect(screen.getByTestId('requests-client')).toBeTruthy());
    expect(screen.getByTestId('requests-client').textContent).toContain('Служебна бележка');
    expect(screen.getByTestId('requests-client').textContent).toContain('From the second employer');
    // a received item is not listed for the client any more
    expect(screen.queryByTestId('requests-item-i2')).toBeNull();
    fireEvent.click(screen.getByTestId('requests-upload-i1'));
    expect(uploads).toEqual(['sb_45_1']);

    fireEvent.click(screen.getByTestId('requests-dont-have-i1'));
    await waitFor(() => expect(called(`POST ${base}/r1/items/i1/dismiss`)).toHaveLength(1));
    expect(called(`POST ${base}/r1/items/i1/dismiss`)[0]!.body).toEqual({ reason: 'dont_have' });
    expect(screen.queryByTestId('requests-ask-open')).toBeNull();
  });

  it('the accountant acting for the client ticks kinds, adds a note and sends', async () => {
    replies['GET /api/v1/me'] = meBody({ roles: ['ACCOUNTANT'], acting });
    replies[`POST ${base}`] = { status: 201, body: request() };
    render();
    await waitFor(() => expect(screen.getByTestId('requests-ask-open')).toBeTruthy());
    expect(screen.getByTestId('requests-sent').textContent).toContain('Получен');
    expect(screen.queryByTestId('requests-client')).toBeNull();
    fireEvent.click(screen.getByTestId('requests-ask-open'));
    fireEvent.click(screen.getByTestId('requests-ask-submit'));
    expect(screen.getByTestId('requests-ask-error').textContent).toContain('поне един');
    expect(called(`POST ${base}`)).toHaveLength(0);

    fireEvent.click(screen.getByTestId('requests-kind-donation'));
    fireEvent.change(screen.getByTestId('requests-note'), { target: { value: 'For 2026' } });
    fireEvent.click(screen.getByTestId('requests-ask-submit'));
    await waitFor(() => expect(screen.getByTestId('requests-sent-done')).toBeTruthy());
    expect(called(`POST ${base}`)[0]!.body).toEqual({
      items: [{ docType: 'donation', note: 'For 2026' }],
    });
  });

  it('the accountant withdraws, and a refusal is shown in words', async () => {
    replies['GET /api/v1/me'] = meBody({ roles: ['ACCOUNTANT'], acting });
    replies[`POST ${base}/r1/cancel`] = { status: 403, body: { code: 'not_requester' } };
    render();
    await waitFor(() => expect(screen.getByTestId('requests-withdraw-r1')).toBeTruthy());
    fireEvent.click(screen.getByTestId('requests-withdraw-r1'));
    fireEvent.click(screen.getByTestId('confirm-requests-withdraw-r1-yes'));
    fireEvent.click(await screen.findByTestId('requests-ask-open'));
    await waitFor(() =>
      expect(screen.getByTestId('requests-ask-error').textContent).toContain('оттегли'),
    );
  });

  it('shows nothing with the flag off, and says so when the list cannot be loaded', async () => {
    setFlagOverride('accountant.network', false);
    const off = render();
    await waitFor(() => expect(called('GET /api/v1/me').length).toBeGreaterThan(0));
    expect(called(`GET ${base}`)).toHaveLength(0);
    off.unmount();

    setFlagOverride('accountant.network', true);
    replies[`GET ${base}`] = { status: 500, body: { code: 'upstream_error' } };
    render();
    await waitFor(() => expect(screen.getByTestId('requests-load-failed')).toBeTruthy());
  });
});
