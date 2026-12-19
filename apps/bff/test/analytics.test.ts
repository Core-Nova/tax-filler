// OP03: POST /api/analytics/view counts a screen by its route template and forwards it to Umami only when the flag is
// on, Umami is configured and the request carries no privacy signal. Synthetic values only; fixed clocks.
import { PassThrough } from 'node:stream';
import { Registry } from '@prometheus-io/client';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { DEVICE_AGENTS, UmamiPageViewSender, collectUrl } from '../src/clients/umami.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { PromMetrics, configureMetrics } from '../src/metrics.js';
import { deviceClass, isRouteTemplate, refusesTracking } from '../src/models/pageView.js';
import type { OidcClient } from '../src/oidc.js';
import { buildPageViewSender, buildProductAnalytics } from '../src/productAnalytics.js';
import { MemoryRateLimiter, type RateLimiter } from '../src/rateLimit.js';
import { MemorySessionStore, type Session } from '../src/session.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

const NOW = 1_800_000_000_000;
const WEBSITE = '0b9d6c0e-1111-4222-8333-444455556666';
const UMAMI = 'http://umami.test';
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) Mobile Safari/537.36 synthetic';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 synthetic';

describe('route templates (kept in step with admin-service RouteTemplateFilter)', () => {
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
    [`/${'a'.repeat(119)}`, true, '120 characters'],
    [`/${'a'.repeat(120)}`, false, '121 characters'],
  ];
  it.each(table)('%s -> %s (%s)', (route, expected) => {
    expect(isRouteTemplate(route)).toBe(expected);
  });
});

describe('device class and privacy signals', () => {
  it('reduces the User-Agent to phone or desktop', () => {
    expect(deviceClass(PHONE_UA)).toBe('phone');
    expect(deviceClass('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) synthetic')).toBe('phone');
    expect(deviceClass(DESKTOP_UA)).toBe('desktop');
    expect(deviceClass(undefined)).toBe('desktop');
  });

  it('reads DNT: 1 and Sec-GPC: 1, nothing else', () => {
    expect(refusesTracking({ dnt: '1' })).toBe(true);
    expect(refusesTracking({ 'sec-gpc': '1' })).toBe(true);
    expect(refusesTracking({ dnt: '0', 'sec-gpc': '0' })).toBe(false);
    expect(refusesTracking({})).toBe(false);
  });
});

function config(env: Record<string, string>) {
  return loadConfig({ LOG_LEVEL: 'silent', ...env });
}

describe('configuration of the sender', () => {
  it('is off without a URL or a well-formed website id', () => {
    expect(loadConfig({}).UMAMI_URL).toBe('');
    expect(buildPageViewSender(config({}))).toBeNull();
    expect(buildPageViewSender(config({ UMAMI_URL: UMAMI }))).toBeNull();
    expect(buildPageViewSender(config({ UMAMI_WEBSITE_ID: WEBSITE }))).toBeNull();
    expect(buildPageViewSender(config({ UMAMI_URL: UMAMI, UMAMI_WEBSITE_ID: 'site' }))).toBeNull();
    expect(
      buildPageViewSender(config({ UMAMI_URL: 'ftp://x', UMAMI_WEBSITE_ID: WEBSITE })),
    ).toBeNull();
    expect(
      buildPageViewSender(config({ UMAMI_URL: UMAMI, UMAMI_WEBSITE_ID: WEBSITE })),
    ).toBeInstanceOf(UmamiPageViewSender);
  });

  it('posts to the collect endpoint of the base URL', () => {
    expect(collectUrl('http://umami.umami.svc')).toBe('http://umami.umami.svc/api/send');
  });
});

interface Sent {
  url: string;
  init: RequestInit;
}

interface Harness {
  app: FastifyInstance;
  sent: Sent[];
  logs: string[];
}

interface Options {
  flag?: boolean | (() => Promise<boolean>);
  env?: Record<string, string>;
  fetchImpl?: typeof fetch;
  limiter?: RateLimiter;
}

const CONFIGURED = {
  UMAMI_URL: UMAMI,
  UMAMI_WEBSITE_ID: WEBSITE,
  APP_URL: 'https://app.example.test',
};

