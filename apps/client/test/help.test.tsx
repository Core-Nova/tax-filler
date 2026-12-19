// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HelpArticleScreen } from '../src/features/help/components/HelpArticleScreen';
import { HelpScreen } from '../src/features/help/components/HelpScreen';
import { HelpSection } from '../src/features/help/components/HelpSection';
import { SupportScreen } from '../src/features/help/components/SupportScreen';
import { paragraphs, toRequest } from '../src/features/help/model/help';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { helpMessages } from '../src/i18n/helpMessages';
import { useI18n } from '../src/providers';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
  Redirect: () => null,
}));

type Reply = { status: number; body?: unknown };
interface Call {
  method: string;
  url: string;
  body: unknown;
  csrf: string | null;
}

const T = '2026-12-01T10:00:00Z';
const REQ = '0f8fad5b-d9cb-469f-a165-70867728950e';
const summary = {
  id: 'a1',
  slug: 'upload-a-document',
  language: 'bg',
  category: 'documents',
  status: 'published',
};
const article = {
  ...summary,
  title: 'Как да кача документ',
  body: 'Първи абзац.\n\nВтори абзац.',
  updatedAt: T,
  publishedAt: T,
};
const request = {
  id: REQ,
  category: 'account',
  message: 'Синтетичен въпрос за входа',
  status: 'answered',
  createdAt: T,
  updatedAt: T,
  replies: [{ id: 'r1', message: 'Синтетичен отговор', createdAt: T }],
};

let calls: Call[];
let replies: Record<string, Reply>;

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  router.push.mockClear();
  setFlagOverride('support.help_center', true);
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/help/articles?lang=bg': {
      status: 200,
      body: { articles: [{ ...summary, title: article.title, updatedAt: T }] },
    },
    'GET /api/v1/help/articles?lang=bg&q=%D0%BF%D0%B0%D1%80%D0%BE%D0%BB%D0%B0': {
      status: 200,
      body: { articles: [] },
    },
    'GET /api/v1/help/articles/upload-a-document?lang=bg': { status: 200, body: article },
    'GET /api/v1/support/requests': { status: 200, body: { requests: [request] } },
    'POST /api/v1/support/requests': {
      status: 201,
      body: { ...request, status: 'open', replies: [] },
    },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url: u.pathname + u.search, body, csrf: headers['x-csrf-token'] ?? null });
    const r = replies[`${method} ${u.pathname}${u.search}`] ?? {
      status: 404,
      body: { code: 'not_found' },
    };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

afterEach(() => {
  setFlagOverride('support.help_center', undefined);
  vi.unstubAllGlobals();
});

function LanguageSwitch() {
  const { toggle } = useI18n();
  return <button type="button" data-testid="lang" onClick={toggle} />;
}

