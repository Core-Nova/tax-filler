// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AcceptInvitationScreen } from '../src/features/delegation/components/AcceptInvitationScreen';
import { ActingBanner } from '../src/features/delegation/components/ActingBanner';
import { ClientsScreen } from '../src/features/delegation/components/ClientsScreen';
import { DelegationsScreen } from '../src/features/delegation/components/DelegationsScreen';
import { addMonths, dayOf } from '../src/features/delegation/model/delegation';
import { renderDom } from './dom';

// Only the date is fixed, so a test gives the same result at any hour; timers stay real.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

const ACCOUNTANT = '0b7c4a52-2f1e-4d8a-9b3c-5e6f7a8b9c0d';
const CLIENT = '5d1e9f30-7a42-4b6c-8d2e-1f3a4b5c6d7e';
const GRANT = '11111111-1111-4111-8111-111111111111';
const INVITATION = '22222222-2222-4222-8222-222222222222';

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: { key: string; body: unknown }[];

const me = (extra: Record<string, unknown> = {}) => ({
  status: 200,
  body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1', ...extra },
});

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  router.push.mockClear();
  replies = { 'GET /api/v1/me': me() };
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

const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } });
const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const called = (key: string) => calls.filter((c) => c.key === key);

const grantOf = (extra: Record<string, unknown> = {}) => ({
  id: GRANT,
  clientUserId: 'u1',
  accountantUserId: ACCOUNTANT,
  scopes: ['case:read', 'filing:prepare'],
  taxYears: [2026],
  countries: ['BG'],
  expiresAt: '2027-03-31T21:00:00.000Z',
  status: 'active',
  createdAt: '2026-12-01T10:00:00.000Z',
  revokedAt: null,
  ...extra,
});
const invitationOf = () => ({
  id: INVITATION,
  status: 'open',
  scopes: ['case:read'],
  taxYears: [2025, 2026],
  countries: ['BG'],
  grantExpiresAt: '2027-02-28T22:00:00.000Z',
  expiresAt: '2026-12-17T10:00:00.000Z',
  createdAt: '2026-12-10T10:00:00.000Z',
});

/** An open 2026 pack of [country] as the registry lists it. */
const openPack = (country: string) => ({
  country,
  taxYear: 2026,
  packVersion: '2026.0.1',
  status: 'open',
  currency: 'EUR',
  languages: ['bg'],
});

describe('countries of an invitation (AC05)', () => {
  beforeEach(() => {
    replies['GET /api/v1/delegations'] = {
      status: 200,
      body: { given: [], held: [], invitations: [] },
    };
  });

  it('offers a country choice only while two or more countries are open (AC05)', async () => {
    replies['GET /api/v1/jurisdictions'] = {
      status: 200,
      body: {
        jurisdictions: [openPack('BG'), openPack('XT')],
        default: { country: 'BG', taxYear: 2026 },
      },
    };
    replies['POST /api/v1/delegations/invitations'] = { status: 201, body: invitationOf() };
    renderDom(<DelegationsScreen />);
    await waitFor(() => expect(called('GET /api/v1/jurisdictions').length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByTestId('invite-open')).toBeTruthy());
    fireEvent.click(screen.getByTestId('invite-open'));
    await waitFor(() => expect(screen.getByTestId('invite-country-XT')).toBeTruthy());
    expect(text('invite-country-BG')).toContain('България');
    type('invite-email', 'anna@example.test');
    fireEvent.click(screen.getByTestId('invite-country-BG'));
    fireEvent.click(screen.getByTestId('invite-send'));
    expect(text('invite-countries-error')).toBe('Избери поне една държава.');
    expect(called('POST /api/v1/delegations/invitations')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('invite-country-XT'));
    fireEvent.click(screen.getByTestId('invite-send'));
    await waitFor(() => expect(called('POST /api/v1/delegations/invitations')).toHaveLength(1));
    expect(called('POST /api/v1/delegations/invitations')[0]!.body).toMatchObject({
      countries: ['XT'],
    });
  });

  it('with one open country shows no choice and names none', async () => {
    replies['GET /api/v1/jurisdictions'] = {
      status: 200,
      body: {
        jurisdictions: [openPack('BG')],
        default: { country: 'BG', taxYear: 2026 },
      },
    };
    renderDom(<DelegationsScreen />);
    await waitFor(() => expect(called('GET /api/v1/jurisdictions').length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByTestId('invite-open')).toBeTruthy());
    fireEvent.click(screen.getByTestId('invite-open'));
    expect(screen.queryByTestId('invite-country-BG')).toBeNull();
  });
});