const session: Session = {
  id: 'session-a',
  userId: 'user-1',
  roles: ['TAX_USER'],
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  accessExpiresAt: NOW + 600_000,
  csrfToken: 'csrf-a',
  createdAt: NOW,
  lastSeenAt: NOW,
};

let harness: Harness | undefined;

async function start(options: Options = {}): Promise<Harness> {
  const sent: Sent[] = [];
  const logs: string[] = [];
  const logStream = new PassThrough();
  logStream.on('data', (chunk: Buffer) => logs.push(chunk.toString()));
  const recording = (async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), init });
    return new Response('{"cache":"x"}', { status: 200 });
  }) as unknown as typeof fetch;
  const config = loadConfig({ LOG_LEVEL: 'info', ...(options.env ?? CONFIGURED) });
  const flag = options.flag ?? true;
  const store = new MemorySessionStore(() => NOW);
  await store.set(session, 1800);
  const app = await buildApp({
    config,
    store,
    oidc: {} as OidcClient,
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
    now: () => NOW,
    logStream,
    analytics: buildProductAnalytics(config, {
      enabled: typeof flag === 'function' ? flag : async () => flag,
      limiter: options.limiter ?? new MemoryRateLimiter(() => NOW),
      fetchImpl: options.fetchImpl ?? recording,
    }),
  });
  harness = { app, sent, logs };
  return harness;
}

function view(app: FastifyInstance, payload: unknown, headers: Record<string, string> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/analytics/view',
    headers: { 'user-agent': PHONE_UA, ...headers },
    payload: payload as object,
  });
}

let prom: PromMetrics;

beforeEach(() => {
  prom = new PromMetrics(new Registry(), { defaults: false });
  configureMetrics(prom);
});

afterEach(async () => {
  configureMetrics();
  await harness?.app.close();
  harness = undefined;
});

async function counted(outcome: string): Promise<number> {
  const { body } = await prom.render();
  const line = body
    .split('\n')
    .find((l) => l.startsWith(`bff_analytics_views_total{outcome="${outcome}"}`));
  return line ? Number(line.split(' ').pop()) : 0;
}

describe('POST /api/analytics/view', () => {
  it('sends exactly the website, host name, template and screen class, with a fixed User-Agent', async () => {
    const { app, sent } = await start();
    const res = await view(
      app,
      { route: '/cases/[id]' },
      {
        'x-forwarded-for': '198.51.100.7',
        referer: 'https://app.example.test/cases/3f2a9c1e',
        'accept-language': 'bg-BG',
        cookie: 'other=1',
      },
    );
    expect(res.statusCode).toBe(204);
    expect(sent).toHaveLength(1);
    const [call] = sent;
    expect(call!.url).toBe('http://umami.test/api/send');
    expect(call!.init.method).toBe('POST');
    expect(call!.init.redirect).toBe('error');
    // the headers, field by field: nothing of the visitor's request is passed on
    expect(call!.init.headers).toEqual({
      'content-type': 'application/json',
      'user-agent': DEVICE_AGENTS.phone,
    });
    expect(JSON.parse(String(call!.init.body))).toEqual({
      type: 'event',
      payload: {
        website: WEBSITE,
        hostname: 'app.example.test',
        url: '/cases/[id]',
        screen: '390x844',
      },
    });
    expect(await counted('sent')).toBe(1);
  });

  it('works signed in with the cookie and no CSRF token, and keeps the session out of what is sent', async () => {
    const { app, sent } = await start();
    const cookie = `${sessionCookieName(loadConfig({}))}=${session.id}`;
    const res = await view(app, { route: '/' }, { cookie, 'user-agent': DESKTOP_UA });
    expect(res.statusCode).toBe(204);
    expect(sent).toHaveLength(1);
    const wire = JSON.stringify(sent[0]!.init);
    for (const secret of [session.id, session.userId, session.accessToken, session.csrfToken]) {
      expect(wire).not.toContain(secret);
    }
    expect((sent[0]!.init.headers as Record<string, string>)['user-agent']).toBe(
      DEVICE_AGENTS.desktop,
    );
  });

  it('refuses a body that is not exactly a route template with 400 and forwards nothing', async () => {
    const { app, sent } = await start();
    for (const payload of [
      {},
      { route: '/cases/12345' },
      { route: '/cases?id=1' },
      { route: '/cases', userId: 'user-1' },
      { route: 42 },
    ]) {
      const res = await view(app, payload);
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      expect(res.json().code).toBe('validation_failed');
    }
    expect(sent).toHaveLength(0);
  });

  it('answers 204 and sends nothing while the flag is off', async () => {
    const { app, sent } = await start({ flag: false });
    expect((await view(app, { route: '/cases' })).statusCode).toBe(204);
    expect(sent).toHaveLength(0);
  });

  it('treats a failing flag client as off', async () => {
    const { app, sent } = await start({
      flag: () => Promise.reject(new Error('flag store down')),
    });
    expect((await view(app, { route: '/cases' })).statusCode).toBe(204);
    expect(sent).toHaveLength(0);
  });

  it('answers 204 and never reads the flag while Umami is not configured', async () => {
    let asked = 0;
    const { app, sent } = await start({
      env: { UMAMI_URL: UMAMI },
      flag: async () => {
        asked += 1;
        return true;
      },
    });
    expect((await view(app, { route: '/cases' })).statusCode).toBe(204);
    expect(sent).toHaveLength(0);
    expect(asked).toBe(0);
  });
});

