// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let segments: string[] = [];
// the root layout's tracker reads the matched segments; the consent barrel reaches the router too
vi.mock('expo-router', () => ({ useSegments: () => segments, useRouter: () => ({}) }));

import { Api } from '../src/api/client';
import { PageViewTracker } from '../src/features/analytics';
import { usePageViews } from '../src/features/analytics/hooks/usePageViews';
import {
  type BrowserSignals,
  MAX_ROUTE_LENGTH,
  isRouteTemplate,
  refusesTracking,
  routeTemplate,
} from '../src/features/analytics/model/pageView';
import { allPurposes, buildRecord } from '../src/features/cookieConsent/model/consent';
import { resetConsent, setConsentRecord } from '../src/features/cookieConsent/model/consentStore';
import { FLAG_DEFINITIONS, setFlagOverride } from '../src/features/flags/useFlag';
import { renderDom } from './dom';

const VIEW_URL = /\/api\/analytics\/view$/;
const NO_SIGNALS: BrowserSignals = { doNotTrack: null };
const clock = () => new Date('2026-01-01T00:00:00Z');

const grantAnalytics = (granted: boolean) =>
  setConsentRecord(buildRecord(allPurposes(granted), clock));

beforeEach(() => {
  segments = [];
  setFlagOverride('ops.product_analytics', true);
  grantAnalytics(true);
});

afterEach(() => {
  setFlagOverride('ops.product_analytics', undefined);
  resetConsent();
  vi.unstubAllGlobals();
});

describe('route template rule (same rows as apps/bff/test/analytics.test.ts)', () => {
  // copied, not imported: the two apps must not depend on each other, and this table is the check that they agree
  const table: [string, boolean, string][] = [
    ['/', true, 'the start page'],
    ['/cases', true, 'one word'],
    ['/cases/[id]', true, 'Expo Router placeholder'],
    ['/firm/clients/[id]/documents', true, 'deeper template'],
    ['/help/[...rest]', true, 'catch-all placeholder'],
    ['/cases/:caseId', true, 'colon placeholder'],
    ['/tax-years/[year]/self-employed', true, 'hyphenated words'],
    ['', false, 'empty'],
    ['cases', false, 'no leading slash'],
    ['/cases/', false, 'trailing slash'],
    ['//cases', false, 'empty segment'],
    ['/cases?id=1', false, 'query string'],
    ['/cases#top', false, 'fragment'],
    ['/cases/3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90', false, 'a real id'],
    ['/cases/12345', false, 'a number'],
    ['/users/someone@example.test', false, 'an e-mail address'],
    ['/Cases', false, 'capital letter'],
    ['/(tabs)/cases', false, 'route group'],
    ['/+not-found', false, 'special route'],
    ['/step2', false, 'digit in a word'],
    ['/a_b', false, 'underscore'],
    ['/cases/[id', false, 'broken placeholder'],
    ['/cases/[[...rest]]', false, 'double brackets'],
    ['/cases/[..rest]', false, 'two dots'],
    ['/-cases', false, 'leading hyphen'],
    ['/cases/%5Bid%5D', false, 'percent-encoded'],
  ];

  it.each(table)('%s -> %s (%s)', (route, expected) => {
    expect(isRouteTemplate(route)).toBe(expected);
  });

  it('takes 120 characters and refuses 121', () => {
    expect(isRouteTemplate(`/${'a'.repeat(MAX_ROUTE_LENGTH - 1)}`)).toBe(true);
    expect(isRouteTemplate(`/${'a'.repeat(MAX_ROUTE_LENGTH)}`)).toBe(false);
  });
});

describe('routeTemplate', () => {
  it.each([
    [[], '/'],
    [['(tabs)'], '/'],
    [['documents', '[id]'], '/documents/[id]'],
    [['(tabs)', 'cases', '[id]'], '/cases/[id]'],
    [['help', '[...rest]'], '/help/[...rest]'],
    [['firm', '(work)', 'clients', '[id]', 'documents'], '/firm/clients/[id]/documents'],
  ])('%j -> %s', (input, expected) => {
    expect(routeTemplate(input)).toBe(expected);
  });

  it.each([[['+not-found']], [['step2']], [['Cases']], [['a'.repeat(MAX_ROUTE_LENGTH)]]])(
    '%j is refused',
    (input) => {
      expect(routeTemplate(input)).toBeNull();
    },
  );
});

describe('refusesTracking', () => {
  it.each<[BrowserSignals | undefined, boolean]>([
    [{ doNotTrack: '1' }, true],
    [{ globalPrivacyControl: true }, true],
    [undefined, true],
    [{ doNotTrack: '0', globalPrivacyControl: false }, false],
    [{ doNotTrack: null }, false],
  ])('%j -> %s', (signals, expected) => {
    expect(refusesTracking(signals)).toBe(expected);
  });
});

/** Renders the hook on `initial` segments; `view.rerender({ at })` moves to other segments. */
function track(initial: string[], signals: BrowserSignals | undefined = NO_SIGNALS) {
  const send = vi.fn<(route: string) => void>();
  const view = renderHook(({ at }: { at: string[] }) => usePageViews(at, send, signals), {
    initialProps: { at: initial },
  });
  return { send, view };
}

