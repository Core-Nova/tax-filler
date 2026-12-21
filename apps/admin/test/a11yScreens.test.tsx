import { fireEvent, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Handler, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

const SLOW = { timeout: 4000 };
const ID = '11111111-1111-1111-1111-111111111111';
const REQ = '00000000-0000-4000-8000-000000000001';
const CASE_ID = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
const T = '2026-12-01T10:00:00Z';
const FAR = '2099-01-01T00:00:00Z';

/** Roles with a name of their own in the accessibility tree; each needs a non-empty accessible name. */
const NAMED_ROLES = [
  'button',
  'link',
  'textbox',
  'combobox',
  'checkbox',
  'radio',
  'spinbutton',
  'searchbox',
  'switch',
] as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 1, 12) });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

async function axeViolations(): Promise<string[]> {
  // jsdom has no layout or painting, so colour contrast cannot be computed here.
  // The sandboxed e-mail preview frame is another document that jsdom cannot hand to axe; its title is checked below.
  const results = await axe.run(
    { include: [document.body], exclude: [['iframe']] },
    { rules: { 'color-contrast': { enabled: false } } },
  );
  return results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  );
}

function unnamedControls(): string[] {
  return NAMED_ROLES.flatMap((role) => {
    const all = screen.queryAllByRole(role);
    const named = screen.queryAllByRole(role, { name: /\S/ });
    return all.filter((el) => !named.includes(el)).map((el) => `${role}: ${el.outerHTML}`);
  });
}

function unlabelledFields(): string[] {
  const fields = Array.from(document.querySelectorAll('input, select, textarea')).filter(
    (el) => el.getAttribute('type') !== 'hidden',
  );
  return fields
    .filter((el) => (el as HTMLInputElement).labels?.length === 0 && !el.getAttribute('aria-label'))
    .map((el) => el.outerHTML);
}

function framesWithoutTitle(): string[] {
  return Array.from(document.querySelectorAll('iframe'))
    .filter((frame) => !frame.getAttribute('title')?.trim())
    .map((frame) => frame.outerHTML.slice(0, 80));
}

function tablesWithoutHeaders(): string[] {
  return screen
    .queryAllByRole('table')
    .filter((table) => within(table).queryAllByRole('columnheader').length === 0)
    .map((table) => table.outerHTML.slice(0, 80));
}

function dialogsWithoutTitle(): string[] {
  return screen
    .queryAllByRole('dialog')
    .filter(
      (dialog) =>
        !dialog.getAttribute('aria-label') || within(dialog).queryAllByRole('heading').length === 0,
    )
    .map((dialog) => dialog.outerHTML.slice(0, 80));
}

/** The checks every screen has to pass: axe, names, labels, table headers, dialog titles, one h1. */
async function expectAccessibleScreen(): Promise<void> {
  expect(await axeViolations()).toEqual([]);
  expect(unnamedControls()).toEqual([]);
  expect(unlabelledFields()).toEqual([]);
  expect(tablesWithoutHeaders()).toEqual([]);
  expect(dialogsWithoutTitle()).toEqual([]);
  expect(framesWithoutTitle()).toEqual([]);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
}

// ---- synthetic data -------------------------------------------------------------------------

const rule = { everyone: false, percentage: null, allowList: [], roles: [], variant: null };
const flagItem = (key: string, extra = {}, current: unknown = null) => ({
  flag: {
    key,
    description: `About ${key}`,
    owner: 'documents',
    type: 'boolean',
    default: false,
    client: true,
    removeBy: '2099-01-01',
    variants: [],
    rule: current,
    ...extra,
  },
  effective: false,
  updatedBy: null,
  updatedAt: null,
});

const FLAGS = [
  flagItem('documents.qr_handoff'),
  flagItem('questionnaire.guide', {}, { ...rule, percentage: 25, roles: ['ADMIN'] }),
  flagItem(
    'accountant.network',
    { type: 'variant', variants: ['a', 'b'] },
    { ...rule, everyone: true },
  ),
];

