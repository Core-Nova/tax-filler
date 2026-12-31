// AF56: a firm's public page without a session, the sign-up from it and joining from it when signed in. Fake services
// checked against their contracts (hops); answers checked against bff.yaml. Every value here is made up.
import { Writable } from 'node:stream';
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { PublicPageService } from '../src/services/publicPage.js';
import { OpenApiContract } from './contract/openapi.js';
import { CSRF, FIRM, START, cookie, firmApp, jwt, type FirmApp } from './firmHarness.js';

const SLUG = 'example-firm';
const PERSON = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e';
const EMAIL = 'person@example.test';
const NAME = 'Test Person';
const PASSWORD = 'not-a-real-password-1';
const bff = new OpenApiContract('bff.yaml');

const PAGE = {
  firmId: FIRM,
  name: 'Example Firm',
  logoUrl: null,
  accent: '#1a4f8b',
  intro: { bg: 'Добре дошли', en: 'Welcome' },
  howItWorks: { en: 'Three steps' },
  services: [
    {
      key: 'annual-return',
      name: 'Annual return',
      description: null,
      recurrence: 'yearly',
      feeFrom: { amount: '120.00', currency: 'EUR' },
      vatRate: '20',
    },
  ],
  signUpOpen: true,
  pageVersion: 3,
  trader: {
    name: 'Example Firm Ltd',
    seat: 'Example City',
    address: '1 Example Street',
    phone: '+359 2 000 000',
    email: 'office@example.test',
    registerEntry: 'Commercial register, 000000000',
    vatRegistered: false,
    vatNumber: null,
  },
  privacyUrl: null,
  privacyText: { bg: 'Как пазим данните' },
};

const SENT = { status: 202, body: { status: 'verification_sent' } };
const FORM = { email: EMAIL, password: PASSWORD, displayName: NAME, acceptTerms: true };

let ctx: FirmApp;
let lines: string[];
afterEach(async () => {
  await ctx.app.close();
});

async function build(token = jwt({ sub: PERSON }), env: Record<string, string> = {}) {
  lines = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  const limiter = new MemoryRateLimiter(() => START);
  ctx = await firmApp(token, 2000, undefined, (upstream) => ({
    config: loadConfig({ LOG_LEVEL: 'info', ...env }),
    logStream,
    publicPages: { pages: new PublicPageService(upstream, limiter, { timeoutMs: 2000 }), limiter },
  }));
  ctx.upstream.answers[`practice GET /v1/public/firms/${SLUG}`] = { status: 200, body: PAGE };
}

const readPage = (slug = SLUG) => ctx.app.inject({ method: 'GET', url: `/api/v1/firms/${slug}` });
const signUp = (payload: object = FORM, headers: Record<string, string> = {}) =>
  ctx.app.inject({ method: 'POST', url: `/api/v1/firms/${SLUG}/sign-up`, headers, payload });
const join = (headers: Record<string, string>, payload: object = {}) =>
  ctx.app.inject({ method: 'POST', url: `/api/v1/firms/${SLUG}/join`, headers, payload });
const codeOf = (res: LightMyRequestResponse) => res.json<{ code?: string }>().code;
const identityCalls = () => ctx.upstream.seen.filter((s) => s.service === 'identity');