describe('accountant access (taxpayer, N09)', () => {
  beforeEach(() => {
    replies['GET /api/v1/delegations'] = {
      status: 200,
      body: {
        given: [grantOf(), grantOf({ id: 'x', status: 'revoked' })],
        held: [],
        invitations: [invitationOf()],
      },
    };
  });

  it('lists the open invitations and the active grants in Bulgarian', async () => {
    renderDom(<DelegationsScreen />);
    await waitFor(() => expect(screen.getByTestId(`grant-${GRANT}`)).toBeTruthy());
    expect(text('delegations-title')).toBe('Достъп на счетоводител');
    expect(text(`grant-${GRANT}`)).toContain('Достъп до 31 март 2027');
    expect(text(`grant-${GRANT}`)).toContain('Подготвя декларацията');
    expect(screen.queryByTestId('grant-x')).toBeNull();
    expect(text(`invitation-${INVITATION}`)).toContain('Години: 2025, 2026');
  });

  it('sends an invitation with the chosen rights, years and last day', async () => {
    replies['POST /api/v1/delegations/invitations'] = { status: 201, body: invitationOf() };
    renderDom(<DelegationsScreen />);
    await waitFor(() => expect(screen.getByTestId('invite-open')).toBeTruthy());
    fireEvent.click(screen.getByTestId('invite-open'));
    fireEvent.click(screen.getByTestId('invite-send'));
    expect(text('field-error')).toContain('имейл');
    expect(called('POST /api/v1/delegations/invitations')).toHaveLength(0);

    type('invite-email', ' anna@example.test ');
    fireEvent.click(screen.getByTestId('invite-scope-filing:prepare'));
    fireEvent.click(screen.getByTestId('invite-year-2025'));
    fireEvent.click(screen.getByTestId('invite-send'));
    await waitFor(() => expect(screen.getByTestId('delegations-notice')).toBeTruthy());
    expect(called('POST /api/v1/delegations/invitations')[0]!.body).toEqual({
      email: 'anna@example.test',
      scopes: ['case:read', 'documents:read', 'filing:prepare'],
      taxYears: [2025, 2026],
      lastDay: addMonths(dayOf(new Date()), 3),
    });
    expect(screen.queryByTestId('invite-form')).toBeNull();
    // the list is read again after the invitation
    expect(called('GET /api/v1/delegations').length).toBeGreaterThanOrEqual(2);
  });

  it('shows what identity refuses, in words', async () => {
    replies['POST /api/v1/delegations/invitations'] = {
      status: 400,
      body: { code: 'cannot_invite_self' },
    };
    renderDom(<DelegationsScreen />);
    await waitFor(() => expect(screen.getByTestId('invite-open')).toBeTruthy());
    fireEvent.click(screen.getByTestId('invite-open'));
    type('invite-email', 'me@example.test');
    fireEvent.click(screen.getByTestId('invite-send'));
    await waitFor(() => expect(text('invite-error')).toBe('Не можеш да поканиш себе си.'));
  });

  it('takes a grant back only after a second tap, and cancels an invitation at once', async () => {
    replies[`DELETE /api/v1/delegations/${GRANT}`] = { status: 204 };
    replies[`DELETE /api/v1/delegations/invitations/${INVITATION}`] = { status: 204 };
    renderDom(<DelegationsScreen />);
    await waitFor(() => expect(screen.getByTestId(`grant-revoke-${GRANT}`)).toBeTruthy());
    fireEvent.click(screen.getByTestId(`grant-revoke-${GRANT}`));
    expect(text(`grant-confirm-${GRANT}`)).toContain('веднага ще загуби достъп');
    fireEvent.click(screen.getByTestId(`grant-revoke-no-${GRANT}`));
    expect(called(`DELETE /api/v1/delegations/${GRANT}`)).toHaveLength(0);

    fireEvent.click(screen.getByTestId(`grant-revoke-${GRANT}`));
    fireEvent.click(screen.getByTestId(`grant-revoke-yes-${GRANT}`));
    await waitFor(() => expect(text('delegations-notice')).toBe('Достъпът е отнет.'));
    expect(called(`DELETE /api/v1/delegations/${GRANT}`)).toHaveLength(1);

    fireEvent.click(screen.getByTestId(`invitation-cancel-${INVITATION}`));
    await waitFor(() => expect(text('delegations-notice')).toBe('Поканата е отменена.'));
  });

  it('shows a retry when the list cannot be loaded', async () => {
    replies['GET /api/v1/delegations'] = { status: 502, body: { code: 'upstream_unavailable' } };
    renderDom(<DelegationsScreen />);
    await waitFor(() => expect(screen.getByTestId('delegations-error')).toBeTruthy());
    replies['GET /api/v1/delegations'] = {
      status: 200,
      body: { given: [], held: [], invitations: [] },
    };
    fireEvent.click(screen.getByTestId('delegations-retry'));
    await waitFor(() => expect(screen.getByTestId('grants-empty')).toBeTruthy());
    expect(screen.getByTestId('invitations-empty')).toBeTruthy();
  });
});

