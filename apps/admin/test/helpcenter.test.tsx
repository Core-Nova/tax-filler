import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CSRF, type Handler, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const ART = '11111111-1111-4111-8111-111111111111';
const REQ = '00000000-0000-4000-8000-000000000001';
const T = '2026-12-01T10:00:00Z';

const summary = (status: 'draft' | 'published') => ({
  id: ART,
  slug: 'upload-a-document',
  language: 'bg',
  category: 'documents',
  title: 'Sample article',
  status,
  updatedAt: T,
});

const article = (status: 'draft' | 'published') => ({
  ...summary(status),
  body: 'First paragraph.\n\nSecond paragraph.',
  publishedAt: null,
});

/** admin-service through the BFF in miniature: articles start as one draft; publishing flips it. */
function helpApi(): Handler {
  let status: 'draft' | 'published' = 'draft';
  return (url, init) => {
    const method = init.method ?? 'GET';
    if (url === '/api/admin/help/articles' && method === 'GET') {
      return { status: 200, body: { articles: [summary(status)] } };
    }
    if (url === '/api/admin/help/articles' && method === 'POST')
      return { status: 201, body: article('draft') };
    if (url === `/api/admin/help/articles/${ART}/publish`) {
      status = 'published';
      return { status: 200, body: article(status) };
    }
    if (url === `/api/admin/help/articles/${ART}`) return { status: 200, body: article(status) };
    return undefined;
  };
}

const request = (state: 'open' | 'answered' | 'closed', replies: unknown[] = []) => ({
  id: REQ,
  userId: 'user-1',
  category: 'account',
  message: 'Synthetic question about signing in',
  status: state,
  createdAt: T,
  updatedAt: T,
  closedAt: state === 'closed' ? T : null,
  replies,
});

const reply = { id: ART, message: 'Synthetic answer', createdAt: T, authorId: 'support-1' };

function inboxApi(): Handler {
  return (url) => {
    if (url.startsWith('/api/admin/support/requests?status=')) {
      const row = { id: REQ, userId: 'user-1', category: 'account', status: 'open' };
      return {
        status: 200,
        body: { requests: [{ ...row, createdAt: T, updatedAt: T, replyCount: 0 }] },
      };
    }
    if (url === `/api/admin/support/requests/${REQ}`) return { status: 200, body: request('open') };
    if (url.endsWith('/replies')) return { status: 200, body: request('answered', [reply]) };
    if (url.endsWith('/close')) return { status: 200, body: request('closed', [reply]) };
    return undefined;
  };
}

describe('Help articles page (OP08)', () => {
  it('lists articles with their status and publishes a draft with the CSRF token', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), helpApi());
    renderApp('/help-articles');
    const row = await screen.findByTestId('article-row');
    expect(row.textContent).toContain('Draft');
    fireEvent.click(within(row).getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(screen.getByTestId('article-row').textContent).toContain('Published'),
    );
    const publish = calls.find((c) => c.url.endsWith('/publish'));
    expect(publish?.method).toBe('POST');
    expect(publish?.headers['x-csrf-token']).toBe(CSRF);
  });

  it('checks the form before sending and creates a draft', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), helpApi());
    renderApp('/help-articles');
    fireEvent.click(await screen.findByRole('button', { name: 'New article' }));
    const form = screen.getByRole('region', { name: 'New article' });
    fireEvent.change(within(form).getByLabelText('Address'), { target: { value: 'Bad Address' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save as draft' }));
    expect((await within(form).findByRole('alert')).textContent).toContain('lower case words');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    fireEvent.change(within(form).getByLabelText('Address'), {
      target: { value: 'reset-password' },
    });
    fireEvent.change(within(form).getByLabelText('Category'), { target: { value: 'account' } });
    fireEvent.change(within(form).getByLabelText('Title'), {
      target: { value: 'Reset the password' },
    });
    fireEvent.change(within(form).getByLabelText(/^Text/), {
      target: { value: 'Open the sign-in page.' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Save as draft' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'New article' })).toBeNull());
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      slug: 'reset-password',
      language: 'bg',
      category: 'account',
      title: 'Reset the password',
      body: 'Open the sign-in page.',
    });
  });

  it('says the feature is off when the service answers 404', async () => {
    mockFetch(signedInAs('ADMIN'), (url) =>
      url.startsWith('/api/admin/help') ? { status: 404, body: { code: 'not_found' } } : undefined,
    );
    renderApp('/help-articles');
    expect((await screen.findByRole('alert')).textContent).toContain('support.help_center');
  });

  it('is not open to SUPPORT', async () => {
    mockFetch(signedInAs('SUPPORT'), helpApi());
    renderApp('/help-articles');
    expect(await screen.findByText('Your role cannot open this section.')).toBeTruthy();
  });
});

describe('Support inbox page (OP08)', () => {
  it('opens a request, sends an answer and closes it after confirming', async () => {
    const calls = mockFetch(signedInAs('SUPPORT'), inboxApi());
    renderApp('/support');
    fireEvent.click(
      within(await screen.findByTestId('inbox-row')).getByRole('button', { name: 'Open' }),
    );
    const panel = await screen.findByRole('region', { name: 'Support request' });
    expect((await within(panel).findByTestId('request-message')).textContent).toContain(
      'Synthetic question',
    );

    fireEvent.change(within(panel).getByLabelText('Your answer'), {
      target: { value: ' Synthetic answer ' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Send answer' }));
    await within(panel).findByTestId('request-reply');
    expect(calls.find((c) => c.url.endsWith('/replies'))?.body).toEqual({
      message: 'Synthetic answer',
    });

    fireEvent.click(within(panel).getByRole('button', { name: 'Close request' }));
    const dialog = await screen.findByRole('dialog', { name: 'Close the request' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close request' }));
    await waitFor(() => expect(within(panel).queryByLabelText('Your answer')).toBeNull());
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.url.split('/').pop())).toEqual([
      'replies',
      'close',
    ]);
  });

  it('asks the service for the chosen status', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), inboxApi());
    renderApp('/support');
    await screen.findByTestId('inbox-row');
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'closed' } });
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('status=closed'))).toBe(true));
  });

  it('is not open to ANALYST', async () => {
    mockFetch(signedInAs('ANALYST'), inboxApi());
    renderApp('/support');
    expect(await screen.findByText('Your role cannot open this section.')).toBeTruthy();
  });
});
