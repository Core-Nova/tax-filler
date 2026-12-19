// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useApiErrorText } from '../src/api/query/useApiErrorText';
import { queryKeys } from '../src/api/query/keys';
import { useApiMutation } from '../src/api/query/useApiMutation';
import { useDelegations } from '../src/features/delegation/hooks/useDelegations';
import { useHome } from '../src/features/home/hooks/useHome';
import { useReturns } from '../src/features/home/hooks/useReturns';
import { Providers } from '../src/providers';
import { ApiError } from '../src/api/client';

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});

type Reply = { status: number; body?: unknown; headers?: Record<string, string> };
let calls: { key: string; body: unknown; headers: Record<string, string> }[];
let replies: Record<string, Reply | Reply[]>;

const HOME = { stages: [], next: { screen: 'interview' }, case: null };
const J = (country: string, taxYear: number) => ({
  country,
  taxYear,
  status: 'open',
  currency: 'EUR',
  languages: ['en'],
});
const LISTING = { default: J('XT', 2026), jurisdictions: [J('XT', 2026), J('XT', 2025)] };
const CASE = {
  id: 'c1',
  taxYear: 2026,
  jurisdiction: { country: 'XT', taxYear: 2026 },
  kind: 'original',
};

const nextReply = (key: string): Reply => {
  const r = replies[key];
  if (Array.isArray(r)) return r.length > 1 ? r.shift()! : r[0]!;
  return r ?? { status: 404, body: { code: 'not_found' } };
};
const called = (key: string) => calls.filter((c) => c.key === key);

beforeEach(() => {
  calls = [];
  replies = {
    'GET /api/v1/me': { status: 200, body: { id: 'u1', roles: [], via: 'cookie', csrfToken: 't' } },
    'GET /api/v1/home': { status: 200, body: HOME },
    'GET /api/v1/cases': { status: 200, body: [CASE] },
    'GET /api/v1/jurisdictions': { status: 200, body: LISTING },
    'GET /api/v1/jurisdictions/XT/2026/ui': { status: 404 },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined, headers });
    const r = nextReply(key);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json', ...(r.headers ?? {}) },
    });
  });
});
afterEach(cleanup);

const wrapper = ({ children }: { children: ReactNode }) => <Providers>{children}</Providers>;

describe('useHome on the query client', () => {
  it('asks nothing while signed out, then loads once signed in', async () => {
    const { result, rerender } = renderHook(({ on }) => useHome(on), {
      wrapper,
      initialProps: { on: false },
    });
    expect(result.current.status).toBe('loading');
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 30));
    expect(called('GET /api/v1/home')).toHaveLength(0);
    rerender({ on: true });
    await waitFor(() => expect(result.current.status).toBe('ready'));
  });

  it('repeats a 5xx twice, then shows the error; a 4xx is asked once', async () => {
    replies['GET /api/v1/home'] = { status: 503, body: { code: 'upstream_unavailable' } };
    const first = renderHook(() => useHome(true), { wrapper });
    await waitFor(() => expect(first.result.current.status).toBe('error'));
    expect(called('GET /api/v1/home')).toHaveLength(3);
    first.unmount();

    calls = [];
    replies['GET /api/v1/home'] = { status: 403, body: { code: 'permission_missing' } };
    const second = renderHook(() => useHome(true), { wrapper });
    await waitFor(() => expect(second.result.current.status).toBe('error'));
    expect(called('GET /api/v1/home')).toHaveLength(1);
  });

  it('recovers when a repeat works', async () => {
    const down = { status: 502, body: { code: 'upstream_unavailable' } };
    replies['GET /api/v1/home'] = [down, { status: 200, body: HOME }];
    const { result } = renderHook(() => useHome(true), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(called('GET /api/v1/home')).toHaveLength(2);
  });
});

