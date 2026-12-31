import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Handler, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const deletion = (status: string, clientId: string | null = null) => ({
  id: `request-${status}`,
  firmId: 'firm-1',
  clientId,
  status,
  handover: 'declined',
  requestedBy: 'account-1',
  requestedAt: '2026-12-01T10:00:05.123Z',
  confirmedAt: '2026-12-02T10:00:00Z',
  notBefore: '2027-01-01T10:00:00Z',
  startedAt: null,
  completedAt: null,
  cancellable: true,
  services: [
    {
      service: 'billing-service',
      state: 'blocked',
      reasons: ['refund_owed', 'legal_hold'],
      confirmedAt: null,
      deleted: {},
      kept: [],
    },
    {
      service: 'document-service',
      state: 'confirmed',
      reasons: [],
      confirmedAt: '2027-01-02T00:00:00Z',
      deleted: { file: 3, file_page: 9 },
      kept: [{ reason: 'aml_retention', count: 2, until: '2032-01-01' }],
    },
  ],
});

const identity: Handler = (url) => {
  if (!url.startsWith('/api/admin/firm-erasures')) return undefined;
  const status = new URL(url, 'https://x').searchParams.get('status') ?? '';
  return {
    status: 200,
    body: { items: status === 'expired' ? [] : [deletion(status, 'client-1')] },
  };
};

describe('Firm deletions page (V48)', () => {
  it('shows status, answers, counts and what was kept, and offers no action', async () => {
    const calls = mockFetch(signedInAs('SUPPORT'), identity);
    renderApp('/firm-deletions');
    const card = await screen.findByTestId('deletion');
    expect(within(card).getByRole('heading').textContent).toBe('Client group: Under way');
    const billing = within(card).getByTestId('deletion-service-billing-service');
    expect(billing.textContent).toContain('Blocked');
    expect(billing.textContent).toContain('a refund is not settled, legal hold');
    const documents = within(card).getByTestId('deletion-service-document-service');
    expect(documents.textContent).toContain('12');
    expect(documents.textContent).toContain(
      'sealed anti-money-laundering files: 2 until 2032-01-01',
    );
    expect(screen.queryByRole('button', { name: /delete|cancel|start|confirm/i })).toBeNull();
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('filters by status', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), identity);
    renderApp('/firm-deletions');
    await screen.findByTestId('deletion');
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'expired' } });
    await waitFor(() => {
      expect(screen.getByText('No deletions with this status.')).toBeTruthy();
    });
    expect(calls[calls.length - 1]?.url).toBe('/api/admin/firm-erasures?status=expired');
  });

  it('says when the read could not be recorded', async () => {
    mockFetch(signedInAs('ADMIN'), (url) =>
      url.startsWith('/api/admin/firm-erasures')
        ? { status: 503, body: { code: 'audit_unavailable' } }
        : undefined,
    );
    renderApp('/firm-deletions');
    expect((await screen.findByRole('alert')).textContent).toContain('could not be recorded');
  });

  it('is not for an analyst', async () => {
    const calls = mockFetch(signedInAs('ANALYST'), identity);
    renderApp('/firm-deletions');
    expect(await screen.findByText('Your role cannot open this section.')).toBeTruthy();
    expect(calls.some((c) => c.url.startsWith('/api/admin/firm-erasures'))).toBe(false);
  });
});
