import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLabel, nextStatuses } from '../src/features/packs/model/packs';
import { CSRF, type Handler, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const PACK_ID = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f';
const DRAFT_ID = '8d2e3f4a-5b6c-4d7e-8f90-1a2b3c4d5e6f';
const T = '2026-12-17T10:00:00Z';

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

const change = (id: string, requestedBy: string, state = 'pending') => ({
  id,
  packId: DRAFT_ID,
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

const REGISTRY = {
  packs: [pack(PACK_ID, '2026.0.17', 'open', true), pack(DRAFT_ID, '2026.0.15', 'draft', false)],
  changes: [
    change('00000000-0000-4000-8000-000000000001', 'admin-2'),
    change('00000000-0000-4000-8000-000000000002', 'admin-1', 'approved'),
  ],
  released: [{ country: 'BG', taxYear: 2026, packVersion: '2026.0.16', checksum: 'b'.repeat(64) }],
};

const registryApi: Handler = (url, init) =>
  url === '/api/admin/packs' && (init.method ?? 'GET') === 'GET'
    ? { status: 200, body: REGISTRY }
    : undefined;

const posts =
  (reply: { status: number; body: unknown }): Handler =>
  (url, init) =>
    url.startsWith('/api/admin/packs/') && init.method === 'POST' ? reply : undefined;

describe('Rule packs page', () => {
  it('lists the packs with their status and whether the engine serves them', async () => {
    mockFetch(signedInAs('ADMIN'), registryApi);
    renderApp('/rule-packs');
    const rows = await screen.findAllByTestId('pack-row');
    expect(rows).toHaveLength(2);
    const served = within(rows[0] as HTMLElement)
      .getAllByRole('cell')
      .map((c) => c.textContent);
    expect(served.slice(0, 6)).toEqual(['BG', '2026', '2026.0.17', 'Open', 'Yes', 'Built in']);
    expect(within(rows[0] as HTMLElement).getByText('Make closed')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText('Change waiting')).toBeTruthy();
    expect(screen.getAllByTestId('decided-change')[0]?.textContent).toContain(
      'approved by admin-2',
    );
  });

  it('approves another admin’s change with the CSRF token', async () => {
    const calls = mockFetch(
      signedInAs('ADMIN'),
      registryApi,
      posts({
        status: 200,
        body: change('00000000-0000-4000-8000-000000000001', 'admin-2', 'approved'),
      }),
    );
    renderApp('/rule-packs');
    const row = await screen.findByTestId('pending-change');
    fireEvent.click(within(row).getByText('Approve'));
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Approve'));
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith('/approve') && c.method === 'POST')).toBe(true),
    );
    const sent = calls.find((c) => c.url.endsWith('/approve'));
    expect(sent?.url).toBe('/api/admin/packs/changes/00000000-0000-4000-8000-000000000001/approve');
    expect(sent?.headers['x-csrf-token']).toBe(CSRF);
  });

  it('offers only a withdrawal on one’s own request', async () => {
    const own = {
      ...REGISTRY,
      changes: [change('00000000-0000-4000-8000-000000000003', 'admin-1')],
    };
    mockFetch(signedInAs('ADMIN'), (url, init) =>
      url === '/api/admin/packs' && (init.method ?? 'GET') === 'GET'
        ? { status: 200, body: own }
        : undefined,
    );
    renderApp('/rule-packs');
    const row = await screen.findByTestId('pending-change');
    expect(within(row).queryByText('Approve')).toBeNull();
    expect(within(row).getByText('Your own request: another admin decides')).toBeTruthy();
    expect(within(row).getByText('Withdraw')).toBeTruthy();
  });

  it('asks for a status change and shows the engine’s refusal in words', async () => {
    const calls = mockFetch(
      signedInAs('ADMIN'),
      registryApi,
      posts({ status: 409, body: { code: 'pack_change_pending' } }),
    );
    renderApp('/rule-packs');
    const rows = await screen.findAllByTestId('pack-row');
    fireEvent.click(within(rows[0] as HTMLElement).getByText('Make closed'));
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Ask for approval'));
    expect(
      await screen.findByText('A change of this pack is already waiting for approval.'),
    ).toBeTruthy();
    const sent = calls.find((c) => c.url === `/api/admin/packs/${PACK_ID}/status`);
    expect(sent?.body).toEqual({ status: 'closed', opensAt: null, closesAt: null });
  });

  it('publishes a released snapshot', async () => {
    const calls = mockFetch(
      signedInAs('ADMIN'),
      registryApi,
      posts({
        status: 201,
        body: {
          ...change('00000000-0000-4000-8000-000000000004', 'admin-1'),
          packVersion: '2026.0.16',
        },
      }),
    );
    renderApp('/rule-packs');
    fireEvent.click(await screen.findByText('Ask to publish'));
    expect(
      await screen.findByText(
        "Publish BG 2026 version 2026.0.16: waiting for another admin's approval.",
      ),
    ).toBeTruthy();
    const sent = calls.find((c) => c.url === '/api/admin/packs/releases');
    expect(sent?.body).toEqual({
      country: 'BG',
      taxYear: 2026,
      packVersion: '2026.0.16',
      opensAt: null,
      closesAt: null,
    });
  });

  it('is not shown to SUPPORT', async () => {
    mockFetch(signedInAs('SUPPORT'), registryApi);
    renderApp('/rule-packs');
    expect(await screen.findByText('Not available')).toBeTruthy();
  });

  it('knows the transitions and words a change', () => {
    expect(nextStatuses('retired')).toEqual([]);
    expect(nextStatuses('draft')).toEqual(['open', 'retired']);
    expect(changeLabel(change('x', 'a') as never)).toBe('Publish BG 2026 version 2026.0.15');
  });
});