const flagsApi: Handler = (url) => {
  if (url === '/api/admin/flags')
    return { status: 200, body: { environment: 'dev', flags: FLAGS } };
  if (url.endsWith('/history')) {
    return {
      status: 200,
      body: [{ id: 1, changedBy: 'admin-9', changedAt: T, oldRule: null, newRule: rule }],
    };
  }
  return undefined;
};

const adminUser = (extra = {}) => ({
  id: ID,
  email: 'ana@example.test',
  status: 'active',
  roles: ['TAX_USER'],
  createdAt: '2026-01-01T10:00:00Z',
  lastSignInAt: '2026-11-10T08:00:00Z',
  mfaEnabled: false,
  signInMethods: ['password'],
  ...extra,
});

const usersApi: Handler = (url) => {
  if (url.startsWith('/api/admin/users?email=')) {
    return { status: 200, body: { users: [adminUser()] } };
  }
  if (url.endsWith('/sessions')) {
    return {
      status: 200,
      body: { sessions: [{ id: 's1', createdAt: T, lastSeenAt: '2026-12-01T11:00:00Z' }] },
    };
  }
  return undefined;
};

const applicant = {
  userId: ID,
  email: 'applicant@example.test',
  displayName: 'Sample Applicant',
  registrationNumber: 'REG-0001',
  status: 'pending',
  submittedAt: T,
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
};

const accountantsApi: Handler = (url) =>
  url.startsWith('/api/admin/accountants?status=')
    ? { status: 200, body: { items: url.endsWith('pending') ? [applicant] : [] } }
    : undefined;

const session = (status: string, extra = {}) => ({
  id: REQ,
  ticket: 'T-1042',
  reason: 'user_request',
  requestedBy: 'support-1',
  userId: ID,
  status,
  decidedBy: null,
  createdAt: T,
  decidedAt: null,
  openedAt: null,
  expiresAt: null,
  endedAt: null,
  ...extra,
});

const breakGlassApi: Handler = (url) => {
  const base = '/api/admin/break-glass';
  if (!url.startsWith(base)) return undefined;
  if (url === `${base}/mine`) {
    return {
      status: 200,
      body: {
        items: [
          session('pending'),
          session('approved', {
            id: '00000000-0000-4000-8000-000000000009',
            decidedBy: 'admin-2',
            decidedAt: T,
          }),
        ],
      },
    };
  }
  if (url === `${base}/pending`) return { status: 200, body: { items: [session('pending')] } };
  if (url === `${base}/active`) return { status: 404, body: { code: 'break_glass_not_open' } };
  if (url.endsWith('/open')) {
    const open = { id: REQ, userId: ID, ticket: 'T-1042', reason: 'user_request', expiresAt: FAR };
    return { status: 200, body: open };
  }
  if (url.endsWith('/cases')) {
    return { status: 200, body: [{ id: CASE_ID, taxYear: 2025, status: 'in_progress' }] };
  }
  if (url.endsWith('/answers')) {
    const current = { id: CASE_ID, taxYear: 2025, status: 'in_progress', currency: 'BGN' };
    return { status: 200, body: { case: current, answers: { has_salary: true } } };
  }
  if (url.endsWith('/documents')) {
    const doc = { documentId: 'd1', docType: 'income_certificate', source: 'SCANNED' };
    return { status: 200, body: { documents: [{ ...doc, status: 'confirmed', at: T }] } };
  }
  return undefined;
};

const usageApi: Handler = (url) => {
  if (!url.startsWith('/api/admin/usage/')) return undefined;
  if (url.startsWith('/api/admin/usage/summary')) {
    const periods = {
      today: { signups: 3, scans_read: 1, scans_failed: 1 },
      '7d': { signups: 20, verified: 15, scans_read: 5, scans_needs_review: 2 },
      '30d': { signups: 1234, cases_started: 80, emails_sent: 500, emails_failed: 4 },
    };
    return { status: 200, body: { periods } };
  }
  if (url.startsWith('/api/admin/usage/daily')) {
    const days = [
      { day: '2026-11-01', metrics: { signups: 2, scans_read: 6, scans_failed: 1 } },
      { day: '2026-11-02', metrics: { signups: 5, fields_confirmed: 40, fields_corrected: 10 } },
    ];
    return { status: 200, body: { days } };
  }
  const steps = [
    { step: 'signups', count: 200 },
    { step: 'verified', count: 150 },
    { step: 'first_answers', count: 75 },
    { step: 'documents_started', count: 30 },
    { step: 'review_opened', count: 0 },
    { step: 'prepared', count: 0 },
  ];
  return { status: 200, body: { steps } };
};

