// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceSwitcher } from '../src/features/workspace/components/WorkspaceSwitcher';
import {
  bumpWorkspaceEpoch,
  isSwitchable,
  routeOf,
  useWorkspaceEpoch,
} from '../src/features/workspace/model/workspaces';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

let epoch = -1;
/** Records the epoch the shells would use as their key. */
function Probe() {
  epoch = useWorkspaceEpoch();
  return null;
}

const FIRM_A = '3f2b8c1e-9d4a-4c55-8a10-5b7e2d9c6f01';
const PORTAL_B = '4a1b8c1e-9d4a-4c55-8a10-5b7e2d9c6f02';
const FIRM_C = '5b2c8c1e-9d4a-4c55-8a10-5b7e2d9c6f03';

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: { key: string; body: unknown }[];

const items = [
  { firmId: FIRM_A, name: 'Firm A', kind: 'firm', active: true },
  { firmId: PORTAL_B, name: 'Client B', kind: 'portal', active: false },
  { firmId: FIRM_C, name: 'Firm C', kind: 'firm', active: false },
];

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/me/firms': { status: 200, body: { items } },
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

const called = (key: string) => calls.filter((c) => c.key === key);

describe('workspace model', () => {
  it('shows the switcher only for more than one workspace, and opens by kind', () => {
    expect(isSwitchable([])).toBe(false);
    expect(isSwitchable(items.slice(0, 1) as never)).toBe(false);
    expect(isSwitchable(items as never)).toBe(true);
    expect(routeOf({ kind: 'portal' })).toBe('/portal');
    expect(routeOf({ kind: 'firm' })).toBe('/firm');
  });

  it('counts up after a switch so the shells start over', () => {
    renderDom(createElement(Probe));
    const first = epoch;
    act(() => bumpWorkspaceEpoch());
    expect(epoch).toBe(first + 1);
  });
});

describe('workspace switcher', () => {
  it('lists every workspace, marks the open one and opens another by its kind', async () => {
    replies['POST /api/v1/me/active-firm'] = {
      status: 200,
      body: { firmId: PORTAL_B, tokenRefreshed: true },
    };
    renderDom(<WorkspaceSwitcher />);
    await waitFor(() => expect(screen.getByTestId('workspace-switcher')).toBeTruthy());
    expect(screen.getByTestId(`workspace-current-${FIRM_A}`)).toBeTruthy();
    expect(screen.queryByTestId(`workspace-open-${FIRM_A}`)).toBeNull();
    expect(screen.getByTestId(`workspace-${PORTAL_B}`).textContent).toContain('Портал на клиент');
    fireEvent.click(screen.getByTestId(`workspace-open-${PORTAL_B}`));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/portal'));
    expect(called('POST /api/v1/me/active-firm')[0]!.body).toEqual({ firmId: PORTAL_B });
    // the session was read again before the other workspace opened
    expect(called('GET /api/v1/me').length).toBeGreaterThan(1);
  });

  it('opens the firm tabs for a firm and bumps the epoch so nothing of the old firm stays', async () => {
    replies['POST /api/v1/me/active-firm'] = {
      status: 200,
      body: { firmId: FIRM_C, tokenRefreshed: true },
    };
    renderDom(
      <>
        <Probe />
        <WorkspaceSwitcher />
      </>,
    );
    const before = epoch;
    await waitFor(() => screen.getByTestId(`workspace-open-${FIRM_C}`));
    fireEvent.click(screen.getByTestId(`workspace-open-${FIRM_C}`));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/firm'));
    expect(epoch).toBe(before + 1);
  });

  it('is not there for one workspace, or when the list cannot be read', async () => {
    replies['GET /api/v1/me/firms'] = { status: 200, body: { items: items.slice(0, 1) } };
    const view = renderDom(<WorkspaceSwitcher />);
    await waitFor(() => expect(called('GET /api/v1/me/firms')).toHaveLength(1));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('workspace-switcher')).toBeNull();
    view.unmount();
    replies['GET /api/v1/me/firms'] = { status: 502, body: { code: 'upstream_error' } };
    renderDom(<WorkspaceSwitcher />);
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('workspace-switcher')).toBeNull();
  });

  it('shows a refused switch and stays', async () => {
    replies['POST /api/v1/me/active-firm'] = { status: 404, body: { code: 'firm_not_found' } };
    renderDom(<WorkspaceSwitcher />);
    await waitFor(() => screen.getByTestId(`workspace-open-${PORTAL_B}`));
    fireEvent.click(screen.getByTestId(`workspace-open-${PORTAL_B}`));
    await waitFor(() =>
      expect(screen.getByTestId('workspace-error').textContent).toContain('Нямаш достъп'),
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('asks to sign in again when the session could not be renewed', async () => {
    replies['POST /api/v1/me/active-firm'] = {
      status: 200,
      body: { firmId: PORTAL_B, tokenRefreshed: false },
    };
    renderDom(<WorkspaceSwitcher />);
    await waitFor(() => screen.getByTestId(`workspace-open-${PORTAL_B}`));
    fireEvent.click(screen.getByTestId(`workspace-open-${PORTAL_B}`));
    await waitFor(() => expect(screen.getByTestId('workspace-sign-in')).toBeTruthy());
    expect(router.replace).not.toHaveBeenCalled();
  });
});
