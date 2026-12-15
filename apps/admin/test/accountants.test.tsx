import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decisionsFor, reasonText } from '../src/features/accountants/model/accountant';
import { CSRF, type Handler, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const ID = '5b0c7a52-3f1e-4d2a-9b8c-1a2b3c4d5e6f';
const profile = (status = 'pending', decisionReason: string | null = null) => ({
  userId: ID,
  email: 'applicant@example.test',
  displayName: 'Sample Applicant',
  registrationNumber: 'REG-0001',
  status,
  submittedAt: '2026-12-14T09:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason,
});

/** The queue answers per status; a decision answers the profile after it. */
function accountantsApi(
  byStatus: Record<string, unknown[]>,
  decision?: { status: number; body: unknown },
): Handler {
  return (url, init) => {
    if (url.startsWith('/api/admin/accountants?status=')) {
      const status = url.split('=')[1] ?? '';
      return { status: 200, body: { items: byStatus[status] ?? [] } };
    }
    if (url.startsWith('/api/admin/accountants/') && init.method === 'POST') {
      return decision ?? { status: 200, body: profile('verified', 'documents_ok') };
    }
    return undefined;
  };
}

describe('Accountants page', () => {
  it('lists the waiting requests with name, email and registration number', async () => {
    mockFetch(signedInAs('ADMIN'), accountantsApi({ pending: [profile()] }));
    renderApp('/accountants');
    const row = await screen.findByTestId('accountant-row');
    expect(within(row).getByText('Sample Applicant')).toBeTruthy();
    expect(within(row).getByText('applicant@example.test')).toBeTruthy();
    expect(within(row).getByText('REG-0001')).toBeTruthy();
    expect(within(row).getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(within(row).getByRole('button', { name: 'Reject' })).toBeTruthy();
  });

  it('approves after a confirmation, with the CSRF header, and reloads the list', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), accountantsApi({ pending: [profile()] }));
    renderApp('/accountants');
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.url).toBe(`/api/admin/accountants/${ID}/approve`);
    expect(post?.headers['x-csrf-token']).toBe(CSRF);
    expect(post?.body).toEqual({});
    expect(calls.filter((c) => c.url === '/api/admin/accountants?status=pending')).toHaveLength(2);
  });

  it('rejects only with a reason from the list', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), accountantsApi({ pending: [profile()] }));
    renderApp('/accountants');
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe('Choose a reason.');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'registration_not_found' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.url).toBe(`/api/admin/accountants/${ID}/reject`);
    expect(post?.body).toEqual({ reason: 'registration_not_found' });
  });

  it('shows a refusal in plain words and keeps the dialog open', async () => {
    mockFetch(
      signedInAs('ADMIN'),
      accountantsApi(
        { pending: [profile()] },
        { status: 409, body: { code: 'transition_not_allowed' } },
      ),
    );
    renderApp('/accountants');
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'decided on this request already',
    );
  });

  it('lets support see the list without any decision buttons', async () => {
    mockFetch(signedInAs('SUPPORT'), accountantsApi({ pending: [profile()] }));
    renderApp('/accountants');
    const row = await screen.findByTestId('accountant-row');
    expect(within(row).queryByRole('button')).toBeNull();
  });

  it('switches status and offers suspend for a verified accountant', async () => {
    const calls = mockFetch(
      signedInAs('ADMIN'),
      accountantsApi({ pending: [], verified: [profile('verified', 'migrated')] }),
    );
    renderApp('/accountants');
    expect(await screen.findByText('No requests in this status.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'verified' } });
    const row = await screen.findByTestId('accountant-row');
    expect(within(row).getByText('Held the role before verification existed')).toBeTruthy();
    expect(within(row).getByRole('button', { name: 'Suspend' })).toBeTruthy();
    expect(calls.some((c) => c.url === '/api/admin/accountants?status=verified')).toBe(true);
  });

  it('is not open to an analyst', async () => {
    mockFetch(signedInAs('ANALYST'));
    renderApp('/accountants');
    expect(await screen.findByText('Not available')).toBeTruthy();
  });
});

describe('accountant model', () => {
  it('offers the decisions each status allows', () => {
    expect(decisionsFor('pending')).toEqual(['approve', 'reject']);
    expect(decisionsFor('verified')).toEqual(['suspend']);
    expect(decisionsFor('suspended')).toEqual(['approve']);
    expect(decisionsFor('rejected')).toEqual([]);
    expect(reasonText('registration_not_found')).toContain('not found');
    expect(reasonText(null)).toBe('');
  });
});