describe('useReturns on the query client', () => {
  it('shows the cases and the jurisdictions still to start, and one read each', async () => {
    const { result } = renderHook(() => useReturns(true), { wrapper });
    await waitFor(() => expect(result.current.cases).toHaveLength(1));
    expect(result.current.choices.map((c) => c.taxYear)).toEqual([2025]);
    expect(called('GET /api/v1/cases')).toHaveLength(1);
    // the default jurisdiction of the providers and this hook share one answer
    expect(called('GET /api/v1/jurisdictions')).toHaveLength(1);
  });

  it('leaves both empty when a read fails', async () => {
    replies['GET /api/v1/jurisdictions'] = { status: 404, body: { code: 'not_found' } };
    const { result } = renderHook(() => useReturns(true), { wrapper });
    await waitFor(() => expect(called('GET /api/v1/jurisdictions').length).toBeGreaterThan(0));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 50));
    expect(result.current.cases).toEqual([]);
    expect(result.current.choices).toEqual([]);
  });

  it('starts a return with an idempotency key and asks for the cases again', async () => {
    replies['POST /api/v1/cases'] = { status: 201, body: { ...CASE, id: 'c2', taxYear: 2025 } };
    const { result } = renderHook(() => useReturns(true), { wrapper });
    await waitFor(() => expect(result.current.choices).toHaveLength(1));
    act(() => result.current.start(result.current.choices[0]!));
    await waitFor(() => expect(called('GET /api/v1/cases')).toHaveLength(2));
    expect(called('POST /api/v1/cases')[0]!.body).toEqual({ country: 'XT', taxYear: 2025 });
    expect(called('POST /api/v1/cases')[0]!.headers['idempotency-key']).toBeTruthy();
    expect(result.current.failed).toBe(false);
  });

  it('flags a refused start', async () => {
    replies['POST /api/v1/cases'] = { status: 422, body: { code: 'jurisdiction_not_open' } };
    const { result } = renderHook(() => useReturns(true), { wrapper });
    await waitFor(() => expect(result.current.choices).toHaveLength(1));
    act(() => result.current.start(result.current.choices[0]!));
    await waitFor(() => expect(result.current.failed).toBe(true));
  });
});

describe('useDelegations on the query client', () => {
  it('reads once and again on reload', async () => {
    replies['GET /api/v1/delegations'] = {
      status: 200,
      body: { asClient: [], asAccountant: [], invitations: [] },
    };
    const { result } = renderHook(() => useDelegations(), { wrapper });
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    act(() => result.current.reload());
    await waitFor(() => expect(called('GET /api/v1/delegations')).toHaveLength(2));
  });
});

function direct(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe('useApiMutation', () => {
  it('asks the listed queries again once the change worked, and not when it failed', async () => {
    const client = new QueryClient();
    let reads = 0;
    const view = renderHook(
      () => ({
        list: useQuery({ queryKey: queryKeys.cases.list(), queryFn: async () => ++reads }),
        change: useApiMutation({
          mutationFn: async (ok: boolean) => {
            if (!ok) throw new ApiError(409, 'outdated_version');
            return 'done';
          },
          invalidates: [queryKeys.cases.all],
        }),
      }),
      { wrapper: direct(client) },
    );
    await waitFor(() => expect(view.result.current.list.data).toBe(1));
    await act(() => view.result.current.change.mutateAsync(false).catch(() => undefined));
    expect(reads).toBe(1);
    await act(() => view.result.current.change.mutateAsync(true));
    await waitFor(() => expect(view.result.current.list.data).toBe(2));
  });

  it('gets its keys from the answer when given a function', async () => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.cases.detail('c9'), { v: 1 });
    const view = renderHook(
      () =>
        useApiMutation({
          mutationFn: async (id: string) => id,
          invalidates: (id) => [queryKeys.cases.detail(id)],
        }),
      { wrapper: direct(client) },
    );
    await act(() => view.result.current.mutateAsync('c9'));
    expect(client.getQueryState(queryKeys.cases.detail('c9'))?.isInvalidated).toBe(true);
  });
});

describe('useApiErrorText', () => {
  it('turns what a call threw into the text of its problem code', () => {
    const { result } = renderHook(() => useApiErrorText(), { wrapper });
    expect(result.current(new ApiError(403, 'permission_missing'))).toBe(
      'Нямаш права за това действие.',
    );
    expect(result.current(new ApiError(500, 'code_without_text'))).toBe(
      'Нещо се обърка. Опитай отново.',
    );
    expect(result.current(new ApiError(0, 'network'))).toBe('Няма връзка. Опитай отново.');
  });
});