describe('Help (OP08)', () => {
  it('switching the language reloads the articles in the new language', async () => {
    replies['GET /api/v1/help/articles?lang=en'] = {
      status: 200,
      body: { articles: [{ ...summary, language: 'en', title: 'How to upload a document' }] },
    };
    renderDom(
      <>
        <LanguageSwitch />
        <HelpScreen />
      </>,
    );
    await waitFor(() => expect(screen.getByText('Как да кача документ')).toBeTruthy());
    fireEvent.click(screen.getByTestId('lang'));
    await waitFor(() => expect(screen.getByText('How to upload a document')).toBeTruthy());
    expect(screen.queryByText('Как да кача документ')).toBeNull();
    expect(calls.map((c) => c.url)).toContain('/api/v1/help/articles?lang=en');
  });

  it('lists the published articles in the person language and opens one', async () => {
    renderDom(<HelpScreen />);
    await waitFor(() => expect(screen.getByTestId('help-article-upload-a-document')).toBeTruthy());
    expect(screen.getByTestId('help-title').textContent).toBe('Помощ');
    fireEvent.click(screen.getByTestId('help-article-upload-a-document'));
    expect(router.push).toHaveBeenCalledWith('/help/upload-a-document');
  });

  it('searches the titles and says when nothing matches', async () => {
    renderDom(<HelpScreen />);
    await waitFor(() => expect(screen.getByTestId('help-article-upload-a-document')).toBeTruthy());
    fireEvent.change(screen.getByTestId('help-search'), { target: { value: 'парола' } });
    await waitFor(() => expect(screen.getByTestId('help-empty')).toBeTruthy());
    expect(calls.some((c) => c.url.includes('q=%D0%BF'))).toBe(true);
  });

  it('shows an article as paragraphs', async () => {
    renderDom(<HelpArticleScreen slug="upload-a-document" />);
    await waitFor(() =>
      expect(screen.getByTestId('article-title').textContent).toBe(article.title),
    );
    expect(screen.getAllByTestId('article-paragraph').map((p) => p.textContent)).toEqual([
      'Първи абзац.',
      'Втори абзац.',
    ]);
  });

  it('says an unpublished article is no longer here', async () => {
    renderDom(<HelpArticleScreen slug="gone" />);
    await waitFor(() => expect(screen.getByTestId('article-missing')).toBeTruthy());
  });

  it('goes back to the start and asks nothing while the flag is off', async () => {
    setFlagOverride('support.help_center', false);
    renderDom(<HelpScreen />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(calls.some((c) => c.url.startsWith('/api/v1/help'))).toBe(false);
  });

  it('shows the account links only with the flag on', async () => {
    const view = renderDom(<HelpSection />);
    expect(screen.getByTestId('help-section')).toBeTruthy();
    view.unmount();
    setFlagOverride('support.help_center', false);
    renderDom(<HelpSection />);
    expect(screen.queryByTestId('help-section')).toBeNull();
  });
});

describe('Contact support (OP08)', () => {
  it('shows my requests with the answer from support', async () => {
    renderDom(<SupportScreen />);
    await waitFor(() => expect(screen.getByTestId(`support-request-${REQ}`)).toBeTruthy());
    expect(screen.getByTestId(`support-request-${REQ}`).textContent).toContain('Отговорено');
    expect(screen.getByTestId('support-reply-r1').textContent).toContain('Синтетичен отговор');
  });

  it('asks for a subject and a message before sending, then sends with the CSRF token', async () => {
    renderDom(<SupportScreen />);
    await waitFor(() => expect(screen.getByTestId('support-send')).toBeTruthy());
    fireEvent.click(screen.getByTestId('support-send'));
    await waitFor(() =>
      expect(screen.getByTestId('field-error').textContent).toBe('Избери за какво става дума.'),
    );
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    fireEvent.click(screen.getByTestId('support-category-documents'));
    fireEvent.change(screen.getByTestId('support-message'), {
      target: { value: '  Синтетичен въпрос  ' },
    });
    fireEvent.click(screen.getByTestId('support-send'));
    await waitFor(() => expect(screen.getByTestId('support-sent')).toBeTruthy());
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toEqual({ category: 'documents', message: 'Синтетичен въпрос' });
    expect(post?.csrf).toBe('csrf-1');
  });

  it('explains the limit of open requests', async () => {
    replies['POST /api/v1/support/requests'] = {
      status: 409,
      body: { code: 'too_many_open_requests' },
    };
    renderDom(<SupportScreen />);
    await waitFor(() => expect(screen.getByTestId('support-send')).toBeTruthy());
    fireEvent.click(screen.getByTestId('support-category-other'));
    fireEvent.change(screen.getByTestId('support-message'), { target: { value: 'Въпрос' } });
    fireEvent.click(screen.getByTestId('support-send'));
    await waitFor(() =>
      expect(screen.getByTestId('support-error').textContent).toContain('пет отворени'),
    );
  });
});

describe('help model and copy', () => {
  it('splits paragraphs at blank lines and checks a request', () => {
    expect(paragraphs('a\n\n\nb\nc\n')).toEqual(['a', 'b\nc']);
    expect(toRequest(undefined, 'x')).toEqual({ ok: false, error: 'help.support.chooseCategory' });
    expect(toRequest('other', '   ')).toEqual({ ok: false, error: 'help.support.messageRequired' });
    expect(toRequest('other', 'x'.repeat(4001))).toEqual({
      ok: false,
      error: 'help.support.messageTooLong',
    });
    expect(toRequest('other', ' hi ')).toEqual({
      ok: true,
      value: { category: 'other', message: 'hi' },
    });
  });

  it('has every key in Bulgarian and English', () => {
    expect(Object.keys(helpMessages.bg).sort()).toEqual(Object.keys(helpMessages.en).sort());
  });
});