describe('usePageViews', () => {
  it('sends the template of a route with an id, without the group', () => {
    const { send } = track(['(tabs)', 'documents', '[id]']);
    expect(send.mock.calls).toEqual([['/documents/[id]']]);
  });

  it('sends once for one screen, also across re-renders, and again on a genuine revisit', () => {
    const { send, view } = track(['documents']);
    view.rerender({ at: ['documents'] });
    view.rerender({ at: ['(tabs)', 'documents'] });
    expect(send).toHaveBeenCalledTimes(1);
    view.rerender({ at: ['history'] });
    view.rerender({ at: ['documents'] });
    expect(send.mock.calls).toEqual([['/documents'], ['/history'], ['/documents']]);
  });

  it('sends nothing for a refused shape, and a revisit after it counts again', () => {
    const { send, view } = track(['documents']);
    view.rerender({ at: ['+not-found'] });
    view.rerender({ at: ['step2'] });
    view.rerender({ at: ['documents'] });
    expect(send.mock.calls).toEqual([['/documents'], ['/documents']]);
  });

  it('sends nothing while the flag is off (its default)', () => {
    expect(FLAG_DEFINITIONS['ops.product_analytics'].default).toBe(false);
    setFlagOverride('ops.product_analytics', undefined);
    expect(track(['documents']).send).not.toHaveBeenCalled();
  });

  it.each<[string, BrowserSignals]>([
    ['Do Not Track', { doNotTrack: '1' }],
    ['Global Privacy Control', { globalPrivacyControl: true }],
  ])('sends nothing with %s', (_label, signals) => {
    expect(track(['documents'], signals).send).not.toHaveBeenCalled();
  });

  it('sends nothing without the analytics consent, and starts once it is given', () => {
    grantAnalytics(false);
    const { send } = track(['documents']);
    expect(send).not.toHaveBeenCalled();
    act(() => grantAnalytics(true));
    expect(send.mock.calls).toEqual([['/documents']]);
  });

  it('sends nothing before the stored choice is read', () => {
    resetConsent();
    expect(track(['documents']).send).not.toHaveBeenCalled();
  });

  it('stores nothing in the browser', () => {
    localStorage.clear();
    sessionStorage.clear();
    const cookies = document.cookie;
    track(['documents']);
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(document.cookie).toBe(cookies);
  });
});

/** A fetch that answers `status` (or fails) and records each call. */
function viewFetch(answer: () => Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return answer();
  });
  return { calls, impl: impl as unknown as typeof fetch };
}

describe('Api.pageView', () => {
  it('posts only the template, with the cookie as any call, once', async () => {
    const { calls, impl } = viewFetch(async () => new Response(null, { status: 204 }));
    await new Api({ baseUrl: 'https://bff.example.invalid', fetchImpl: impl }).pageView(
      '/cases/[id]',
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://bff.example.invalid/api/analytics/view');
    expect(calls[0]!.init.method).toBe('POST');
    expect(calls[0]!.init.credentials).toBe('include');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ route: '/cases/[id]' });
  });

  it.each([429, 400, 503])('swallows a %s answer without repeating it', async (status) => {
    const headers = { 'retry-after': '1', 'content-type': 'application/problem+json' };
    const { calls, impl } = viewFetch(async () => new Response('{}', { status, headers }));
    const api = new Api({ baseUrl: '', fetchImpl: impl, sleep: () => Promise.resolve() });
    await expect(api.pageView('/')).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it('swallows a failed call and does not mark the app offline', async () => {
    const onConnection = vi.fn();
    const { impl } = viewFetch(() => Promise.reject(new TypeError('blocked')));
    const api = new Api({ baseUrl: '', fetchImpl: impl, onConnection });
    await expect(api.pageView('/')).resolves.toBeUndefined();
    expect(onConnection).not.toHaveBeenCalled();
  });
});

/** Global fetch answering 401 to everything (signed out), recording the addresses. */
function stubFetch(): string[] {
  const urls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: RequestInfo | URL) => {
      urls.push(String(url));
      return new Response('{"code":"unauthenticated"}', { status: 401 });
    }),
  );
  return urls;
}

const settle = () => act(async () => undefined);

describe('PageViewTracker in the app', () => {
  it('makes no request at all to the analytics route with the flag off', async () => {
    setFlagOverride('ops.product_analytics', undefined);
    const urls = stubFetch();
    segments = ['documents'];
    renderDom(<PageViewTracker />);
    await settle();
    expect(urls.filter((u) => VIEW_URL.test(u))).toEqual([]);
  });

  it('makes one request for one opened screen with everything allowed', async () => {
    const urls = stubFetch();
    segments = ['(tabs)', 'documents', '[id]'];
    renderDom(<PageViewTracker />);
    await settle();
    expect(urls.filter((u) => VIEW_URL.test(u))).toHaveLength(1);
  });
});
