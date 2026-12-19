// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { failureCode, refusalsOf } from '../src/graphql/errors';
import { PERSISTED_IDS, TYPENAME_TREES } from '../src/graphql/generated';
import { persistedFetch } from '../src/graphql/client';
import { withTypenames } from '../src/graphql/typenames';
import { useHome } from '../src/features/home/hooks/useHome';
import { useReturns } from '../src/features/home/hooks/useReturns';
import { useToday } from '../src/features/firm/hooks/useToday';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { Providers, useAuth } from '../src/providers';

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});

const CASE = {
  id: 'c1',
  taxYear: 2026,
  currency: 'EUR',
  status: 'in_progress',
  version: 1,
  jurisdiction: { country: 'XT', taxYear: 2026 },
  kind: 'original',
};
/** `GET /api/v1/home` for the fixture. */
const REST_HOME = {
  case: CASE,
  stages: [
    { id: 'questions', state: 'done' },
    { id: 'documents', state: 'in_progress' },
    { id: 'details', state: 'not_started' },
    { id: 'review', state: 'not_started' },
    { id: 'prepared', state: 'not_started' },
  ],
  progress: { answered: 3, total: 10 },
  missingCount: 2,
  next: { screen: 'documents' },
};
/** The same fixture as the `HomeScreen` operation answers it: nulls for what REST leaves out, no `__typename`. */
const GQL_HOME = {
  me: { id: 'u1', roles: [], tier: 'personal', via: 'cookie', csrfToken: 't' },
  home: {
    case: { id: 'c1', taxYear: 2026, status: 'in_progress', version: 1 },
    stages: REST_HOME.stages,
    progress: REST_HOME.progress,
    missingCount: 2,
    next: { screen: 'documents', key: null },
  },
  cases: [
    {
      id: 'c1',
      taxYear: 2026,
      country: null,
      jurisdiction: CASE.jurisdiction,
      currency: 'EUR',
      status: 'in_progress',
      version: 1,
      kind: 'original',
      originalCaseId: null,
      filedAt: null,
    },
  ],
  portalHome: null,
};
const REST_TODAY = {
  sections: [
    { key: 'my-work', count: 2, items: [{ key: 'open', count: 2 }] },
    { key: 'my-time', items: [{ hours: '1.00', targetHours: '8.00' }] },
  ],
  partial: ['risk'],
};
const GQL_TODAY = {
  me: { id: 'u1', roles: ['accountant'], via: 'cookie', csrfToken: 't' },
  firmToday: {
    sections: [
      { key: 'my-work', count: 2, items: [{ key: 'open', count: 2 }] },
      { key: 'my-time', count: null, items: [{ hours: '1.00', targetHours: '8.00' }] },
    ],
    partial: ['risk'],
  },
};
const LISTING = {
  default: { country: 'XT', taxYear: 2026, status: 'open', currency: 'EUR', languages: ['en'] },
  jurisdictions: [
    { country: 'XT', taxYear: 2026, status: 'open', currency: 'EUR', languages: ['en'] },
  ],
};

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
  headers: Record<string, string>;
}
let calls: Call[];
let graphql: Record<string, unknown>;
let rest: Record<string, unknown>;

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const named = (path: string) => calls.filter((c) => c.path === path);
const operationOf = (body: Call['body']) =>
  Object.entries(PERSISTED_IDS).find(
    ([, id]) =>
      (body?.extensions as { persistedQuery?: { sha256Hash?: string } } | undefined)?.persistedQuery
        ?.sha256Hash === id,
  )?.[0];

beforeEach(() => {
  calls = [];
  graphql = { HomeScreen: { data: GQL_HOME }, FirmToday: { data: GQL_TODAY } };
  rest = {
    '/api/v1/me': { id: 'u1', roles: [], via: 'cookie', csrfToken: 't' },
    '/api/v1/home': REST_HOME,
    '/api/v1/cases': [CASE],
    '/api/v1/jurisdictions': LISTING,
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const body = init?.body ? (JSON.parse(String(init.body)) as Call['body']) : undefined;
    calls.push({
      method: init?.method ?? 'GET',
      path,
      body,
      headers: (init?.headers ?? {}) as Record<string, string>,
    });
    if (path === '/api/graphql') return reply(graphql[operationOf(body) ?? ''] ?? { data: null });
    return path in rest ? reply(rest[path]) : reply({ code: 'not_found' }, 404);
  });
});
afterEach(() => {
  cleanup();
  setFlagOverride('bff.graphql', undefined);
});

