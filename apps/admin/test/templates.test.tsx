import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Handler, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const LIST = {
  items: [
    {
      name: 'verify_email',
      category: 'transactional',
      locales: ['bg', 'en'],
      params: [
        {
          name: 'link',
          kind: 'link',
          sample: 'https://app.taxfiller.localhost/verify?token=sample',
        },
      ],
    },
    { name: 'password_reset', category: 'security', locales: ['bg', 'en'], params: [] },
  ],
};

const preview = (name: string, locale: string) => ({
  name,
  locale,
  subject: `Subject ${name} ${locale}`,
  html: '<p>Sample HTML</p>',
  text: 'Sample plain text',
});

const api =
  (
    testSend: { status: number; body?: unknown } = { status: 200, body: { status: 'sent' } },
  ): Handler =>
  (url, init) => {
    if (url === '/api/admin/templates') return { status: 200, body: LIST };
    const match = /^\/api\/admin\/templates\/([a-z_]+)\/(bg|en)(\/test-send)?$/.exec(url);
    if (!match) return undefined;
    if (match[3]) return init.method === 'POST' ? testSend : undefined;
    return { status: 200, body: preview(match[1] as string, match[2] as string) };
  };

async function openPreview() {
  fireEvent.click((await screen.findAllByRole('button', { name: 'Preview' }))[0] as HTMLElement);
  return screen.findByTestId('preview');
}

describe('Email templates page (X18)', () => {
  it('lists every template with its category and languages', async () => {
    mockFetch(signedInAs('ADMIN'), api());
    renderApp('/email');
    const rows = await screen.findAllByTestId('template-row');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('verify_email'),
      expect.stringContaining('password_reset'),
    ]);
    expect(within(rows[1] as HTMLElement).getByText('Security (always sent)')).toBeTruthy();
  });

  it('previews in a sandboxed frame with the sample values, and switches language and plain text', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), api());
    renderApp('/email');
    const panel = await openPreview();
    expect(await within(panel).findByTestId('subject')).toBeTruthy();
    expect(within(panel).getByTestId('subject').textContent).toBe('Subject verify_email en');
    const frame = panel.querySelector('iframe') as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('');
    expect(frame.getAttribute('srcdoc')).toContain('Sample HTML');
    expect(
      within(panel).getByText('https://app.taxfiller.localhost/verify?token=sample'),
    ).toBeTruthy();
    fireEvent.change(within(panel).getByRole('combobox'), { target: { value: 'bg' } });
    await waitFor(() =>
      expect(within(panel).getByTestId('subject').textContent).toBe('Subject verify_email bg'),
    );
    fireEvent.click(within(panel).getByRole('button', { name: 'Show plain text' }));
    expect(within(panel).getByTestId('plain').textContent).toBe('Sample plain text');
    expect(calls.map((c) => c.url)).toContain('/api/admin/templates/verify_email/bg');
  });

  it('asks first, then sends with the CSRF token, no body and no address', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), api());
    renderApp('/email');
    const panel = await openPreview();
    fireEvent.click(within(panel).getByRole('button', { name: 'Send test to me' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/your own verified address/)).toBeTruthy();
    expect(calls.filter((c) => c.url.endsWith('/test-send'))).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Test mail sent to your own address')).toBeTruthy();
    const sent = calls.filter((c) => c.url.endsWith('/test-send'));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      url: '/api/admin/templates/verify_email/en/test-send',
      method: 'POST',
      body: undefined,
    });
    expect(sent[0]?.headers['x-csrf-token']).toBeTruthy();
  });

  it.each([
    ['no_verified_address', 'Your account has no verified email address to send the test to.'],
    ['rate_limited', 'Five test mails an hour is the limit. Try again later.'],
  ])('says in words why a test send failed (%s)', async (code, text) => {
    mockFetch(
      signedInAs('ADMIN'),
      api({ status: code === 'rate_limited' ? 429 : 409, body: { code } }),
    );
    renderApp('/email');
    const panel = await openPreview();
    fireEvent.click(within(panel).getByRole('button', { name: 'Send test to me' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Send' }),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(text);
  });

  it('explains a switched-off feature (the flag)', async () => {
    mockFetch(signedInAs('ADMIN'), (url) =>
      url === '/api/admin/templates' ? { status: 404, body: { code: 'not_found' } } : undefined,
    );
    renderApp('/email');
    expect((await screen.findByRole('alert')).textContent).toContain('admin.email_templates');
  });

  it('is not offered to SUPPORT or ANALYST, and a typed address does not open it', async () => {
    const calls = mockFetch(signedInAs('SUPPORT'), api());
    renderApp('/email');
    expect(await screen.findByText('Your role cannot open this section.')).toBeTruthy();
    expect(calls.some((c) => c.url.startsWith('/api/admin/templates'))).toBe(false);
  });
});
