// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LegalFooter } from '../src/features/legal/components/LegalFooter';
import { LegalScreen } from '../src/features/legal/components/LegalScreen';
import { LegalSection } from '../src/features/legal/components/LegalSection';
import { isLegalDocument, linkTarget } from '../src/features/legal/model/documents';
import { parseInline, parseMarkdown } from '../src/features/legal/model/markdown';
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
  markdown: [
    '# Общи условия',
    '',
    'Първи ред с **удебелено** и [поверителност](privacy-notice.bg.md).',
    '<script>alert(1)</script> [лошо](javascript:alert(1))',
    '',
    '- едно',
    '- две',
    '',
    '| Бисквитка | Цел |',
    '| --- | --- |',
    '| `tf_session` | вход |',
  ].join('\n'),
};

let urls: string[];
let reply: { status: number; body: unknown };

beforeEach(() => {
  urls = [];
  router.push.mockClear();
  reply = { status: 200, body: TEXT };
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

describe('markdown model', () => {
  it('reads blocks and keeps raw HTML as text', () => {
    const blocks = parseMarkdown(TEXT.markdown);
    expect(blocks.map((b) => b.kind)).toEqual(['heading', 'paragraph', 'list', 'table']);
    const para = blocks[1];
    const texts = para?.kind === 'paragraph' ? para.inline.filter((i) => i.kind === 'text') : [];
    expect(texts.some((i) => i.text.includes('<script>alert(1)</script>'))).toBe(true);
    const table = blocks[3];
    expect(table).toEqual({
      kind: 'table',
      header: ['Бисквитка', 'Цел'],
      rows: [['`tf_session`', 'вход']],
    });
  });

  it('does not take "1.1 text" for a numbered list, and takes "1. text"', () => {
    expect(parseMarkdown('1.1 Who we are')[0]?.kind).toBe('paragraph');
    expect(parseMarkdown('1. one\n2. two')[0]).toMatchObject({ kind: 'list', ordered: true });
  });

  it('splits inline pieces', () => {
    expect(parseInline('a *b* `c`')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'em', text: 'b' },
      { kind: 'text', text: ' ' },
      { kind: 'code', text: 'c' },
    ]);
  });
});

describe('links and documents', () => {
  it('allows web, mail and the sibling texts only', () => {
    expect(linkTarget('https://nra.bg')).toEqual({ kind: 'external', url: 'https://nra.bg' });
    expect(linkTarget('mailto:support@example.com').kind).toBe('external');
    expect(linkTarget('privacy-notice.en.md')).toEqual({ kind: 'route', path: '/legal/privacy' });
    expect(linkTarget('cookie-notice.bg.md#x')).toEqual({ kind: 'route', path: '/legal/cookies' });
    expect(linkTarget('javascript:alert(1)').kind).toBe('none');
    expect(linkTarget('../secret.md').kind).toBe('none');
    expect(isLegalDocument('terms')).toBe(true);
    expect(isLegalDocument('accountant-terms')).toBe(true);
    expect(linkTarget('data-processing-addendum.en.md')).toEqual({
      kind: 'route',
      path: '/legal/data-processing-addendum',
    });
    expect(isLegalDocument('dpia-draft')).toBe(false);
  });
});

describe('LegalScreen', () => {
  it('shows version and date, renders the text and no raw HTML', async () => {
    renderDom(<LegalScreen document="terms" />);
    await waitFor(() => expect(screen.getByTestId('legal-version')).toBeTruthy());
    expect(urls[0]).toContain('/api/v1/legal/terms?lang=bg');
    expect(screen.getByTestId('legal-version').textContent).toContain('Версия 2026-12');
    expect(screen.getByTestId('legal-version').textContent).toContain('в сила от');
    const markdown = screen.getByTestId('markdown');
    expect(markdown.querySelector('script')).toBeNull();
    expect(markdown.textContent).toContain('<script>alert(1)</script>');
    expect(markdown.textContent).toContain('лошо');
    fireEvent.click(screen.getByText('поверителност'));
    expect(router.push).toHaveBeenCalledWith('/legal/privacy');
  });

  it('asks for English after the language switch', async () => {
    renderDom(<LegalScreen document="privacy" />);
    await waitFor(() => screen.getByTestId('legal-version'));
    fireEvent.click(screen.getByTestId('legal-language'));
    await waitFor(() => expect(urls.some((u) => u.includes('lang=en'))).toBe(true));
  });

  it('says a draft is not in force and offers a retry after a failure', async () => {
    reply = { status: 200, body: { ...TEXT, effective: null } };
    const { unmount } = renderDom(<LegalScreen document="terms" />);
    await waitFor(() =>
      expect(screen.getByTestId('legal-version').textContent).toContain('чернова'),
    );
    unmount();
    reply = { status: 502, body: { code: 'upstream_error' } };
    renderDom(<LegalScreen document="terms" />);
    await waitFor(() => screen.getByTestId('legal-error'));
    reply = { status: 200, body: TEXT };
    fireEvent.click(screen.getByTestId('legal-retry'));
    await waitFor(() => screen.getByTestId('legal-version'));
  });
});

describe('footer and account section', () => {
  it('link to the three pages', () => {
    const { unmount } = renderDom(<LegalFooter />);
    fireEvent.click(screen.getByTestId('legal-footer-cookies'));
    expect(router.push).toHaveBeenCalledWith('/legal/cookies');
    unmount();
    renderDom(<LegalSection />);
    fireEvent.click(screen.getByTestId('open-legal-terms'));
    expect(router.push).toHaveBeenCalledWith('/legal/terms');
    expect(screen.getByTestId('open-legal-privacy')).toBeTruthy();
  });
});
