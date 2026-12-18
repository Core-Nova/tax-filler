// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApprovalLinkPanel } from '../src/features/approvalLink/components/ApprovalLinkPanel';
import { LinkApprovalScreen } from '../src/features/approvalLink/components/LinkApprovalScreen';
import {
  type LinkRecord,
  canSend,
  isCode,
  isLinkToken,
  labelOf,
  latestState,
  reasonOk,
  resultKind,
  stepAfterError,
  visibleRows,
} from '../src/features/approvalLink/model/approvalLink';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { renderDom } from './dom';

vi.mock('expo-router', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

const TOKEN = 'b'.repeat(64);
const CASE = '0a1b2c3d-5555-4555-8555-000000000005';

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: { key: string; url: string; body: unknown }[];

const linkCase = {
  caseId: CASE,
  taxYear: 2025,
  country: 'BG',
  currency: 'EUR',
  version: 4,
  status: 'awaiting_client_approval',
  preparedAt: null,
  preparationId: null,
  result: { taxDue: '120.00', withheld: '150.00', result: '-30.00' },
  formRows: [
    { code: 'main.IV.tax_due', label: { bg: 'Дължим данък', en: 'Tax due' }, value: '120.00' },
    { code: 'main.IV.empty', label: { bg: 'Празен', en: 'Empty' }, value: '0.00' },
  ],
};

beforeEach(() => {
  calls = [];
  replies = {
    'GET /api/v1/me': { status: 401, body: { code: 'unauthenticated' } },
    'POST /api/v1/approval-links/open': {
      status: 200,
      body: { expiresAt: '2026-12-24T10:00:00Z', codeSent: false },
    },
    'POST /api/v1/approval-links/code': {
      status: 202,
      body: { codeExpiresAt: '2026-12-17T10:10:00Z' },
    },
    'POST /api/v1/approval-links/verify': {
      status: 200,
      body: { expiresAt: '2026-12-17T10:15:00Z' },
    },
    'GET /api/v1/approval-links/case': { status: 200, body: linkCase },
    'POST /api/v1/approval-links/decision': {
      status: 200,
      body: { caseId: CASE, decision: 'approve', status: 'approved', version: 4 },
    },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({ key, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});
afterEach(() => setFlagOverride('accountant.client_approval_link', undefined));

const called = (key: string) => calls.filter((c) => c.key === key);

const link = (over: Partial<LinkRecord>): LinkRecord => ({
  id: 'l',
  caseId: CASE,
  caseVersion: 4,
  status: 'open',
  expired: false,
  expiresAt: '2026-12-24T10:00:00Z',
  createdAt: '2026-12-17T10:00:00Z',
  ...over,
});

describe('the link model (AC07)', () => {
  it('accepts only a 64-character base64url token and a 6-digit code', () => {
    expect(isLinkToken(TOKEN)).toBe(true);
    expect(isLinkToken('short')).toBe(false);
    expect(isLinkToken(`${'a'.repeat(63)}/`)).toBe(false);
    expect(isCode(' 123456 ')).toBe(true);
    expect(isCode('12345a')).toBe(false);
  });

  it('a decline needs a reason of 1 to 500 characters', () => {
    expect(reasonOk('  ')).toBe(false);
    expect(reasonOk('wrong employer')).toBe(true);
    expect(reasonOk('x'.repeat(501))).toBe(false);
  });

  it('ends the page on the codes of a link that no longer works, and stays on any other', () => {
    expect(stepAfterError('code', 'approval_link_gone')).toBe('gone');
    expect(stepAfterError('review', 'approval_link_revoked')).toBe('gone');
    expect(stepAfterError('code', 'code_invalid')).toBe('code');
    expect(stepAfterError('start', 'code_rate_limited')).toBe('start');
  });

  it('reads the newest link: open, expired, for an older version, or none', () => {
    expect(latestState([], 4).state).toBe('none');
    expect(latestState([link({})], 4).state).toBe('open');
    expect(latestState([link({ expired: true })], 4).state).toBe('expired');
    expect(latestState([link({})], 5).state).toBe('stale');
    const older = link({ id: 'old', status: 'revoked', createdAt: '2026-12-16T10:00:00Z' });
    expect(latestState([older, link({ status: 'locked' })], 4).state).toBe('locked');
    expect(canSend('open')).toBe(false);
    expect(canSend('used')).toBe(true);
  });

  it('shows rows with a value, labels in the language, and the kind of result', () => {
    expect(visibleRows(linkCase.formRows).map((r) => r.code)).toEqual(['main.IV.tax_due']);
    expect(labelOf(linkCase.formRows[0]!, 'en')).toBe('Tax due');
    expect(labelOf({ code: 'main.x', value: '1.00' }, 'bg')).toBe('main.x');
    expect(resultKind(linkCase.result)).toBe('refund');
    expect(resultKind({ result: '0.00' })).toBe('zero');
    expect(resultKind(null)).toBe('unknown');
  });
});

describe('the client page', () => {
  it('code, then the return, then approve; the token only ever travels in a body', async () => {
    renderDom(<LinkApprovalScreen token={TOKEN} />);
    fireEvent.click(await screen.findByTestId('link-send-code'));
    fireEvent.change(await screen.findByTestId('link-code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('link-verify'));
    await waitFor(() => expect(screen.getByTestId('link-row-main.IV.tax_due')).toBeTruthy());
    expect(screen.queryByTestId('link-row-main.IV.empty')).toBeNull();
    expect(screen.getByTestId('link-result').textContent).toContain('30');
    fireEvent.click(screen.getByTestId('link-approve'));
    await waitFor(() => expect(screen.getByTestId('link-done')).toBeTruthy());
    expect(called('POST /api/v1/approval-links/verify')[0]?.body).toEqual({
      token: TOKEN,
      code: '123456',
    });
    expect(called('POST /api/v1/approval-links/decision')[0]?.body).toEqual({
      decision: 'approve',
    });
    expect(calls.every((c) => !c.url.includes(TOKEN))).toBe(true);
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe(
      'no-referrer',
    );
  });

  it('a decline sends the reason', async () => {
    replies['POST /api/v1/approval-links/open'] = {
      status: 200,
      body: { expiresAt: '2026-12-24T10:00:00Z', codeSent: true },
    };
    renderDom(<LinkApprovalScreen token={TOKEN} />);
    fireEvent.click(await screen.findByTestId('link-have-code'));
    fireEvent.change(await screen.findByTestId('link-code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('link-verify'));
    fireEvent.click(await screen.findByTestId('link-decline'));
    fireEvent.change(screen.getByTestId('link-reason'), { target: { value: 'Missing income' } });
    fireEvent.click(screen.getByTestId('link-decline-send'));
    await waitFor(() => expect(screen.getByTestId('link-done')).toBeTruthy());
    expect(called('POST /api/v1/approval-links/decision')[0]?.body).toEqual({
      decision: 'decline',
      reason: 'Missing income',
    });
    expect(called('POST /api/v1/approval-links/code')).toHaveLength(0);
  });

  it('a wrong code stays on the code step; a used or locked link ends the page', async () => {
    replies['POST /api/v1/approval-links/verify'] = { status: 400, body: { code: 'code_invalid' } };
    renderDom(<LinkApprovalScreen token={TOKEN} />);
    fireEvent.click(await screen.findByTestId('link-send-code'));
    fireEvent.change(await screen.findByTestId('link-code'), { target: { value: '000000' } });
    fireEvent.click(screen.getByTestId('link-verify'));
    await waitFor(() => expect(screen.getByTestId('link-error')).toBeTruthy());
    expect(screen.getByTestId('link-code')).toBeTruthy();
    replies['POST /api/v1/approval-links/verify'] = {
      status: 410,
      body: { code: 'approval_link_gone' },
    };
    fireEvent.click(screen.getByTestId('link-verify'));
    await waitFor(() => expect(screen.getByTestId('link-gone')).toBeTruthy());
  });

  it('a malformed token calls nothing', async () => {
    renderDom(<LinkApprovalScreen token="not-a-token" />);
    expect(await screen.findByTestId('link-gone')).toBeTruthy();
    expect(called('POST /api/v1/approval-links/open')).toHaveLength(0);
  });
});

describe("the accountant's panel", () => {
  const custodyMe = {
    status: 200,
    body: {
      id: 'u1',
      roles: ['ACCOUNTANT'],
      tier: 'accountant',
      via: 'cookie',
      csrfToken: 'csrf-1',
      acting: {
        kind: 'custody',
        grantId: null,
        workspaceId: '0a1b2c3d-1111-4111-8111-000000000001',
        clientUserId: '0a1b2c3d-3333-4333-8333-000000000003',
        expiresAt: '2026-12-17T10:05:00.000Z',
        grantExpiresAt: null,
        scopes: [],
        taxYears: [],
      },
    },
  };

  it('is hidden with the flag off', async () => {
    replies['GET /api/v1/me'] = custodyMe;
    renderDom(<ApprovalLinkPanel caseId={CASE} status="awaiting_client_approval" version={4} />);
    await waitFor(() => expect(called('GET /api/v1/me').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('link-state')).toBeNull();
  });

  it('in custody with the flag on, sends the link and shows its state', async () => {
    setFlagOverride('accountant.client_approval_link', true);
    replies['GET /api/v1/me'] = custodyMe;
    replies[`GET /api/v1/cases/${CASE}/approval-links`] = { status: 200, body: { items: [] } };
    replies[`POST /api/v1/cases/${CASE}/approval-link`] = { status: 201, body: {} };
    renderDom(<ApprovalLinkPanel caseId={CASE} status="awaiting_client_approval" version={4} />);
    fireEvent.click(await screen.findByTestId('link-send'));
    await waitFor(() => expect(called(`GET /api/v1/cases/${CASE}/approval-links`)).toHaveLength(2));
    expect(called(`POST /api/v1/cases/${CASE}/approval-link`)).toHaveLength(1);
    replies[`GET /api/v1/cases/${CASE}/approval-links`] = {
      status: 200,
      body: {
        items: [
          {
            id: 'l1',
            caseId: CASE,
            caseVersion: 4,
            status: 'open',
            expired: false,
            expiresAt: '2026-12-24T10:00:00Z',
            createdAt: '2026-12-17T10:00:00Z',
          },
        ],
      },
    };
    fireEvent.click(screen.getByTestId('link-send'));
    await waitFor(() => expect(screen.queryByTestId('link-send')).toBeNull());
    expect(screen.getByTestId('link-state').textContent).toContain('чака');
  });

  it('not in custody: nothing', async () => {
    setFlagOverride('accountant.client_approval_link', true);
    replies['GET /api/v1/me'] = {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'c' },
    };
    renderDom(<ApprovalLinkPanel caseId={CASE} status="awaiting_client_approval" version={4} />);
    await waitFor(() => expect(called('GET /api/v1/me').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('link-state')).toBeNull();
  });
});