describe('accept an invitation (accountant, N09)', () => {
  beforeEach(() => {
    replies['GET /api/v1/me'] = me({ roles: ['ACCOUNTANT'] });
  });

  it('sends the code from the link in the body, then names the end of the access', async () => {
    replies['POST /api/v1/delegations/invitations/accept'] = { status: 201, body: grantOf() };
    renderDom(<AcceptInvitationScreen code="code-from-link" />);
    await waitFor(() =>
      expect((screen.getByTestId('accept-code') as HTMLInputElement).value).toBe('code-from-link'),
    );
    fireEvent.click(screen.getByTestId('accept-submit'));
    await waitFor(() => expect(screen.getByTestId('accept-done')).toBeTruthy());
    expect(called('POST /api/v1/delegations/invitations/accept')[0]!.body).toEqual({
      code: 'code-from-link',
    });
    expect(text('accept-done-body')).toContain('31 март 2027');
    fireEvent.click(screen.getByTestId('accept-to-clients'));
    expect(router.replace).toHaveBeenCalledWith('/accountant/clients');
  });

  it('takes a typed code and explains a code that does not work', async () => {
    replies['POST /api/v1/delegations/invitations/accept'] = {
      status: 404,
      body: { code: 'invitation_not_found' },
    };
    renderDom(<AcceptInvitationScreen code="" />);
    await waitFor(() => expect(screen.getByTestId('accept-code')).toBeTruthy());
    expect(screen.getByTestId('accept-submit').getAttribute('aria-disabled')).toBe('true');
    type('accept-code', ' typed ');
    fireEvent.click(screen.getByTestId('accept-submit'));
    await waitFor(() => expect(text('accept-error')).toContain('Тази покана не работи'));
    expect(called('POST /api/v1/delegations/invitations/accept')[0]!.body).toEqual({
      code: 'typed',
    });
  });

  it('asks a signed-out person to sign in first', async () => {
    replies['GET /api/v1/me'] = { status: 401, body: { code: 'unauthenticated' } };
    renderDom(<AcceptInvitationScreen code="c" />);
    await waitFor(() => expect(screen.getByTestId('accept-sign-in')).toBeTruthy());
    expect(called('POST /api/v1/delegations/invitations/accept')).toHaveLength(0);
  });
});

