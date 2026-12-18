import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Handler, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const entry = (n: number, permission = 'admin.flags.write') => ({
  decisionId: `00000000-0000-4000-8000-00000000000${n}`,
  time: '2026-12-01T10:00:05.123Z',
  actor: { relationship: 'staff', bundle: 'ADMIN', id: `staff-${n}` },
  service: 'admin-service',
  permission,
  resourceType: 'flag',
  result: 'allow',
  clientId: null,
});

/** audit-service in miniature: page one has a cursor, page two ends. */
const audit: Handler = (url) => {
  if (!url.startsWith('/api/admin/audit')) return undefined;
  const query = new URL(url, 'http://x').searchParams;
  if (query.get('cursor') === 'c1')
    return { status: 200, body: { items: [entry(3)], nextCursor: null } };
  if (query.get('permission') === 'admin.users.read') {
    return { status: 200, body: { items: [entry(9, 'admin.users.read')], nextCursor: null } };
  }
  return { status: 200, body: { items: [entry(1), entry(2)], nextCursor: 'c1' } };
};

describe('Audit page (X18)', () => {
  it('lists staff actions by id, role, permission and time, and shows older ones on request', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), audit);
    renderApp('/audit');
    const rows = await screen.findAllByTestId('audit-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText('staff-1')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText('2026-12-01 10:00:05 UTC')).toBeTruthy();
    expect(calls[calls.length - 1]?.url).toBe('/api/admin/audit?limit=25');
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    await waitFor(() => expect(screen.getAllByTestId('audit-row')).toHaveLength(3));
    expect(calls[calls.length - 1]?.url).toBe('/api/admin/audit?limit=25&cursor=c1');
    expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
  });

  it('filters by permission and starts again from the newest', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), audit);
    renderApp('/audit');
    await screen.findAllByTestId('audit-row');
    fireEvent.change(screen.getByLabelText('Permission'), {
      target: { value: 'admin.users.read' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(screen.getAllByTestId('audit-row')).toHaveLength(1));
    expect(calls[calls.length - 1]?.url).toBe(
      '/api/admin/audit?limit=25&permission=admin.users.read',
    );
  });

  it('refuses a filter that is not a permission before asking', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), audit);
    renderApp('/audit');
    await screen.findAllByTestId('audit-row');
    fireEvent.change(screen.getByLabelText('Permission'), { target: { value: 'a b@c' } });
    expect((screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByRole('alert').textContent).toContain('letters and dots');
    expect(calls.filter((c) => c.url.startsWith('/api/admin/audit'))).toHaveLength(1);
  });

  it('says when the read could not be recorded', async () => {
    mockFetch(signedInAs('ADMIN'), (url) =>
      url.startsWith('/api/admin/audit')
        ? { status: 503, body: { code: 'audit_unavailable' } }
        : undefined,
    );
    renderApp('/audit');
    expect((await screen.findByRole('alert')).textContent).toContain('could not be recorded');
  });

  it('is for ADMIN only', async () => {
    const calls = mockFetch(signedInAs('SUPPORT'), audit);
    renderApp('/audit');
    expect(await screen.findByText('Your role cannot open this section.')).toBeTruthy();
    expect(calls.some((c) => c.url.startsWith('/api/admin/audit'))).toBe(false);
  });
});