describe('the public page (AF56)', () => {
  it('is read without a token, field by field, and may be cached', async () => {
    await build();
    ctx.upstream.answers[`practice GET /v1/public/firms/${SLUG}`] = {
      status: 200,
      body: { ...PAGE, internalNote: 'never passed on' },
    };
    const res = await readPage();
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    expect(res.json()).toEqual(PAGE);
    bff.check('get', '/api/v1/firms/{slug}', res);
    expect(ctx.upstream.seen[0]?.token).toBe('');
  });

  it('a closed or unknown page is 404; a slug that cannot be one is 404 before any call', async () => {
    await build();
    ctx.upstream.answers[`practice GET /v1/public/firms/${SLUG}`] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const closed = await readPage();
    expect(closed.statusCode).toBe(404);
    bff.check('get', '/api/v1/firms/{slug}', closed);
    const calls = ctx.upstream.seen.length;
    expect((await readPage('Not_A_Slug')).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(calls);
  });

  it('allows 60 reads a minute per browser address, then 429 with Retry-After', async () => {
    await build();
    for (let i = 0; i < 60; i += 1) expect((await readPage()).statusCode).toBe(200);
    const over = await readPage();
    expect(over.statusCode).toBe(429);
    expect(codeOf(over)).toBe('rate_limited');
    expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
    bff.check('get', '/api/v1/firms/{slug}', over);
  });
});

const byId = (firmId: string = FIRM) =>
  ctx.app.inject({ method: 'GET', url: `/api/v1/firms/by-id/${firmId}` });

describe('the page address by firm id (AF56)', () => {
  it('answers only the slug, tokenless and cacheable; a closed page is 404; a bad id is 404 before any call', async () => {
    await build();
    ctx.upstream.answers[`practice GET /v1/public/firms/by-id/${FIRM}`] = {
      status: 200,
      body: { slug: SLUG },
    };
    const res = await byId();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ slug: SLUG });
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    bff.check('get', '/api/v1/firms/by-id/{firmId}', res);
    expect(ctx.upstream.seen[0]?.token).toBe('');
    ctx.upstream.answers[`practice GET /v1/public/firms/by-id/${FIRM}`] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const closed = await byId();
    expect(closed.statusCode).toBe(404);
    bff.check('get', '/api/v1/firms/by-id/{firmId}', closed);
    const calls = ctx.upstream.seen.length;
    expect((await byId('not-a-firm')).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(calls);
  });

  it('counts with the page reads: over 60 a minute per browser address is 429', async () => {
    await build();
    ctx.upstream.answers[`practice GET /v1/public/firms/by-id/${FIRM}`] = {
      status: 200,
      body: { slug: SLUG },
    };
    for (let i = 0; i < 60; i += 1) expect((await byId()).statusCode).toBe(200);
    const over = await byId();
    expect([over.statusCode, codeOf(over)]).toEqual([429, 'rate_limited']);
    bff.check('get', '/api/v1/firms/by-id/{firmId}', over);
  });
});