const wrapper = ({ children }: { children: ReactNode }) => <Providers>{children}</Providers>;

/** The home hook once the person is known (the CSRF token arrives with `/me`). */
function useSignedInHome() {
  const { state } = useAuth();
  return useHome(state.status === 'signedIn');
}

describe('Home reads through REST or GraphQL by flag bff.graphql', () => {
  it('flag off: REST, no GraphQL request', async () => {
    const { result } = renderHook(() => useSignedInHome(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(named('/api/v1/home')).toHaveLength(1);
    expect(named('/api/graphql')).toHaveLength(0);
  });

  it('flag on: GraphQL, no REST read of the home view', async () => {
    setFlagOverride('bff.graphql', true);
    const { result } = renderHook(() => useSignedInHome(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(named('/api/v1/home')).toHaveLength(0);
    expect(named('/api/graphql')).toHaveLength(1);
  });

  it('gives the same view model for the same fixture', async () => {
    const off = renderHook(() => useSignedInHome(), { wrapper });
    await waitFor(() => expect(off.result.current.status).toBe('ready'));
    off.unmount();
    setFlagOverride('bff.graphql', true);
    const on = renderHook(() => useSignedInHome(), { wrapper });
    await waitFor(() => expect(on.result.current.status).toBe('ready'));
    expect(on.result.current).toEqual(off.result.current);
    expect(on.result.current).toEqual({ status: 'ready', home: REST_HOME });
  });

  it('sends the persisted id and no query text, with the cookie and the CSRF token', async () => {
    setFlagOverride('bff.graphql', true);
    const { result } = renderHook(() => useSignedInHome(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const call = named('/api/graphql')[0]!;
    expect(call.method).toBe('POST');
    expect(call.body).toMatchObject({
      extensions: { persistedQuery: { version: 1, sha256Hash: PERSISTED_IDS.HomeScreen } },
    });
    expect(call.body).not.toHaveProperty('query');
    expect(call.headers['x-csrf-token']).toBe('t');
  });

  it('a refused home part is the error state; the rest of the answer does not matter', async () => {
    setFlagOverride('bff.graphql', true);
    graphql.HomeScreen = {
      data: { ...GQL_HOME, home: null },
      errors: [
        { message: 'x', path: ['home'], extensions: { code: 'upstream_error', status: 502 } },
      ],
    };
    const { result } = renderHook(() => useSignedInHome(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('error'));
  });

  it('a refused cases part leaves the returns empty, as a failed REST read does', async () => {
    setFlagOverride('bff.graphql', true);
    graphql.HomeScreen = {
      data: { ...GQL_HOME, cases: null },
      errors: [{ message: 'x', path: ['cases'], extensions: { code: 'not_found', status: 404 } }],
    };
    const { result } = renderHook(
      () => {
        const { state } = useAuth();
        const on = state.status === 'signedIn';
        return { home: useHome(on), returns: useReturns(on) };
      },
      { wrapper },
    );
    await waitFor(() => expect(result.current.home.status).toBe('ready'));
    await waitFor(() => expect(named('/api/v1/jurisdictions').length).toBeGreaterThan(0));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 50));
    expect(result.current.returns.cases).toEqual([]);
    expect(result.current.returns.choices).toEqual([]);
    expect(named('/api/v1/cases')).toHaveLength(0);
  });

  it('the returns come from the same one request as the view', async () => {
    setFlagOverride('bff.graphql', true);
    const { result } = renderHook(
      () => {
        const { state } = useAuth();
        const on = state.status === 'signedIn';
        return { home: useHome(on), returns: useReturns(on) };
      },
      { wrapper },
    );
    await waitFor(() => expect(result.current.returns.cases).toHaveLength(1));
    expect(result.current.returns.cases[0]).toEqual(CASE);
    expect(named('/api/graphql')).toHaveLength(1);
    expect(named('/api/v1/cases')).toHaveLength(0);
  });
});

const renderToday = () => renderHook(() => useToday('bg'), { wrapper });

describe('the firm Today screen reads through GraphQL', () => {
  it('gives the screen REST gives, partial included', async () => {
    const { result } = renderToday();
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    expect(result.current.state).toEqual({ status: 'ready', data: REST_TODAY });
    expect(named('/api/graphql')[0]!.body).toMatchObject({
      extensions: { persistedQuery: { sha256Hash: PERSISTED_IDS.FirmToday } },
    });
    expect(named('/api/graphql')[0]!.body).not.toHaveProperty('query');
  });

  it('a refused part is the error state with the REST problem code', async () => {
    graphql.FirmToday = {
      data: { me: GQL_TODAY.me, firmToday: null },
      errors: [
        { message: 'x', path: ['firmToday'], extensions: { code: 'not_found', status: 404 } },
      ],
    };
    const { result } = renderToday();
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    expect(result.current.state).toEqual({ status: 'error', code: 'not_found' });
  });

  it('a failed request is the network error', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('offline');
    });
    const { result } = renderToday();
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    expect(result.current.state).toEqual({ status: 'error', code: 'network' });
  });
});

describe('the pieces', () => {
  it('puts the type names in by the generated tree and leaves JSON alone', () => {
    const out = withTypenames(GQL_TODAY, TYPENAME_TREES.FirmToday!) as {
      __typename: string;
      firmToday: { __typename: string; sections: { __typename: string; items: object[] }[] };
    };
    expect(out.__typename).toBe('Query');
    expect(out.firmToday.__typename).toBe('FirmScreen');
    expect(out.firmToday.sections.map((s) => s.__typename)).toEqual(['Section', 'Section']);
    expect(out.firmToday.sections[0]!.items[0]).toEqual({ key: 'open', count: 2 });
    expect(GQL_TODAY).not.toHaveProperty('__typename');
  });

  it('reads the refused fields and their codes', () => {
    const error = {
      graphQLErrors: [{ path: ['cases'], extensions: { code: 'not_found' } }, { path: ['x'] }],
      networkError: undefined,
    } as never;
    expect(refusalsOf(error).byField).toEqual({ cases: 'not_found', x: 'generic' });
    expect(failureCode(error, 'cases')).toBe('not_found');
    expect(failureCode(error, 'home')).toBe('generic');
    expect(failureCode(undefined, 'home')).toBe('generic');
  });

  it('refuses to send a query text', async () => {
    const send = vi.fn();
    const guarded = persistedFetch({
      baseUrl: 'http://x',
      fetchImpl: send as never,
      csrfToken: () => undefined,
      language: () => 'bg',
    });
    await expect(
      guarded('http://x/api/graphql', {
        method: 'POST',
        body: JSON.stringify({ query: '{ me { id } }' }),
      }),
    ).rejects.toThrow(/query text/);
    expect(send).not.toHaveBeenCalled();
  });

  it('sends a bearer token and no cookie or CSRF token on the phone, and renews once after a 401', async () => {
    const send = vi.fn(async (_url: unknown, init?: RequestInit) =>
      (init?.headers as Record<string, string>).authorization === 'Bearer new'
        ? reply({ data: {} })
        : reply({}, 401),
    );
    const bearer = { accessToken: async () => 'old', renew: async () => 'new' };
    const f = persistedFetch({
      baseUrl: 'http://x',
      fetchImpl: send as never,
      bearer,
      csrfToken: () => 'csrf',
      language: () => 'en',
    });
    const res = await f('http://x/api/graphql', { method: 'POST', body: '{}' });
    expect(res.status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
    const last = send.mock.calls[1]![1]!;
    expect(last.credentials).toBe('omit');
    expect(last.headers).not.toHaveProperty('x-csrf-token');
    expect(last.headers).toMatchObject({ authorization: 'Bearer new', 'accept-language': 'en' });
  });

  it('the generated file is up to date with contracts/graphql (pnpm --filter @taxfiller/client graphql:gen)', () => {
    // vitest runs from apps/client
    const script = resolve(process.cwd(), 'scripts/graphql-codegen.mjs');
    expect(() =>
      execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' }),
    ).not.toThrow();
  });
});
