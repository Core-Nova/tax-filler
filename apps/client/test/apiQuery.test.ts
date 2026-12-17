import { QueryClient } from '@tanstack/react-query';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { Api, ApiError } from '../src/api/client';
import { errorCodeOf, errorMessageOf, hasStatus, toApiError } from '../src/api/query/apiError';
import { keyFactory, queryKeys } from '../src/api/query/keys';
import { STALE_MS, createQueryClient } from '../src/api/query/queryClient';
import { QUERY_MAX_RETRIES, queryRetryDelay, shouldRetryQuery } from '../src/api/query/queryRetry';
import { type ResponseOf, apiGet, apiRequest, buildPath } from '../src/api/typed';
import { errorText } from '../src/i18n/messages';

// never called: the lines below only have to compile, or not compile where marked
function wrongCalls(api: Pick<Api, 'request'>): void {
  // @ts-expect-error not a path of the contract
  void apiGet(api, '/api/v1/not-a-path');
  // @ts-expect-error the path parameter is required
  void apiGet(api, '/api/v1/cases/{caseId}');
  // @ts-expect-error a path that has no GET
  void apiRequest(api, 'get', '/api/v1/auth/logout');
}

describe('typed request layer', () => {
  it('fills path parameters (encoded) and leaves out empty query values', () => {
    expect(buildPath('/api/v1/cases/{caseId}', { caseId: 'a/b c' })).toBe(
      '/api/v1/cases/a%2Fb%20c',
    );
    expect(buildPath('/x', undefined, { at: 'q1', view: undefined, tag: ['a', 'b'] })).toBe(
      '/x?at=q1&tag=a&tag=b',
    );
    expect(() => buildPath('/api/v1/cases/{caseId}', {})).toThrow(/caseId/);
  });

  it('sends the method upper-cased with the built path and the body, and returns the answer', async () => {
    const request = vi.fn().mockResolvedValue({ jurisdictions: [] });
    const answer = await apiRequest({ request } as never, 'get', '/api/v1/jurisdictions');
    expect(answer).toEqual({ jurisdictions: [] });
    expect(request).toHaveBeenCalledWith('GET', '/api/v1/jurisdictions', undefined, undefined);

    await apiRequest({ request } as never, 'post', '/api/v1/cases', {
      body: { country: 'XT', taxYear: 2026 },
    });
    expect(request).toHaveBeenLastCalledWith(
      'POST',
      '/api/v1/cases',
      { country: 'XT', taxYear: 2026 },
      undefined,
    );
  });

  it('turns the request layer own repeats off for a read: the query client repeats it', async () => {
    const request = vi.fn().mockResolvedValue({});
    await apiGet({ request } as never, '/api/v1/home');
    expect(request).toHaveBeenCalledWith('GET', '/api/v1/home', undefined, { retries: 0 });
  });

  it('is typed from the contract (compile-time)', () => {
    expect(wrongCalls).toBeTypeOf('function');
    expectTypeOf<ResponseOf<'/api/v1/jurisdictions', 'get'>>().toHaveProperty('jurisdictions');
  });
});

describe('query keys', () => {
  it('are [feature, kind, ...parameters] and every key sits under its feature', () => {
    const f = keyFactory('things');
    expect(f.all).toEqual(['things']);
    expect(f.of('detail', 7)).toEqual(['things', 'detail', 7]);
    expect(queryKeys.cases.detail('c1')).toEqual(['cases', 'detail', 'c1']);
    expect(queryKeys.documents.list('c1')).toEqual(['documents', 'list', 'c1']);
  });

  it('never collide between features', () => {
    const keys = [
      queryKeys.session.me(),
      queryKeys.jurisdictions.list(),
      queryKeys.cases.list(),
      queryKeys.home.view(),
      queryKeys.workspaces.list(),
      queryKeys.account.sessions(),
      queryKeys.account.consents(),
      queryKeys.account.signInMethods(),
      queryKeys.delegations.mine(),
      queryKeys.delegations.clients(),
    ].map((k) => JSON.stringify(k));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('invalidating a feature reaches all its queries and no other', async () => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.account.sessions(), 1);
    client.setQueryData(queryKeys.account.consents(), 2);
    client.setQueryData(queryKeys.home.view(), 3);
    await client.invalidateQueries({ queryKey: queryKeys.account.all });
    expect(client.getQueryState(queryKeys.account.sessions())?.isInvalidated).toBe(true);
    expect(client.getQueryState(queryKeys.account.consents())?.isInvalidated).toBe(true);
    expect(client.getQueryState(queryKeys.home.view())?.isInvalidated).toBe(false);
  });
});