describe('sign-up from the page (AF56)', () => {
  it('passes the page as origin, the name, the ticks and the browser address, with no token; nothing typed is logged', async () => {
    await build();
    ctx.upstream.answers['identity POST /v1/users'] = SENT;
    const res = await signUp({ ...FORM, newsConsent: true }, { 'x-client-platform': 'ios' });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ status: 'verification_sent' });
    bff.check('post', '/api/v1/firms/{slug}/sign-up', res);
    const call = identityCalls()[0];
    expect(call?.token).toBe('');
    expect(call?.call.headers).toEqual({ 'x-client-ip': '127.0.0.1' });
    expect(call?.call.body).toEqual({
      email: EMAIL,
      password: PASSWORD,
      acceptTerms: true,
      channel: 'app',
      displayName: NAME,
      newsConsent: true,
      origin: { kind: 'firm_page', firmId: FIRM, pageVersion: 3, slug: SLUG },
    });
    const logged = lines.join('');
    for (const typed of [EMAIL, NAME, PASSWORD]) expect(logged).not.toContain(typed);
  });

  it('needs no CSRF token even with a session cookie (anonymous route)', async () => {
    await build();
    ctx.upstream.answers['identity POST /v1/users'] = SENT;
    expect((await signUp(FORM, { cookie })).statusCode).toBe(202);
  });

  it('over 3 a day for one address answers the same 202 and sends nothing; over 5 per browser address is 429', async () => {
    await build();
    ctx.upstream.answers['identity POST /v1/users'] = SENT;
    for (let i = 0; i < 4; i += 1) expect((await signUp()).statusCode).toBe(202);
    expect(identityCalls()).toHaveLength(3);
    expect((await signUp({ ...FORM, email: 'other@example.test' })).statusCode).toBe(202);
    const over = await signUp({ ...FORM, email: 'third@example.test' });
    expect(over.statusCode).toBe(429);
    bff.check('post', '/api/v1/firms/{slug}/sign-up', over);
    expect(identityCalls()).toHaveLength(4);
  });

  it('a closed sign-up is 404; a form the person can fix is 400 with its code; identity down is 502', async () => {
    await build();
    ctx.upstream.answers[`practice GET /v1/public/firms/${SLUG}`] = {
      status: 200,
      body: { ...PAGE, signUpOpen: false },
    };
    const closed = await signUp();
    expect(closed.statusCode).toBe(404);
    bff.check('post', '/api/v1/firms/{slug}/sign-up', closed);
    expect(identityCalls()).toEqual([]);
    ctx.upstream.answers[`practice GET /v1/public/firms/${SLUG}`] = { status: 200, body: PAGE };
    ctx.upstream.answers['identity POST /v1/users'] = {
      status: 400,
      body: { type: 'x', title: 'Weak', status: 400, code: 'weak_password' },
    };
    const weak = await signUp();
    expect([weak.statusCode, codeOf(weak)]).toEqual([400, 'weak_password']);
    bff.check('post', '/api/v1/firms/{slug}/sign-up', weak);
    ctx.upstream.answers['identity POST /v1/users'] = 'throw';
    expect((await signUp({ ...FORM, email: 'down@example.test' })).statusCode).toBe(502);
  });

  it('a form without the terms, without a name or with an unknown field is 400 before any call', async () => {
    await build();
    for (const bad of [
      { ...FORM, acceptTerms: false },
      { ...FORM, displayName: '' },
      { ...FORM, extra: 1 },
    ]) {
      expect((await signUp(bad)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toEqual([]);
  });
});

/** A sign-up that arrives through a proxy of 198.51.100.0/24, the client 203.0.113.66 with her own address in front. */
const signUpThrough = (spoofed: string, email: string) =>
  ctx.app.inject({
    method: 'POST',
    url: `/api/v1/firms/${SLUG}/sign-up`,
    remoteAddress: '198.51.100.9',
    headers: { 'x-forwarded-for': `${spoofed}, 203.0.113.66, 198.51.100.7` },
    payload: { ...FORM, email },
  });

describe('the per-address limits behind the cluster proxies (AF56)', () => {
  it('a client-written X-Forwarded-For cannot choose the rate-limit key', async () => {
    await build(jwt({ sub: PERSON }), { TRUST_PROXY: '198.51.100.0/24' });
    ctx.upstream.answers['identity POST /v1/users'] = SENT;
    for (let i = 0; i < 5; i += 1) {
      expect(
        (await signUpThrough(`192.0.2.${String(i)}`, `p${String(i)}@example.test`)).statusCode,
      ).toBe(202);
    }
    expect((await signUpThrough('192.0.2.99', 'p9@example.test')).statusCode).toBe(429);
    expect(identityCalls().every((c) => c.call.headers['x-client-ip'] === '203.0.113.66')).toBe(
      true,
    );
  });
});

describe('joining from the page when signed in (AF56)', () => {
  it('asks identity with her own token for the firm and version of the page', async () => {
    const token = jwt({ sub: PERSON });
    await build(token);
    ctx.upstream.answers['identity POST /v1/firm-self-joins'] = {
      status: 202,
      body: { status: 'pending' },
    };
    const res = await join({ cookie, 'x-csrf-token': CSRF }, { newsConsent: false });
    expect(res.statusCode).toBe(202);
    bff.check('post', '/api/v1/firms/{slug}/join', res);
    const call = identityCalls()[0];
    expect(call?.token).toBe(token);
    expect(call?.call.body).toEqual({
      firmId: FIRM,
      pageVersion: 3,
      slug: SLUG,
      newsConsent: false,
    });
  });

  it('passes already_member (409) and a refusal (403) on; needs a session and the CSRF token', async () => {
    await build();
    ctx.upstream.answers['identity POST /v1/firm-self-joins'] = {
      status: 409,
      body: { type: 'x', title: 'Member', status: 409, code: 'already_member' },
    };
    const member = await join({ cookie, 'x-csrf-token': CSRF });
    expect([member.statusCode, codeOf(member)]).toEqual([409, 'already_member']);
    bff.check('post', '/api/v1/firms/{slug}/join', member);
    ctx.upstream.answers['identity POST /v1/firm-self-joins'] = {
      status: 403,
      body: { type: 'x', title: 'Refused', status: 403, code: 'permission_missing' },
    };
    expect(codeOf(await join({ cookie, 'x-csrf-token': CSRF }))).toBe('permission_missing');
    const calls = ctx.upstream.seen.length;
    expect((await join({ cookie })).statusCode).toBe(403);
    expect((await join({})).statusCode).toBe(401);
    expect(ctx.upstream.seen).toHaveLength(calls);
  });
});
