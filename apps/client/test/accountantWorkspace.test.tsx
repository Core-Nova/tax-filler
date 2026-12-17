// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountantWorkspaceScreen } from '../src/features/accountantWorkspace/components/AccountantWorkspaceScreen';
import {
  initialWorkspaceId,
  isAccountantTier,
  orderedWorkspaces,
  slotsFull,
  slotsPercent,
  workspaceName,
} from '../src/features/accountantWorkspace/model/accountantWorkspace';
import { ActingBanner } from '../src/features/delegation/components/ActingBanner';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { errorText } from '../src/i18n/messages';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

const SOLO = '0a1b2c3d-1111-4111-8111-000000000001';
const FIRM = '0a1b2c3d-2222-4222-8222-000000000002';
const TAXPAYER = '0a1b2c3d-3333-4333-8333-000000000003';
const CLIENT_USER = '7e6d5c4b-4444-4444-8444-000000000004';
const SEASON = new Date().getFullYear();

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: string[];

const me = (extra: Record<string, unknown> = {}) => ({
  status: 200,
  body: {
    id: 'u1',
    roles: ['ACCOUNTANT'],
    tier: 'accountant',
    via: 'cookie',
    csrfToken: 'csrf-1',
    ...extra,
  },
});
const workspaces = [
  { id: FIRM, kind: 'firm', name: 'Фирма Тест', roles: ['partner'], active: false },
  { id: SOLO, kind: 'solo', name: 'Моето пространство', roles: ['owner'], active: true },
];
const managed = (extra: Record<string, unknown> = {}) => ({
  taxpayerId: TAXPAYER,
  displayName: 'Клиент Пример',
  status: 'active',
  invited: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  ...extra,
});
const custody = {
  kind: 'custody',
  grantId: null,
  workspaceId: SOLO,
  clientUserId: CLIENT_USER,
  expiresAt: '2026-12-17T10:05:00.000Z',
  grantExpiresAt: null,
  scopes: [],
  taxYears: [],
};
const SWITCH = `POST /api/v1/workspaces/${SOLO}/clients/${TAXPAYER}/switch`;
const CLIENTS = `GET /api/v1/workspaces/${SOLO}/clients`;
const SLOTS = `GET /api/v1/workspaces/${SOLO}/slots`;

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  router.push.mockClear();
  replies = {
    'GET /api/v1/me': me(),
    'GET /api/v1/workspaces': { status: 200, body: { items: workspaces } },
    [SLOTS]: { status: 200, body: { season: SEASON, used: 3, limit: 5 } },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push(key);
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});
afterEach(() => setFlagOverride('accountant.workspace_clients', undefined));

const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const called = (key: string) => calls.filter((c) => c === key);
const clientsOn = () => setFlagOverride('accountant.workspace_clients', true);

