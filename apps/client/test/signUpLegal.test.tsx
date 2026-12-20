// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SignUp from '../src/app/sign-up';
import { LegalScreen } from '../src/features/legal/components/LegalScreen';
import { signUpProblem } from '../src/features/auth/model/signUpForm';
import { legalFileName } from '../src/features/legal/model/format';
import { printCss } from '../src/web/print';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  canGoBack: () => false,
}));
vi.mock('expo-router', () => ({ useRouter: () => router }));

const TEXT = {
  document: 'terms',
  language: 'bg',
  version: '2026-12',
  effective: '2026-12-01',
  markdown: '# Общи условия\n\nПърви ред.\n',
};

interface Call {
  method: string;
  path: string;
  body: unknown;
}
let calls: Call[];
let registerReply: { status: number; body: unknown };

beforeEach(() => {
  calls = [];
  router.push.mockClear();
  registerReply = { status: 202, body: { status: 'verification_sent' } };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const path = new URL(url, 'http://localhost').pathname;
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    });
    let reply = { status: 401, body: { code: 'unauthenticated' } as unknown };
    if (path.startsWith('/api/v1/legal/')) reply = { status: 200, body: TEXT };
    if (path === '/api/v1/auth/register') reply = registerReply;
    return Promise.resolve(
      new Response(JSON.stringify(reply.body), {
        status: reply.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  const url = URL as unknown as Record<string, unknown>;
  delete url.createObjectURL;
  delete url.revokeObjectURL;
});

const type = (testID: string, value: string) => {
  fireEvent.change(screen.getByTestId(testID), { target: { value } });
};
const registers = () => calls.filter((c) => c.path === '/api/v1/auth/register');

describe('sign-up: the texts before the button (V15)', () => {
  it('shows the links to the terms and the privacy notice above the button, and opens them', () => {
    renderDom(<SignUp />);
    const terms = screen.getByTestId('sign-up-terms-link');
    const privacy = screen.getByTestId('sign-up-privacy-link');
    const button = screen.getByTestId('submit-sign-up');
    const before = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(terms.compareDocumentPosition(button) & before).toBeTruthy();
    expect(privacy.compareDocumentPosition(button) & before).toBeTruthy();
    expect(terms.getAttribute('role')).toBe('link');
    expect(terms.textContent).toContain('запазиш или отпечаташ');
    fireEvent.click(terms);
    fireEvent.click(privacy);
    expect(router.push.mock.calls).toEqual([['/legal/terms'], ['/legal/privacy']]);
  });
});

describe('sign-up: input can be corrected before it is sent', () => {
  it('names a wrong address at the address and a short password at the password, and sends nothing', () => {
    renderDom(<SignUp />);
    type('email', 'not-an-address');
    type('password', 'long enough pw');
    fireEvent.click(screen.getByTestId('submit-sign-up'));
    expect(screen.getByTestId('field-error').textContent).toBe('Провери имейла.');
    type('email', 'person@example.test');
    expect(screen.queryByTestId('field-error')).toBeNull();
    type('password', 'short');
    fireEvent.click(screen.getByTestId('submit-sign-up'));
    expect(screen.getByTestId('field-error').textContent).toContain('поне 10 знака');
    expect(registers()).toEqual([]);
  });

  it('says why an unticked box stops the button, and the message goes when the box is ticked', () => {
    renderDom(<SignUp />);
    type('email', 'person@example.test');
    type('password', 'long enough pw');
    fireEvent.click(screen.getByTestId('submit-sign-up'));
    const alert = screen.getByTestId('sign-up-error');
    expect(alert.textContent).toBe('За да създадеш профил, приеми общите условия.');
    expect(alert.getAttribute('role')).toBe('alert');
    fireEvent.click(screen.getByTestId('accept-terms'));
    expect(screen.queryByTestId('sign-up-error')).toBeNull();
    expect(registers()).toEqual([]);
  });

  it('keeps what was typed after a server refusal and lets the person send it again', async () => {
    registerReply = { status: 409, body: { code: 'email_unavailable' } };
    renderDom(<SignUp />);
    type('email', 'person@example.test');
    type('password', 'long enough pw');
    fireEvent.click(screen.getByTestId('accept-terms'));
    fireEvent.click(screen.getByTestId('submit-sign-up'));
    await screen.findByTestId('sign-up-error');
    expect(screen.getByTestId('sign-up-error').textContent).toContain('Този имейл');
    expect(screen.getByTestId<HTMLInputElement>('email').value).toBe('person@example.test');
    registerReply = { status: 202, body: {} };
    type('email', 'other@example.test');
    fireEvent.click(screen.getByTestId('submit-sign-up'));
    await screen.findByTestId('sent-title');
    expect(registers().map((c) => c.body)).toEqual([
      { email: 'person@example.test', password: 'long enough pw', acceptTerms: true },
      { email: 'other@example.test', password: 'long enough pw', acceptTerms: true },
    ]);
  });

  it('checks the form in one place', () => {
    expect(signUpProblem('a@b.test', 'long enough pw', true)).toBeUndefined();
    expect(signUpProblem(' a@b.test ', 'long enough pw', true)).toBeUndefined();
    expect(signUpProblem('a@b', 'long enough pw', true)?.code).toBe('invalid_email');
    expect(signUpProblem('a@b.test', '123456789', true)?.code).toBe('password_too_short');
    expect(signUpProblem('a@b.test', '1234567890', false)).toEqual({
      field: 'form',
      code: 'terms_not_accepted',
    });
  });
});

describe('legal text: print or save', () => {
  it('prints through the browser and the paper copy leaves out the buttons', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    renderDom(<LegalScreen document="terms" />);
    await waitFor(() => screen.getByTestId('legal-print'));
    expect(screen.getByTestId('legal-print').getAttribute('role')).toBe('link');
    expect(screen.getByTestId('legal-actions').getAttribute('data-print')).toBe('hide');
    expect(screen.getByTestId('legal-title').closest('[data-print="page"]')).not.toBeNull();
    fireEvent.click(screen.getByTestId('legal-print'));
    expect(print).toHaveBeenCalledTimes(1);
    expect(printCss()).toContain('[data-print="hide"]');
  });

  it('saves the text as served as a Markdown file named after the version and language', async () => {
    const urls: Blob[] = [];
    const url = URL as unknown as Record<string, unknown>;
    url.createObjectURL = (blob: Blob) => {
      urls.push(blob);
      return 'blob:legal';
    };
    url.revokeObjectURL = () => undefined;
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    renderDom(<LegalScreen document="terms" />);
    await waitFor(() => screen.getByTestId('legal-save'));
    expect(screen.getByTestId('legal-save').textContent).toBe('Запази като файл');
    fireEvent.click(screen.getByTestId('legal-save'));
    await screen.findByTestId('legal-save-status');
    expect(names).toEqual(['terms-2026-12.bg.md']);
    expect(urls[0]?.type).toBe('text/markdown');
    expect(urls[0]?.size).toBe(new TextEncoder().encode(TEXT.markdown).length);
    expect(screen.getByTestId('legal-save-status').textContent).toBe('Текстът е запазен.');
  });

  it('has no print or save control while the text is not shown', () => {
    renderDom(<LegalScreen document="terms" />);
    expect(screen.queryByTestId('legal-actions')).toBeNull();
  });

  it('names files from the version and the language only', () => {
    expect(legalFileName('privacy', '2026-12/../x', 'en')).toBe('privacy-2026-12----x.en.md');
    expect(legalFileName('terms', '1', 'xx')).toBe('terms-1.bg.md');
  });
});
