// @vitest-environment jsdom
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FirmMailCard } from '../src/features/firm/components/FirmMailCard';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import {
  type FirmMailSettings,
  formOf,
  formProblems,
  inputOf,
  statusTone,
} from '../src/features/firm/model/firmMail';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { fakeApi, me } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const MAILBOX = '00000000-0000-4000-8000-0000000000b1';

const settings = (over: Partial<FirmMailSettings> = {}): FirmMailSettings => ({
  configured: true,
  localPart: 'example-firm',
  displayName: 'Example Firm',
  address: 'example-firm@mail.taxfiller.localhost',
  fromAddress: 'example-firm@mail.taxfiller.localhost',
  mailboxId: MAILBOX,
  customDomain: null,
  customLocalPart: null,
  domainStatus: 'none',
  records: [],
  checkedAt: null,
  verifiedAt: null,
  updatedAt: '2026-12-18T08:00:00Z',
  ...over,
});

interface Call {
  method: string;
  path: string;
  body: unknown;
}

/** The BFF as fetch sees it: answers by `METHOD path`; an unknown path is 404 (firm mail off). */
function bff(answers: Record<string, unknown>) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push({
      method,
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const answer = answers[`${method} ${path}`];
    if (answer === undefined) return new Response('{"code":"not_found"}', { status: 404 });
    return new Response(JSON.stringify(answer), { status: 200 });
  });
  return calls;
}

function render(member = me()) {
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={member} api={fakeApi()}>
        <FirmMailCard />
      </FirmProvider>
    </PlatformProvider>,
  );
}

const partner = () => me({ roles: ['partner'], permissions: ['firm.read', 'firm.manage'] });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('firm mail: model', () => {
  it('checks the form and builds a lower-case body with nulls for empty fields', () => {
    const form = {
      ...formOf(null),
      localPart: 'Example-Firm',
      displayName: ' Example Firm ',
      customDomain: 'Example.TEST',
    };
    expect(formProblems(form)).toEqual([]);
    expect(inputOf(form)).toEqual({
      localPart: 'example-firm',
      displayName: 'Example Firm',
      mailboxId: null,
      customDomain: 'example.test',
      customLocalPart: null,
    });
    expect(
      formProblems({ ...form, localPart: 'a', displayName: '', customDomain: 'nodot' }),
    ).toEqual(['localPart', 'displayName', 'customDomain']);
    expect(statusTone('verified')).toBe('success');
    expect(statusTone('failed')).toBe('error');
  });
});

describe('firm mail: card', () => {
  it('is hidden while the firm mail is off', async () => {
    const calls = bff({});
    render(partner());
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(dom.queryByTestId('firm-mail')).toBeNull();
  });

  it('shows the address to every member and no form without firm.manage', async () => {
    bff({ 'GET /api/firm/v1/mail-settings': settings() });
    render();
    await waitFor(() => expect(dom.getByTestId('firm-mail-address')).toBeTruthy());
    expect(dom.getByTestId('firm-mail-address').textContent).toContain(
      'example-firm@mail.taxfiller.localhost',
    );
    expect(dom.queryByTestId('firm-mail-save')).toBeNull();
  });

  it('lets a partner save the address with a mailbox and a domain, then check its records', async () => {
    const pending = settings({
      customDomain: 'example.test',
      domainStatus: 'pending',
      records: [
        {
          purpose: 'spf',
          type: 'TXT',
          name: 'example.test',
          value: 'v=spf1 include:spf.example ~all',
          found: null,
        },
        {
          purpose: 'dkim',
          type: 'CNAME',
          name: 'tf202612._domainkey.example.test',
          value: 'x',
          found: null,
        },
        {
          purpose: 'dmarc',
          type: 'TXT',
          name: '_dmarc.example.test',
          value: 'v=DMARC1; p=quarantine',
          found: null,
        },
      ],
    });
    const calls = bff({
      'GET /api/firm/v1/mail-settings': settings({
        configured: false,
        localPart: null,
        address: null,
        mailboxId: null,
      }),
      'GET /api/firm/v1/mailboxes?limit=50': {
        items: [{ id: MAILBOX, data: { address: 'office@example.test' } }],
      },
      'PUT /api/firm/v1/mail-settings': pending,
      'POST /api/firm/v1/mail-settings/verify': { ...pending, domainStatus: 'failed' },
    });
    render(partner());
    await waitFor(() => expect(dom.getByTestId('firm-mail-not-set')).toBeTruthy());
    fireEvent.click(dom.getByTestId('firm-mail-save'));
    expect(dom.getByTestId('firm-mail-invalid')).toBeTruthy();
    fireEvent.change(dom.getByTestId('firm-mail-local'), { target: { value: 'example-firm' } });
    fireEvent.change(dom.getByTestId('firm-mail-name'), { target: { value: 'Example Firm' } });
    fireEvent.change(dom.getByTestId('firm-mail-domain'), { target: { value: 'example.test' } });
    await waitFor(() => expect(dom.getByTestId(`firm-mail-mailbox-${MAILBOX}`)).toBeTruthy());
    fireEvent.click(dom.getByTestId(`firm-mail-mailbox-${MAILBOX}`));
    fireEvent.click(dom.getByTestId('firm-mail-save'));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      localPart: 'example-firm',
      displayName: 'Example Firm',
      mailboxId: MAILBOX,
      customDomain: 'example.test',
      customLocalPart: null,
    });
  });

  it('shows the records and runs the check for a partner', async () => {
    const pending = settings({
      customDomain: 'example.test',
      domainStatus: 'failed',
      records: [
        { purpose: 'spf', type: 'TXT', name: 'example.test', value: 'v=spf1 ~all', found: false },
      ],
    });
    const calls = bff({
      'GET /api/firm/v1/mail-settings': pending,
      'GET /api/firm/v1/mailboxes?limit=50': { items: [] },
      'POST /api/firm/v1/mail-settings/verify': { ...pending, domainStatus: 'verified' },
    });
    render(partner());
    await waitFor(() => expect(dom.getByTestId('firm-mail-record-spf')).toBeTruthy());
    expect(dom.getByTestId('firm-mail-records').textContent).toMatch(
      /The check failed|Проверката не мина/,
    );
    fireEvent.click(dom.getByTestId('firm-mail-verify'));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  });
});