function failure(status: number, retryAfterMs?: number): ApiError {
  const e = new ApiError(status, status === 0 ? 'network' : 'x');
  if (retryAfterMs !== undefined) e.retryAfterMs = retryAfterMs;
  return e;
}

describe('retry policy of the query client', () => {
  it('repeats no connection, a timeout, 429 and every 5xx', () => {
    for (const status of [0, 408, 429, 500, 502, 503, 504]) {
      expect(shouldRetryQuery(0, failure(status))).toBe(true);
    }
  });

  it('never repeats a 4xx answer', () => {
    for (const status of [400, 401, 403, 404, 409, 410, 422]) {
      expect(shouldRetryQuery(0, failure(status))).toBe(false);
    }
  });

  it('stops after two repeats', () => {
    expect(QUERY_MAX_RETRIES).toBe(2);
    expect(shouldRetryQuery(1, failure(503))).toBe(true);
    expect(shouldRetryQuery(2, failure(503))).toBe(false);
  });

  it('does not wait for a server that asks for a very long wait, and never repeats an unknown throw', () => {
    expect(shouldRetryQuery(0, failure(429, 3000))).toBe(true);
    expect(shouldRetryQuery(0, failure(429, 60_000))).toBe(false);
    expect(shouldRetryQuery(0, new Error('boom'))).toBe(false);
  });

  it('waits at least as long as Retry-After', () => {
    expect(queryRetryDelay(0, failure(503), () => 0)).toBe(0);
    expect(queryRetryDelay(0, failure(429, 2500), () => 0)).toBe(2500);
  });

  it('is the default of createQueryClient, and a change is never repeated by it', () => {
    const defaults = createQueryClient(true).getDefaultOptions();
    expect(defaults.queries?.retry).toBe(shouldRetryQuery);
    expect(defaults.queries?.refetchOnWindowFocus).toBe(true);
    expect(defaults.mutations?.retry).toBe(false);
    expect(createQueryClient(false).getDefaultOptions().queries?.refetchOnWindowFocus).toBe(false);
  });

  it('has staleness by resource kind: live asks every time, reference data is kept longest', () => {
    expect(STALE_MS.live).toBe(0);
    expect(STALE_MS.live).toBeLessThan(STALE_MS.list);
    expect(STALE_MS.list).toBeLessThan(STALE_MS.reference);
  });
});

const bg = (code: string) => errorText('bg', code);
const en = (code: string) => errorText('en', code);

describe('one error type with the problem code', () => {
  it('reads the code of an ApiError and calls anything else generic', () => {
    expect(errorCodeOf(new ApiError(403, 'permission_missing'))).toBe('permission_missing');
    expect(errorCodeOf(new ApiError(0, 'network'))).toBe('network');
    expect(errorCodeOf(new TypeError('x'))).toBe('generic');
    expect(errorCodeOf(undefined)).toBe('generic');
    expect(toApiError('x')).toBeInstanceOf(ApiError);
    expect(hasStatus(new ApiError(404, 'not_found'), 403, 404)).toBe(true);
    expect(hasStatus(new Error('x'), 404)).toBe(false);
  });

  it('maps the code through the error texts in both languages; an unknown code reads as the generic text', () => {
    expect(errorMessageOf(bg, new ApiError(403, 'permission_missing'))).toBe(
      'Нямаш права за това действие.',
    );
    expect(errorMessageOf(en, new ApiError(403, 'permission_missing'))).toBe(
      'You do not have permission to do this.',
    );
    expect(errorMessageOf(en, new ApiError(0, 'network'))).toBe('No connection. Try again.');
    expect(errorMessageOf(en, new ApiError(500, 'a_code_nobody_wrote_text_for'))).toBe(
      'Something went wrong. Try again.',
    );
    expect(errorMessageOf(bg, new Error('boom'))).toBe(errorText('bg', 'generic'));
  });
});

describe('the request layer hands the server wait to the query client', () => {
  it('keeps Retry-After on the ApiError of a 429', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ code: 'rate_limited' }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '3' },
      })) as typeof fetch;
    const api = new Api({ baseUrl: 'http://x', fetchImpl, sleep: async () => undefined });
    const error = await apiGet(api, '/api/v1/home').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('rate_limited');
    expect((error as ApiError).retryAfterMs).toBe(3000);
  });
});
