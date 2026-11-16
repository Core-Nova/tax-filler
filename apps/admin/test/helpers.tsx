import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { App } from '../src/app/App';

export interface Reply {
  status: number;
  body?: unknown;
}

export type Handler = (url: string, init: RequestInit) => Reply | undefined;

export interface Recorded {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** Replaces fetch: each handler may answer a request; the first that does wins. Returns what was sent. */
export function mockFetch(...handlers: Handler[]): Recorded[] {
  const calls: Recorded[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({
        url,
        method: init.method ?? 'GET',
        headers: (init.headers ?? {}) as Record<string, string>,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      for (const handler of handlers) {
        const reply = handler(url, init);
        if (reply) {
          const text = reply.body === undefined ? null : JSON.stringify(reply.body);
          return new Response(text, { status: reply.status });
        }
      }
      return new Response(JSON.stringify({ code: 'not_mocked' }), { status: 404 });
    }),
  );
  return calls;
}

export const CSRF = 'csrf-token-1';

/** Answers `/api/admin/me` for a signed-in admin with the given roles. */
export function signedInAs(...roles: string[]): Handler {
  return (url) =>
    url === '/api/admin/me'
      ? { status: 200, body: { user: { id: 'admin-1' }, roles, csrfToken: CSRF } }
      : undefined;
}

export function renderApp(path = '/') {
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <App />
    </MemoryRouter>,
  );
}
