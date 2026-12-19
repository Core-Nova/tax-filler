// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataAccessScreen } from '../src/features/account/components/DataAccessScreen';
import { SignedInHome } from '../src/features/home/components/SignedInHome';
import { messages } from '../src/i18n/messages';
import { renderDom } from './dom';

/**
 * Chaos checks of the client (Q09): when the BFF answers with what it says for a service that is down (502), slow
 * (504 `upstream_timeout`) or unavailable (503), the main screens say so in a notice of their own, keep what they can do
 * without that read, and work again on "try again". The BFF side is apps/bff/test/chaos.test.ts.
 */

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: string[];

const HOME = {
  case: { id: 'c1', taxYear: 2026, currency: 'EUR', status: 'in_progress', version: 1 },
  stages: ['questions', 'documents', 'details', 'review', 'prepared'].map((id) => ({
    id,
    state: id === 'questions' ? 'done' : 'not_started',
  })),
  progress: null,
  missingCount: 0,
  next: { screen: 'documents' },
};

beforeEach(() => {
  calls = [];
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/home': { status: 200, body: HOME },
    'GET /api/v1/cases': { status: 200, body: [] },
    'GET /api/v1/jurisdictions': { status: 200, body: { default: null, jurisdictions: [] } },
    'GET /api/v1/account/data-access': { status: 200, body: { items: [], nextCursor: null } },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push(key);
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

const FAILURES: [string, Reply][] = [
  [
    'a service that is down (502 upstream_error)',
    { status: 502, body: { code: 'upstream_error' } },
  ],
  [
    'a service that is slow (504 upstream_timeout)',
    { status: 504, body: { code: 'upstream_timeout' } },
  ],
  ['a service that is unavailable (503)', { status: 503, body: { code: 'upstream_error' } }],
];
const SLOW = { timeout: 8000 };

describe('Home', () => {
  it.each(FAILURES)(
    '%s: says so, keeps Continue and Documents, and recovers on try again',
    async (_n, failure) => {
      replies['GET /api/v1/home'] = failure;
      renderDom(<SignedInHome me={{ id: 'u1', roles: ['TAX_USER'] }} />);
      await waitFor(() => expect(screen.getByTestId('home-load-failed')).toBeTruthy(), SLOW);
      expect(screen.getByTestId('home-load-failed').textContent).toContain('Не успяхме да заредим');
      // what does not need the stages is still there
      expect(screen.getByTestId('start-interview')).toBeTruthy();
      expect(screen.getByTestId('open-documents')).toBeTruthy();
      expect(screen.getByTestId('open-account')).toBeTruthy();
      expect(screen.queryByTestId('stage-questions')).toBeNull();

      replies['GET /api/v1/home'] = { status: 200, body: HOME };
      fireEvent.click(screen.getByTestId('home-retry'));
      await waitFor(() => expect(screen.getByTestId('stage-questions')).toBeTruthy(), SLOW);
      expect(screen.queryByTestId('home-load-failed')).toBeNull();
      expect(screen.getByTestId('continue-return')).toBeTruthy();
    },
  );

  it('shows no notice while the stages load fine', async () => {
    renderDom(<SignedInHome me={{ id: 'u1', roles: ['TAX_USER'] }} />);
    await waitFor(() => expect(screen.getByTestId('stage-questions')).toBeTruthy());
    expect(screen.queryByTestId('home-load-failed')).toBeNull();
  });
});

describe('Who saw my data', () => {
  it("a slow service (504) gives the screen's own notice, not a blank list, and try again works", async () => {
    replies['GET /api/v1/account/data-access'] = {
      status: 504,
      body: { code: 'upstream_timeout' },
    };
    renderDom(<DataAccessScreen />);
    await waitFor(() => expect(screen.getByTestId('access-error')).toBeTruthy(), SLOW);
    expect(screen.getByTestId('access-error').textContent).toBe('Не успяхме да заредим списъка.');
    replies['GET /api/v1/account/data-access'] = {
      status: 200,
      body: { items: [], nextCursor: null },
    };
    fireEvent.click(screen.getByTestId('access-retry'));
    await waitFor(() => expect(screen.getByTestId('access-empty')).toBeTruthy(), SLOW);
  });
});

describe('the words for what the BFF says when a service fails', () => {
  it.each(['upstream_error', 'upstream_unavailable', 'upstream_timeout'])(
    '%s has its own text in both languages',
    (code) => {
      for (const lang of ['bg', 'en'] as const) {
        const text = messages[lang][`error.${code}` as keyof (typeof messages)['bg']];
        expect(text, `${lang} ${code}`).toBeTruthy();
        expect(text).not.toBe(messages[lang]['error.generic']);
      }
    },
  );
});