const svc = (service: string, drift = false) => ({
  service,
  status: 'up',
  version: '1.4.0',
  commit: 'aaa1111bbbb',
  builtAt: T,
  drift,
});

const systemApi: Handler = (url) =>
  url === '/api/admin/system/versions'
    ? {
        status: 200,
        body: { environment: 'prod', drift: true, services: [svc('bff'), svc('tax-engine', true)] },
      }
    : undefined;

const pack = (id: string, packVersion: string, status: string, served: boolean) => ({
  id,
  country: 'BG',
  taxYear: 2026,
  packVersion,
  checksum: 'a'.repeat(64),
  status,
  effectiveStatus: status,
  served,
  source: served ? 'image' : 'bundle',
  opensAt: null,
  closesAt: null,
  createdAt: T,
  statusChangedAt: T,
  publishedBy: null,
  publishedAt: null,
  approvedBy: null,
  approvedAt: null,
});

const packChange = (id: string, requestedBy: string, state: string) => ({
  id,
  packId: ID,
  country: 'BG',
  taxYear: 2026,
  packVersion: '2026.0.15',
  kind: 'publish',
  fromStatus: 'draft',
  toStatus: 'open',
  opensAt: null,
  closesAt: null,
  requestedBy,
  requestedAt: T,
  state,
  decidedBy: state === 'pending' ? null : 'admin-2',
  decidedAt: state === 'pending' ? null : T,
});

const packsApi: Handler = (url) =>
  url === '/api/admin/packs'
    ? {
        status: 200,
        body: {
          packs: [pack(REQ, '2026.0.17', 'open', true), pack(ID, '2026.0.15', 'draft', false)],
          changes: [
            packChange('00000000-0000-4000-8000-000000000002', 'admin-2', 'pending'),
            packChange('00000000-0000-4000-8000-000000000003', 'admin-1', 'approved'),
          ],
          released: [
            { country: 'BG', taxYear: 2026, packVersion: '2026.0.16', checksum: 'b'.repeat(64) },
          ],
        },
      }
    : undefined;

const templatesApi: Handler = (url) => {
  if (url === '/api/admin/templates') {
    const link = { name: 'link', kind: 'link', sample: 'https://app.example.test/verify' };
    return {
      status: 200,
      body: {
        items: [
          {
            name: 'verify_email',
            category: 'transactional',
            locales: ['bg', 'en'],
            params: [link],
          },
          { name: 'password_reset', category: 'security', locales: ['bg', 'en'], params: [] },
        ],
      },
    };
  }
  const match = /^\/api\/admin\/templates\/([a-z_]+)\/(bg|en)$/.exec(url);
  if (!match) return undefined;
  const html = '<p>Sample HTML</p>';
  return {
    status: 200,
    body: { name: match[1], locale: match[2], subject: 'Sample subject', html, text: 'Sample' },
  };
};

const auditEntry = (n: number) => ({
  decisionId: `00000000-0000-4000-8000-00000000000${n}`,
  time: '2026-12-01T10:00:05.123Z',
  actor: { relationship: 'staff', bundle: 'ADMIN', id: `staff-${n}` },
  service: 'admin-service',
  permission: 'admin.flags.write',
  resourceType: 'flag',
  result: 'allow',
  clientId: null,
});

const auditApi: Handler = (url) =>
  url.startsWith('/api/admin/audit')
    ? { status: 200, body: { items: [auditEntry(1), auditEntry(2)], nextCursor: 'c1' } }
    : undefined;

const helpApi: Handler = (url) => {
  if (url === '/api/admin/help/articles') {
    const article = { id: ID, slug: 'upload-a-document', language: 'bg', category: 'documents' };
    const rest = { title: 'Sample article', status: 'draft', updatedAt: T };
    return { status: 200, body: { articles: [{ ...article, ...rest }] } };
  }
  if (url.startsWith('/api/admin/support/requests?')) {
    const row = { id: REQ, userId: 'user-1', category: 'account', status: 'open' };
    return {
      status: 200,
      body: { requests: [{ ...row, createdAt: T, updatedAt: T, replyCount: 0 }] },
    };
  }
  return undefined;
};

