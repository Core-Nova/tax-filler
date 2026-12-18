import { afterEach, describe, expect, it } from 'vitest';
import { PERSISTED_OPERATIONS } from '../src/graphql/generated.js';
import { NO_TELEMETRY, configureTelemetry, type Telemetry } from '../src/telemetry.js';
import { CSRF, caseBody } from './finishHarness.js';
import { MEMBER, envelope, memberToken, page } from './firmHarness.js';
import { type GraphqlApp, graphqlApp, postQuery, withoutNulls } from './graphqlHarness.js';

const HOME_ID = Object.keys(PERSISTED_OPERATIONS).find(
  (id) => PERSISTED_OPERATIONS[id]?.name === 'HomeScreen',
) as string;
const HOME_QUERY = PERSISTED_OPERATIONS[HOME_ID]?.document as string;

let ctx: GraphqlApp;

afterEach(async () => {
  configureTelemetry(NO_TELEMETRY);
  await ctx?.app.close();
});

/** A case half-way through the questions, one document added and one detail missing. */
function homeFixture(c: GraphqlApp) {
  c.filing.by.listCases = { status: 200, body: [caseBody({ country: 'BG', kind: 'original' })] };
  c.filing.by.interview = {
    status: 200,
    body: { case: caseBody(), step: { done: false, progress: { answered: 6, total: 17 } } },
  };
  c.filing.by.missing = {
    status: 200,
    body: {
      case: caseBody(),
      currency: 'EUR',
      missing: [{ kind: 'DETAIL', key: 'egn', reason: { bg: 'Липсва', en: 'Missing' } }],
    },
  };
  c.filing.by.caseDocuments = { status: 200, body: { documents: [{ documentId: 'd1' }] } };
}

const rest = async (url: string) =>
  (await ctx.app.inject({ method: 'GET', url, headers: { cookie: ctx.cookie } })).json();

describe('the flag bff.graphql', () => {
  it('off: /api/graphql answers 404 for GET and POST, like a route that does not exist', async () => {
    ctx = await graphqlApp({ flag: false });
    const get = await ctx.app.inject({
      method: 'GET',
      url: '/api/graphql?query=%7Bme%7Bid%7D%7D',
      headers: { cookie: ctx.cookie },
    });
    expect(get.statusCode).toBe(404);
    expect(get.json().code).toBe('not_found');
    expect((await postQuery(ctx, { query: '{ me { id } }' })).statusCode).toBe(404);
  });

  it('a flag service that fails counts as off', async () => {
    ctx = await graphqlApp({ flag: 'fails' });
    expect((await postQuery(ctx, { query: '{ me { id } }' })).statusCode).toBe(404);
  });

  it('on: the route answers', async () => {
    ctx = await graphqlApp();
    const res = await postQuery(ctx, { query: '{ me { id via } }' });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.me).toEqual({ id: 'user-1', via: 'cookie' });
  });
});