describe('POST /api/analytics/view when it sends nothing', () => {
  it('sends nothing with DNT: 1', async () => {
    const { app, sent } = await start();
    expect((await view(app, { route: '/cases' }, { dnt: '1' })).statusCode).toBe(204);
    expect(sent).toHaveLength(0);
  });

  it('sends nothing with Sec-GPC: 1', async () => {
    const { app, sent } = await start();
    expect((await view(app, { route: '/cases' }, { 'sec-gpc': '1' })).statusCode).toBe(204);
    expect(sent).toHaveLength(0);
  });

  it('answers 204 when Umami is down, counts the failure and logs no route', async () => {
    const down = (async () => {
      throw new Error('connect ECONNREFUSED');
    }) as unknown as typeof fetch;
    const { app, logs } = await start({ fetchImpl: down });
    expect((await view(app, { route: '/secret-screen/[id]' })).statusCode).toBe(204);
    expect(await counted('failed')).toBe(1);
    expect(await counted('sent')).toBe(0);
    expect(logs.join('')).not.toContain('secret-screen');
  });

  it('counts a refusing Umami as failed', async () => {
    const refusing = (async () => new Response('no', { status: 400 })) as unknown as typeof fetch;
    const { app } = await start({ fetchImpl: refusing });
    expect((await view(app, { route: '/cases' })).statusCode).toBe(204);
    expect(await counted('failed')).toBe(1);
  });

  it('limits per client address with 429 and Retry-After, then sends no more', async () => {
    const { app, sent } = await start({ env: { ...CONFIGURED, ANALYTICS_RATE_LIMIT: '2' } });
    expect((await view(app, { route: '/cases' })).statusCode).toBe(204);
    expect((await view(app, { route: '/cases' })).statusCode).toBe(204);
    const over = await view(app, { route: '/cases' });
    expect(over.statusCode).toBe(429);
    expect(over.json().code).toBe('rate_limited');
    expect(Number(over.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(sent).toHaveLength(2);
    expect(await counted('rate_limited')).toBe(1);
  });

  it('counts a signed-in session apart from the address', async () => {
    const { app, sent } = await start({ env: { ...CONFIGURED, ANALYTICS_RATE_LIMIT: '1' } });
    const cookie = `${sessionCookieName(loadConfig({}))}=${session.id}`;
    expect((await view(app, { route: '/cases' })).statusCode).toBe(204);
    expect((await view(app, { route: '/cases' }, { cookie })).statusCode).toBe(204);
    expect((await view(app, { route: '/cases' }, { cookie })).statusCode).toBe(429);
    expect(sent).toHaveLength(2);
  });

  it('sends nothing when the counter store is down', async () => {
    const broken: RateLimiter = { hit: () => Promise.reject(new Error('redis down')) };
    const { app, sent } = await start({ limiter: broken });
    expect((await view(app, { route: '/cases' })).statusCode).toBe(204);
    expect(sent).toHaveLength(0);
  });
});