const refundsApi: Handler = (url) => {
  if (!url.startsWith('/api/admin/plan-refunds')) return undefined;
  const refund = { amount: '30.00', currency: 'EUR' };
  const item = { id: REQ, accountId: ID, planKey: 'test-plan', price: refund, status: 'withdrawn' };
  const rest = { concludedAt: T, withdrawnAt: T, refund, refundStatus: 'owed' };
  return { status: 200, body: { items: [{ ...item, ...rest }], nextCursor: null } };
};

const API = [
  refundsApi,
  helpApi,
  flagsApi,
  usersApi,
  accountantsApi,
  breakGlassApi,
  usageApi,
  systemApi,
  packsApi,
  templatesApi,
  auditApi,
];

// ---- tests ----------------------------------------------------------------------------------

describe('sign-in and session states', () => {
  it('the sign-in problem notice has a name, one h1 and a labelled button', async () => {
    window.history.replaceState({}, '', '/?signin_error=not_admin');
    mockFetch((url) => (url === '/api/admin/me' ? { status: 401 } : undefined));
    renderApp();
    await screen.findByRole('heading', { level: 1, name: 'Sign-in problem' });
    await expectAccessibleScreen();
  });

  it('the signed-out notice after sign-out is accessible', async () => {
    mockFetch(signedInAs('ADMIN'), (url) =>
      url === '/api/admin/auth/logout' ? { status: 204 } : undefined,
    );
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { level: 1, name: 'You are signed out' });
    await expectAccessibleScreen();
  });

  it('the unreachable-service notice is accessible', async () => {
    mockFetch((url) => (url === '/api/admin/me' ? { status: 503 } : undefined));
    renderApp();
    await screen.findByRole('heading', { level: 1, name: 'The admin service is not reachable' });
    await expectAccessibleScreen();
  });

  it('the no-access notice for an account without an admin role is accessible', async () => {
    mockFetch(signedInAs('TAX_USER'));
    renderApp();
    await screen.findByRole('heading', { level: 1, name: 'No access' });
    await expectAccessibleScreen();
  });
});

describe('admin screens', () => {
  /** name, role, path, h1, text that only shows once the data has arrived */
  const screens: [string, string, string, string, string | RegExp][] = [
    ['overview', 'ADMIN', '/', 'Overview', 'Sign-ups'],
    ['overview for support', 'SUPPORT', '/', 'Overview', 'Emergency access'],
    ['flags list', 'ADMIN', '/flags', 'Feature flags', 'documents.qr_handoff'],
    ['users', 'SUPPORT', '/users', 'Users', 'Email address'],
    ['accountants', 'ADMIN', '/accountants', 'Accountants', 'Sample Applicant'],
    [
      'emergency access for support',
      'SUPPORT',
      '/emergency-access',
      'Emergency access',
      'Send request',
    ],
    ['emergency access for admin', 'ADMIN', '/emergency-access', 'Emergency access', 'Approve'],
    ['usage', 'ADMIN', '/usage', 'Usage', 'Documents started'],
    ['reports', 'ANALYST', '/reports', 'Reports', 'Reports'],
    ['email templates', 'ADMIN', '/email', 'Email templates', 'verify_email'],
    ['system versions', 'ADMIN', '/system', 'System', 'tax-engine'],
    ['rule packs', 'ADMIN', '/rule-packs', 'Rule packs', '2026.0.17'],
    ['audit list', 'ADMIN', '/audit', 'Audit', 'staff-1'],
    ['help articles', 'ADMIN', '/help-articles', 'Help articles', 'Sample article'],
    ['support inbox', 'SUPPORT', '/support', 'Support inbox', 'user-1'],
    ['refunds', 'ADMIN', '/refunds', 'Refunds', 'Owed'],
    ['not available', 'ANALYST', '/flags', 'Not available', 'Your role cannot open this section.'],
  ];

  it.each(screens)(
    '%s passes the accessibility checks',
    async (_name, role, path, title, ready) => {
      mockFetch(signedInAs(role), ...API);
      renderApp(path);
      await screen.findByRole('heading', { level: 1, name: title }, SLOW);
      await screen.findAllByText(ready, {}, SLOW);
      await expectAccessibleScreen();
    },
  );
});