describe('tier gating', () => {
  it('a personal account never sees the area and is sent to the start', async () => {
    replies['GET /api/v1/me'] = me({ tier: 'personal', roles: ['TAX_USER'] });
    renderDom(<AccountantWorkspaceScreen />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(screen.queryByTestId('aw-title')).toBeNull();
    expect(called('GET /api/v1/workspaces')).toHaveLength(0);
  });

  it('an accountant sees the workspaces, own first', async () => {
    renderDom(<AccountantWorkspaceScreen />);
    await waitFor(() => expect(screen.getByTestId('aw-workspaces')).toBeTruthy());
    const ids = [
      ...screen.getByTestId('aw-workspaces').querySelectorAll('[data-testid^="aw-workspace-"]'),
    ].map((e) => e.getAttribute('data-testid'));
    expect(ids).toEqual([`aw-workspace-${SOLO}`, `aw-workspace-${FIRM}`]);
    expect(screen.getByTestId(`aw-selected-${SOLO}`)).toBeTruthy();
  });
});

describe('slots', () => {
  it('shows used of limit for the selected workspace and season', async () => {
    renderDom(<AccountantWorkspaceScreen />);
    await waitFor(() => expect(text('aw-slots')).toBe('Заети 3 от 5'));
    expect(called(`${SLOTS}`)).toHaveLength(1);
  });

  it('follows the selection', async () => {
    replies[`GET /api/v1/workspaces/${FIRM}/slots`] = {
      status: 200,
      body: { season: SEASON, used: 5, limit: 5 },
    };
    renderDom(<AccountantWorkspaceScreen />);
    await waitFor(() => expect(screen.getByTestId(`aw-select-${FIRM}`)).toBeTruthy());
    fireEvent.click(screen.getByTestId(`aw-select-${FIRM}`));
    await waitFor(() => expect(text('aw-slots')).toBe('Заети 5 от 5'));
    expect(screen.getByTestId('aw-slots-full')).toBeTruthy();
  });

  it('stays out when billing has the feature off (404)', async () => {
    delete replies[SLOTS];
    renderDom(<AccountantWorkspaceScreen />);
    await waitFor(() => expect(called(SLOTS)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByTestId('aw-slots-card')).toBeNull());
    expect(screen.queryByTestId('aw-slots-error')).toBeNull();
  });
});

describe('managed clients', () => {
  it('flag off: no section and no request', async () => {
    renderDom(<AccountantWorkspaceScreen />);
    await waitFor(() => expect(screen.getByTestId('aw-slots')).toBeTruthy());
    expect(screen.queryByTestId('aw-clients')).toBeNull();
    expect(called(CLIENTS)).toHaveLength(0);
  });

  it('flag on and 501: a calm "coming soon", not an error', async () => {
    clientsOn();
    replies[CLIENTS] = { status: 501, body: { code: 'not_implemented' } };
    renderDom(<AccountantWorkspaceScreen />);
    await waitFor(() => expect(screen.getByTestId('aw-clients-soon')).toBeTruthy());
    expect(text('aw-clients-soon')).toContain('Скоро');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('flag on: lists the clients', async () => {
    clientsOn();
    replies[CLIENTS] = {
      status: 200,
      body: {
        items: [managed(), managed({ taxpayerId: 'x', displayName: 'Стар', status: 'archived' })],
      },
    };
    renderDom(<AccountantWorkspaceScreen />);
    await waitFor(() => expect(screen.getByTestId(`aw-client-${TAXPAYER}`)).toBeTruthy());
    expect(text(`aw-client-${TAXPAYER}`)).toContain('Клиент Пример');
    expect(screen.queryByTestId('aw-work-x')).toBeNull();
  });

  it('flag on and a server failure: says so and offers to try again', async () => {
    clientsOn();
    replies[CLIENTS] = { status: 502, body: { code: 'upstream_unavailable' } };
    renderDom(<AccountantWorkspaceScreen />);
    await waitFor(() => expect(screen.getByTestId('aw-clients-error')).toBeTruthy());
    replies[CLIENTS] = { status: 200, body: { items: [] } };
    fireEvent.click(screen.getByTestId('aw-clients-retry'));
    await waitFor(() => expect(screen.getByTestId('aw-clients-empty')).toBeTruthy());
  });
});

const openClients = async () => {
  clientsOn();
  replies[CLIENTS] = { status: 200, body: { items: [managed()] } };
  renderDom(
    <>
      <ActingBanner />
      <AccountantWorkspaceScreen />
    </>,
  );
  await waitFor(() => expect(screen.getByTestId(`aw-work-${TAXPAYER}`)).toBeTruthy());
};

describe('working on a client and coming back', () => {
  it('switches, shows the banner for custody and goes back with switch-back', async () => {
    await openClients();
    replies[SWITCH] = { status: 200, body: custody };
    replies['GET /api/v1/me'] = me({ acting: custody });
    fireEvent.click(screen.getByTestId(`aw-work-${TAXPAYER}`));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/review'));
    await waitFor(() => expect(screen.getByTestId('acting-banner')).toBeTruthy());
    expect(called(SWITCH)).toHaveLength(1);
    expect(text('acting-who')).toBe('Работиш по декларацията на клиент 7e6d5c4b');
    expect(text('acting-leave')).toBe('Назад към моето пространство');

    replies['POST /api/v1/workspaces/switch-back'] = { status: 204 };
    replies['GET /api/v1/me'] = me();
    fireEvent.click(screen.getByTestId('acting-leave'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/accountant/workspaces'));
    expect(called('POST /api/v1/workspaces/switch-back')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByTestId('acting-banner')).toBeNull());
  });

  it('a failed switch-back keeps the banner and says so', async () => {
    replies['GET /api/v1/me'] = me({ acting: custody });
    renderDom(<ActingBanner />);
    await waitFor(() => expect(screen.getByTestId('acting-leave')).toBeTruthy());
    replies['POST /api/v1/workspaces/switch-back'] = { status: 502, body: { code: 'upstream' } };
    fireEvent.click(screen.getByTestId('acting-leave'));
    await waitFor(() => expect(screen.getByTestId('acting-failed')).toBeTruthy());
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each([
    [404, 'client_not_found'],
    [403, 'workspace_mismatch'],
    [403, 'tier_required'],
    [403, 'permission_missing'],
    [501, 'not_implemented'],
  ])('refusal %i %s shows its own text and no banner', async (status, code) => {
    await openClients();
    replies[SWITCH] = { status, body: { code } };
    fireEvent.click(screen.getByTestId(`aw-work-${TAXPAYER}`));
    await waitFor(() => expect(screen.getByTestId('aw-switch-error')).toBeTruthy());
    expect(text('aw-switch-error')).toBe(errorText('bg', code));
    expect(errorText('bg', code)).not.toBe(errorText('bg', 'generic'));
    expect(errorText('en', code)).not.toBe(errorText('en', 'generic'));
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByTestId('acting-banner')).toBeNull();
  });
});

const w = (id: string, kind: 'solo' | 'firm', active = false, name: string | null = 'N') => ({
  id,
  kind,
  name,
  roles: [],
  active,
});

describe('model', () => {
  it('orders own first and picks the active one', () => {
    const items = [w('f', 'firm', true), w('s', 'solo')];
    expect(orderedWorkspaces(items).map((x) => x.id)).toEqual(['s', 'f']);
    expect(initialWorkspaceId(items)).toBe('f');
    expect(initialWorkspaceId([w('f', 'firm'), w('s', 'solo')])).toBe('s');
    expect(initialWorkspaceId([])).toBeNull();
  });
  it('names, tier and slots', () => {
    expect(workspaceName(w('a', 'solo', false, null), 'x')).toBe('x');
    expect(workspaceName(w('a', 'solo', false, ' '), 'x')).toBe('x');
    expect(isAccountantTier('accountant')).toBe(true);
    expect(isAccountantTier(undefined)).toBe(false);
    expect(slotsFull({ season: 2026, used: 5, limit: 5 })).toBe(true);
    expect(slotsFull({ season: 2026, used: 0, limit: 0 })).toBe(false);
    expect(slotsPercent({ season: 2026, used: 7, limit: 5 })).toBe(100);
    expect(slotsPercent({ season: 2026, used: 1, limit: 4 })).toBe(25);
  });
});