describe('Home: the same data as REST for the same fixtures', () => {
  it('home and cases equal GET /api/v1/home and GET /api/v1/cases', async () => {
    ctx = await graphqlApp();
    homeFixture(ctx);
    const res = await postQuery(ctx, {
      query: `{ home { case { id taxYear currency status version country kind }
        stages { id state } progress { answered total } missingCount next { screen key } }
        cases { id taxYear currency status version country kind } }`,
    });
    expect(res.statusCode).toBe(200);
    const { data, errors } = res.json();
    expect(errors).toBeUndefined();
    // `returns` (G16) is REST-only until the GraphQL Home type carries it
    const restHome = await rest('/api/v1/home');
    delete restHome.returns;
    expect(withoutNulls(data.home)).toEqual(restHome);
    expect(withoutNulls(data.cases)).toEqual(await rest('/api/v1/cases'));
  });

  it('me carries what GET /api/v1/me says about the person', async () => {
    ctx = await graphqlApp();
    const res = await postQuery(ctx, { query: '{ me { id roles tier via csrfToken } }' });
    const me = await rest('/api/v1/me');
    expect(res.json().data.me).toEqual({
      id: me.id,
      roles: me.roles,
      tier: me.tier,
      via: me.via,
      csrfToken: CSRF,
    });
  });

  it('the persisted HomeScreen operation runs by its id', async () => {
    ctx = await graphqlApp();
    homeFixture(ctx);
    const res = await postQuery(ctx, {
      extensions: { persistedQuery: { version: 1, sha256Hash: HOME_ID } },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.home.missingCount).toBe(1);
    // not a portal contact: that part is refused, the rest is there
    expect(res.json().data.portalHome).toBeNull();
  });
});

describe('Today: the same data as REST for the same fixtures', () => {
  it('firmToday equals GET /api/firm/v1/today, partial included', async () => {
    ctx = await graphqlApp({ accessToken: memberToken });
    ctx.firm.answers[`insights GET /v1/today/${MEMBER}`] = {
      status: 200,
      body: {
        memberId: MEMBER,
        asOf: '2026-12-09T09:00:00Z',
        myWork: { open: 5, dueToday: 1, overdue: 2, triage: 3 },
        waitingForMyReview: { jobs: 2, approvals: 1, timesheets: 0 },
        risk: { atRisk: 1, missed: 0, amlDue: 2, expiring: 1 },
        myTimeThisWeek: { weekStart: '2026-12-07', hours: '12.50', targetHours: '40.00' },
      },
    };
    ctx.firm.answers['work GET /v1/jobs'] = {
      status: 200,
      body: page([envelope('job', 'review')], { review: 1 }),
    };
    ctx.firm.answers['conversation GET /v1/triage-items'] = { status: 503, body: {} };
    const res = await postQuery(ctx, {
      query: '{ firmToday { sections { key count items } partial } }',
    });
    expect(res.statusCode).toBe(200);
    const today = await rest('/api/firm/v1/today');
    expect(today.partial).toEqual(['my-triage']);
    // GraphQL answers null where REST leaves a field out; the items themselves are passed on unchanged
    expect(withoutNulls(res.json().data.firmToday)).toEqual(withoutNulls(today));
    expect(res.json().data.firmToday.sections[4].items).toEqual(today.sections[4].items);
  });
});

describe('refusals: a null field and an error with the REST code', () => {
  it('outside a firm, firmToday is null with not_found 404; the other fields still answer', async () => {
    ctx = await graphqlApp();
    homeFixture(ctx);
    const res = await postQuery(ctx, {
      query: '{ me { id } home { missingCount } firmToday { partial } }',
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data).toEqual({ me: { id: 'user-1' }, home: { missingCount: 1 }, firmToday: null });
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0].path).toEqual(['firmToday']);
    expect(body.errors[0].extensions).toEqual({ code: 'not_found', status: 404 });
  });

  it('a service refusal keeps the code and status REST answers with', async () => {
    ctx = await graphqlApp();
    homeFixture(ctx);
    ctx.filing.by.interview = { status: 404, body: { code: 'case_not_found' } };
    const restHome = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/home',
      headers: { cookie: ctx.cookie },
    });
    const res = await postQuery(ctx, { query: '{ home { missingCount } cases { id } }' });
    const body = res.json();
    expect(body.data.home).toBeNull();
    expect(body.data.cases).toHaveLength(1);
    expect(body.errors[0].extensions).toEqual({
      code: restHome.json().code,
      status: restHome.statusCode,
    });
  });

  it('without a session every field is null with unauthenticated 401', async () => {
    ctx = await graphqlApp();
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/graphql',
      headers: { 'content-type': 'application/json' },
      payload: { query: '{ me { id } cases { id } }' },
    });
    const body = res.json();
    expect(body.data).toEqual({ me: null, cases: null });
    expect(body.errors.map((e: { extensions: unknown }) => e.extensions)).toEqual([
      { code: 'unauthenticated', status: 401 },
      { code: 'unauthenticated', status: 401 },
    ]);
  });
});

describe('read-only and the cookie session', () => {
  it('a POST without the CSRF header is refused as on every REST route', async () => {
    ctx = await graphqlApp();
    const res = await postQuery(ctx, { query: '{ me { id } }' }, { 'x-csrf-token': 'wrong' });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('csrf_token_invalid');
  });

  it('a mutation is refused before anything runs', async () => {
    ctx = await graphqlApp();
    const res = await postQuery(ctx, { query: 'mutation { me { id } }' });
    expect(res.statusCode).toBe(400);
    expect(res.json().data).toBeUndefined();
    const codes = res
      .json()
      .errors.map((e: { extensions?: { code?: string } }) => e.extensions?.code);
    expect(codes).toContain('read_only');
    expect(ctx.filing.ops()).toEqual([]);
  });

  it('a subscription is refused too', async () => {
    ctx = await graphqlApp();
    const res = await postQuery(ctx, { query: 'subscription { me { id } }' });
    expect(res.statusCode).toBe(400);
    expect(
      res
        .json()
        .errors.some((e: { extensions?: { code?: string } }) => e.extensions?.code === 'read_only'),
    ).toBe(true);
  });
});

describe('telemetry and logs', () => {
  it('one span per operation, named by the operation', async () => {
    const spans: string[] = [];
    const recorder: Telemetry = {
      serverSpan: (method, route) => {
        spans.push(`${method} ${route}`);
        return { traceparent: `00-${'a'.repeat(32)}-${'b'.repeat(16)}-01`, end: () => undefined };
      },
      clientSpan: () => undefined,
      shutdown: async () => undefined,
    };
    configureTelemetry(recorder);
    ctx = await graphqlApp();
    homeFixture(ctx);
    await postQuery(ctx, { query: HOME_QUERY, operationName: 'HomeScreen' });
    expect(spans).toContain('GRAPHQL HomeScreen');
    expect(spans).toContain('POST /api/graphql');
  });

  it('never logs the query text or the query string', async () => {
    ctx = await graphqlApp();
    homeFixture(ctx);
    const marker = 'MarkerOp1234';
    await ctx.app.inject({
      method: 'GET',
      url: `/api/graphql?query=${encodeURIComponent(`query ${marker} { me { id } }`)}`,
      headers: { cookie: ctx.cookie },
    });
    await postQuery(ctx, { query: '{ home { missingCount } } # SecretComment' });
    const log = ctx.lines.join('');
    expect(log).toContain('graphql operation');
    expect(log).toContain(marker); // the operation name, which is a plain name, is logged
    expect(log).not.toContain('query=');
    expect(log).not.toContain('SecretComment');
    expect(log).not.toContain('missingCount');
  });
});