describe('screens reached by an action', () => {
  it('a found account with its sessions table and the confirm dialog', async () => {
    mockFetch(signedInAs('SUPPORT'), ...API);
    renderApp('/users');
    fireEvent.change(await screen.findByLabelText('Email address', {}, SLOW), {
      target: { value: 'ana@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const card = await screen.findByRole('region', { name: /^Account / }, SLOW);
    await within(card).findByRole('table', { name: 'Open sessions' }, SLOW);
    await expectAccessibleScreen();
    fireEvent.click(within(card).getByRole('button', { name: /^Lock/ }));
    await screen.findByRole('dialog', { name: /^Lock / });
    await expectAccessibleScreen();
  });

  it('the account card for an administrator with the roles editor', async () => {
    mockFetch(signedInAs('ADMIN'), ...API);
    renderApp('/users');
    fireEvent.change(await screen.findByLabelText('Email address', {}, SLOW), {
      target: { value: 'ana@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const card = await screen.findByRole('region', { name: /^Account / }, SLOW);
    await within(card).findByRole('table', { name: 'Open sessions' }, SLOW);
    await expectAccessibleScreen();
  });

  it('the flag editor drawer, its history and the confirm dialog', async () => {
    mockFetch(signedInAs('ADMIN'), ...API);
    renderApp('/flags');
    fireEvent.click(await screen.findByRole('button', { name: 'accountant.network' }, SLOW));
    const drawer = await screen.findByRole('dialog', { name: 'Flag accountant.network' });
    await within(drawer).findByText('admin-9', {}, SLOW);
    await expectAccessibleScreen();
    fireEvent.click(within(drawer).getByRole('checkbox', { name: /everyone/i }));
    fireEvent.click(within(drawer).getByRole('button', { name: /^Save|Review/ }));
    await screen.findByRole('dialog', { name: /^(Save|Change|Confirm)/ });
    await expectAccessibleScreen();
  });

  it('the accountant decision dialog with its reason field', async () => {
    mockFetch(signedInAs('ADMIN'), ...API);
    renderApp('/accountants');
    const row = await screen.findByTestId('accountant-row', {}, SLOW);
    fireEvent.click(within(row).getByRole('button', { name: 'Reject' }));
    await screen.findByRole('dialog');
    await expectAccessibleScreen();
  });

  it('the rule pack confirm dialog', async () => {
    mockFetch(signedInAs('ADMIN'), ...API);
    renderApp('/rule-packs');
    const row = await screen.findByTestId('pending-change', {}, SLOW);
    fireEvent.click(within(row).getByText('Approve'));
    await screen.findByRole('dialog');
    await expectAccessibleScreen();
  });

  it('the email template preview with its language, frame and test send', async () => {
    mockFetch(signedInAs('ADMIN'), ...API);
    renderApp('/email');
    fireEvent.click(
      (await screen.findAllByRole('button', { name: 'Preview' }, SLOW))[0] as HTMLElement,
    );
    await screen.findByTestId('subject', {}, SLOW);
    await expectAccessibleScreen();
  });

  it('the mark-as-paid dialog with its reference field', async () => {
    mockFetch(signedInAs('ADMIN'), ...API);
    renderApp('/refunds');
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as paid' }, SLOW));
    await screen.findByRole('dialog', { name: 'Mark refund as paid' });
    await expectAccessibleScreen();
  });

  it('the read-only case view of an opened emergency access', async () => {
    mockFetch(signedInAs('SUPPORT'), ...API);
    renderApp('/emergency-access');
    const rows = await screen.findAllByTestId('my-request', {}, SLOW);
    fireEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: 'Open' }));
    fireEvent.click(await screen.findByRole('button', { name: /2025/ }, SLOW));
    await screen.findByTestId('case-view', {}, SLOW);
    await expectAccessibleScreen();
  });
});