const entry = (grantId: string, expiresAt: string) => ({
  grantId,
  clientUserId: `${grantId}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
  scopes: ['case:read', 'filing:prepare'],
  taxYears: [2026],
  countries: ['BG'],
  expiresAt,
});

describe('client list and work queue (accountant, N10)', () => {
  beforeEach(() => {
    replies['GET /api/v1/me'] = me({ roles: ['ACCOUNTANT'] });
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const later = new Date(Date.now() + 200 * 86_400_000).toISOString();
    replies['GET /api/v1/clients'] = {
      status: 200,
      body: { clients: [entry('aaaa0001', later), entry('bbbb0002', soon)] },
    };
  });

  it('puts the access that ends soon in the queue and the rest below', async () => {
    renderDom(<ClientsScreen />);
    await waitFor(() => expect(screen.getByTestId('client-aaaa0001')).toBeTruthy());
    expect(text('clients-title')).toBe('Клиенти');
    expect(text('client-ends-bbbb0002')).toContain('Достъпът свършва след');
    expect(screen.queryByTestId('client-ends-aaaa0001')).toBeNull();
    expect(text('client-bbbb0002')).toContain('Клиент bbbb0002');
    expect(text('client-aaaa0001')).toContain('Може да подготвя');
    const ids = screen
      .getAllByTestId(/^client-(aaaa|bbbb)\d{4}$/)
      .map((e) => e.getAttribute('data-testid'));
    expect(ids).toEqual(['client-bbbb0002', 'client-aaaa0001']);
  });

  it('opens a client: acting session, then the return', async () => {
    replies['POST /api/v1/clients/bbbb0002/session'] = {
      status: 200,
      body: {
        grantId: 'bbbb0002',
        clientUserId: 'x',
        expiresAt: '2026-12-10T10:05:00.000Z',
        grantExpiresAt: '2027-03-31T21:00:00.000Z',
        scopes: ['case:read'],
        taxYears: [2026],
      },
    };
    renderDom(<ClientsScreen />);
    await waitFor(() => expect(screen.getByTestId('client-open-bbbb0002')).toBeTruthy());
    fireEvent.click(screen.getByTestId('client-open-bbbb0002'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/review'));
    expect(called('POST /api/v1/clients/bbbb0002/session')).toHaveLength(1);
    // `me` is read again so the banner can show
    expect(called('GET /api/v1/me').length).toBeGreaterThanOrEqual(2);
  });

  it('says why a client cannot be opened and reloads the list', async () => {
    replies['POST /api/v1/clients/bbbb0002/session'] = {
      status: 403,
      body: { code: 'grant_expired' },
    };
    renderDom(<ClientsScreen />);
    await waitFor(() => expect(screen.getByTestId('client-open-bbbb0002')).toBeTruthy());
    fireEvent.click(screen.getByTestId('client-open-bbbb0002'));
    await waitFor(() => expect(text('clients-failure')).toContain('изтекъл или е отнет'));
    expect(router.push).not.toHaveBeenCalled();
    expect(called('GET /api/v1/clients').length).toBeGreaterThanOrEqual(2);
  });

  it('shows an empty list in words', async () => {
    replies['GET /api/v1/clients'] = { status: 200, body: { clients: [] } };
    renderDom(<ClientsScreen />);
    await waitFor(() => expect(screen.getByTestId('clients-empty')).toBeTruthy());
  });
});

describe('acting banner (N11)', () => {
  const acting = {
    grantId: GRANT,
    clientUserId: CLIENT,
    expiresAt: '2026-12-10T10:05:00.000Z',
    grantExpiresAt: '2027-03-31T21:00:00.000Z',
    scopes: ['case:read'],
    taxYears: [2025, 2026],
  };

  it('is not there when nobody is acted for', async () => {
    renderDom(<ActingBanner />);
    await waitFor(() => expect(called('GET /api/v1/me')).toHaveLength(1));
    expect(screen.queryByTestId('acting-banner')).toBeNull();
  });

  it('names whose return and until when, and leaving goes back to the client list', async () => {
    replies['GET /api/v1/me'] = me({ roles: ['ACCOUNTANT'], acting });
    replies[`DELETE /api/v1/clients/${GRANT}/session`] = { status: 204 };
    renderDom(<ActingBanner />);
    await waitFor(() => expect(screen.getByTestId('acting-banner')).toBeTruthy());
    expect(text('acting-who')).toBe('Работиш по декларацията на клиент 5d1e9f30');
    expect(text('acting-details')).toBe('Достъпът ти е до 31 март 2027 г. · Години: 2025, 2026');
    expect(screen.getByTestId('acting-leave').getAttribute('aria-label')).toContain('5d1e9f30');
    replies['GET /api/v1/me'] = me({ roles: ['ACCOUNTANT'] });
    fireEvent.click(screen.getByTestId('acting-leave'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/accountant/clients'));
    expect(called(`DELETE /api/v1/clients/${GRANT}/session`)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByTestId('acting-banner')).toBeNull());
  });

  it('stays and says so when leaving fails', async () => {
    replies['GET /api/v1/me'] = me({ roles: ['ACCOUNTANT'], acting });
    replies[`DELETE /api/v1/clients/${GRANT}/session`] = {
      status: 502,
      body: { code: 'upstream_unavailable' },
    };
    renderDom(<ActingBanner />);
    await waitFor(() => expect(screen.getByTestId('acting-leave')).toBeTruthy());
    fireEvent.click(screen.getByTestId('acting-leave'));
    await waitFor(() => expect(screen.getByTestId('acting-failed')).toBeTruthy());
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByTestId('acting-banner')).toBeTruthy();
  });
});
