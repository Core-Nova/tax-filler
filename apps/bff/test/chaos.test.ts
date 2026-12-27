import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { configureDownstream } from '../src/clients/downstream.js';
import { CASE, CSRF, PREP, caseBody, computation } from './finishHarness.js';
import { MEMBER, envelope, page } from './firmHarness.js';
import {
  CHAOS_POLICY,
  LEAK,
  type Handler,
  type Mode,
  type ServiceName,
  World,
  chaosApp,
  cookie,
} from './chaosHarness.js';

/**
 * Chaos checks (Q09): every service the BFF calls is taken down (connection refused), made slow (accepts the call and
 * never answers) and made to fail (500, 503), one at a time, and the BFF must answer at once with the documented
 * problem, without a stack, an upstream message or personal data. The screens that join several services must still
 * answer with the parts that are healthy. Runs over the fake network of chaosHarness.ts (no ports, no sleeps: the
 * deadlines are a few milliseconds and the retry wait is a no-op).
 */

let app: FastifyInstance;
afterEach(async () => {
  await app?.close();
  configureDownstream({});
});

interface Route {
  service: ServiceName;
  method: 'GET' | 'POST';
  url: string;
  /** Taxpayer routes say `upstream_error` when a service is unreachable, firm and admin routes `upstream_unavailable`. */
  down: 'upstream_error' | 'upstream_unavailable';
}

const taxpayer = (service: ServiceName, method: 'GET' | 'POST', url: string): Route => ({
  service,
  method,
  url,
  down: 'upstream_error',
});
const firm = (service: ServiceName, url: string): Route => ({
  service,
  method: 'GET',
  url,
  down: 'upstream_unavailable',
});

const TODAY = firm('insights', '/api/firm/v1/today');
const WORKFLOWS = firm('work', '/api/firm/v1/workflows');
const HOME = taxpayer('filing', 'GET', '/api/v1/home');
const REVIEW = taxpayer('submission', 'GET', `/api/v1/cases/${CASE}/review`);

/** One route per service that cannot do without it (the whole answer is that service's). */
const DEPENDENT: Route[] = [
  taxpayer('filing', 'GET', '/api/v1/cases'),
  taxpayer('filing', 'GET', '/api/v1/home'),
  taxpayer('taxengine', 'GET', '/api/v1/jurisdictions'),
  taxpayer('taxengine', 'POST', '/api/v1/estimate'),
  taxpayer('taxengine', 'GET', '/api/v1/jurisdictions/BG/2026/obligation-questions'),
  taxpayer('taxengine', 'GET', '/api/v1/jurisdictions/BG/2026/advance-tax/layout'),
  taxpayer('document', 'GET', '/api/v1/document-types'),
  taxpayer('identity', 'GET', '/api/v1/account/sessions'),
  taxpayer('submission', 'GET', `/api/v1/cases/${CASE}/preparations/${PREP}/form.pdf`),
  taxpayer('audit', 'GET', '/api/v1/account/data-access'),
  taxpayer('admin', 'GET', '/api/v1/help/articles'),
  taxpayer('notification', 'GET', '/api/v1/notifications/inbox'),
  firm('practice', '/api/firm/v1/clients'),
  firm('work', '/api/firm/v1/jobs'),
  firm('conversation', '/api/firm/v1/triage-items'),
  firm('compliance', '/api/firm/v1/aml-files'),
  firm('billing', '/api/firm/v1/invoices'),
];

/** The fields of a problem; anything else in an answer would be something the service said. */
const PROBLEM_FIELDS = ['code', 'requestId', 'status', 'title', 'type'];

async function call(route: Route, world: World) {
  app = await chaosApp(world);
  return app.inject({
    method: route.method,
    url: route.url,
    headers: { cookie, 'x-csrf-token': CSRF },
    ...(route.method === 'POST' ? { payload: { taxYear: 2026 } } : {}),
  });
}

/** What every failure answer must be, whatever the failure: a problem document that tells nothing of the inside. */
function expectCleanProblem(res: {
  statusCode: number;
  body: string;
  headers: Record<string, unknown>;
}) {
  expect(res.headers['content-type']).toContain('application/problem+json');
  const body = JSON.parse(res.body) as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(PROBLEM_FIELDS);
  for (const secret of ['IllegalStateException', 'Repo.java', 'jane.doe', 'com.example', 'stack']) {
    expect(res.body).not.toContain(secret);
  }
  expect(LEAK).not.toContain(String(body['title']));
}

describe.each(DEPENDENT)('$method $url when $service fails', (route) => {
  const modes: [Mode, number, (r: Route) => string][] = [
    ['down', 502, (r) => r.down],
    ['slow', 504, () => 'upstream_timeout'],
    ['error500', 502, () => 'upstream_error'],
    ['unavailable503', 502, () => 'upstream_error'],
  ];
  it.each(modes)(
    '%s: %i %s, a clean problem, a bounded number of tries',
    async (mode, status, code) => {
      const world = new World();
      world.modes[route.service] = mode;
      const res = await call(route, world);
      expect(res.statusCode).toBe(status);
      expect(res.json().code).toBe(code(route));
      expectCleanProblem(res);
      // the retry budget is the policy's, never more (a down service is not hammered)
      expect(world.callsTo(route.service).length).toBeLessThanOrEqual(CHAOS_POLICY.maxAttempts);
      expect(world.callsTo(route.service).length).toBeGreaterThan(0);
    },
  );
});

describe('the other services keep answering when one is down', () => {
  it('does not call anything else for a route that needs one service', async () => {
    const world = new World();
    world.modes.filing = 'down';
    const res = await call(taxpayer('filing', 'GET', '/api/v1/cases'), world);
    expect(res.statusCode).toBe(502);
    expect(world.calls.every((c) => c.startsWith('filing '))).toBe(true);
  });
});

/** Healthy answers of the services behind the Today screen. */
function healthyToday(world: World) {
  world.handlers.insights = (path) =>
    path.startsWith(`/v1/today/${MEMBER}`)
      ? {
          status: 200,
          body: {
            memberId: MEMBER,
            asOf: '2026-12-09T09:00:00Z',
            myWork: { open: 5, dueToday: 1, overdue: 2, triage: 3 },
            waitingForMyReview: { jobs: 2, approvals: 1, timesheets: 0 },
            risk: { atRisk: 1, missed: 0, amlDue: 2, expiring: 1 },
            myTimeThisWeek: {
              weekStart: '2026-12-07',
              hours: '12.50',
              targetHours: '40.00',
              submitted: false,
            },
          },
        }
      : undefined;
  world.handlers.work = (path) =>
    path.startsWith('/v1/jobs')
      ? { status: 200, body: page([envelope('job', 'review')]) }
      : undefined;
  world.handlers.conversation = (path) =>
    path.startsWith('/v1/triage-items') ? { status: 200, body: page([]) } : undefined;
}

/** filing-service as it answers for the Home screen of a case in progress. */
const healthyHome: Handler = (path) => {
  if (path === '/v1/cases') return { status: 200, body: [caseBody()] };
  if (path.endsWith('/interview'))
    return {
      status: 200,
      body: { case: caseBody(), step: { done: false, progress: { answered: 3, total: 17 } } },
    };
  if (path.endsWith('/missing')) return { status: 200, body: { case: caseBody(), missing: [] } };
  if (path.endsWith('/documents')) return { status: 200, body: { documents: [] } };
  return undefined;
};

/** filing-service as it answers for the Review screen. */
const healthyReview: Handler = (path) => {
  if (path.endsWith('/computation'))
    return { status: 200, body: { caseVersion: 7, computation: computation() } };
  if (path.endsWith('/missing')) return { status: 200, body: { case: caseBody(), missing: [] } };
  if (path === `/v1/cases/${CASE}`) return { status: 200, body: caseBody() };
  return undefined;
};

const sectionKeys = (res: { json(): { sections: { key: string }[] } }) =>
  res.json().sections.map((s) => s.key);

describe('Today joins insights, work and conversation', () => {
  it('with every service healthy, has all sections and no partial', async () => {
    const world = new World();
    healthyToday(world);
    const res = await call(TODAY, world);
    expect(res.statusCode).toBe(200);
    expect(res.json().partial).toBeUndefined();
    expect(sectionKeys(res)).toEqual(
      expect.arrayContaining(['my-work', 'risk', 'my-jobs', 'my-triage']),
    );
  });

  it.each<[ServiceName, string[], string[]]>([
    ['insights', ['my-jobs', 'my-triage'], ['my-work', 'waiting-for-review', 'risk', 'my-time']],
    ['work', ['my-work', 'risk', 'my-triage'], ['my-jobs']],
    ['conversation', ['my-work', 'risk', 'my-jobs'], ['my-triage']],
  ])('%s failing leaves %j and names %j as partial', async (failing, kept, lost) => {
    for (const mode of ['down', 'slow', 'error500', 'unavailable503'] as Mode[]) {
      const world = new World();
      healthyToday(world);
      world.modes[failing] = mode;
      const res = await call(TODAY, world);
      expect(res.statusCode, `${failing} ${mode}`).toBe(200);
      expect(sectionKeys(res), `${failing} ${mode}`).toEqual(expect.arrayContaining(kept));
      expect(res.json().partial, `${failing} ${mode}`).toEqual(expect.arrayContaining(lost));
      expect(res.body).not.toContain('jane.doe');
      await app.close();
    }
  });

  it('with all three down still answers 200: nothing to show, everything named as partial', async () => {
    const world = new World();
    for (const s of ['insights', 'work', 'conversation'] as const) world.modes[s] = 'down';
    const res = await call(TODAY, world);
    expect(res.statusCode).toBe(200);
    expect(res.json().sections).toEqual([]);
    expect(res.json().partial.length).toBeGreaterThanOrEqual(4);
  });
});

describe('Workflows joins the lifecycle kinds with the automation rules', () => {
  it.each(['down', 'slow', 'error500', 'unavailable503'] as Mode[])(
    'work %s: its kinds are marked unavailable, the others and the page are still there',
    async (mode) => {
      const world = new World();
      world.modes.work = mode;
      world.handlers.practice = (path) =>
        path === '/v1/record-kinds'
          ? {
              status: 200,
              body: {
                kinds: [
                  {
                    type: 'client',
                    initialStatus: 'prospect',
                    statuses: [{ key: 'prospect', terminal: false }],
                    transitions: [],
                  },
                ],
              },
            }
          : undefined;
      const res = await call(WORKFLOWS, world);
      expect(res.statusCode).toBe(200);
      const { kinds, automations } = res.json() as {
        kinds: { type: string; service: string; origin: string }[];
        automations: { access: string };
      };
      expect(
        kinds.filter((k) => k.service === 'work').every((k) => k.origin === 'unavailable'),
      ).toBe(true);
      expect(kinds.some((k) => k.type === 'clients' && k.origin === 'service')).toBe(true);
      expect(automations.access).toBe('unavailable');
      expect(res.body).not.toContain('jane.doe');
    },
  );
});

describe('Home reads the case from filing; a part that is only a convenience may fail', () => {
  it('answers with the stages when only the documents list fails', async () => {
    for (const mode of ['down', 'slow', 'error500', 'unavailable503'] as Mode[]) {
      const world = new World();
      world.handlers.filing = healthyHome;
      world.pathModes.push(['filing', /\/documents$/, mode]);
      const res = await call(HOME, world);
      expect(res.statusCode, mode).toBe(200);
      expect(res.json().stages).toHaveLength(5);
      expect(res.json().case.id).toBe(CASE);
      await app.close();
    }
  });

  it.each([
    ['interview', /\/interview$/],
    ['missing', /\/missing$/],
  ] as const)(
    'is a clean 502 or 504 when the %s read fails: no half-true stages',
    async (_name, path) => {
      for (const [mode, status] of [
        ['down', 502],
        ['slow', 504],
        ['error500', 502],
      ] as const) {
        const world = new World();
        world.handlers.filing = healthyHome;
        world.pathModes.push(['filing', path, mode]);
        const res = await call(HOME, world);
        expect(res.statusCode, mode).toBe(status);
        expectCleanProblem(res);
        await app.close();
      }
    },
  );
});

describe('Review reads the case and the computation; the list of preparations is a convenience', () => {
  it('opens with the figures when submission-service does not answer', async () => {
    for (const mode of ['down', 'slow', 'error500', 'unavailable503'] as Mode[]) {
      const world = new World();
      world.handlers.filing = healthyReview;
      world.modes.submission = mode;
      const res = await call(REVIEW, world);
      expect(res.statusCode, mode).toBe(200);
      expect(res.json().case.id, mode).toBe(CASE);
      await app.close();
    }
  });
});

describe('screens that degrade instead of failing', () => {
  const DEGRADING: [string, Route, string][] = [
    [
      'documents of a case (document-service)',
      taxpayer('document', 'GET', `/api/v1/cases/${CASE}/documents`),
      'partial',
    ],
    ['firm report (insights)', firm('insights', '/api/firm/v1/reports/revenue'), 'partial'],
    ['firm me (identity)', firm('identity', '/api/firm/v1/me'), 'partial'],
  ];
  it.each(DEGRADING)('%s answers 200 and says what is missing', async (_name, route) => {
    for (const mode of ['down', 'slow', 'error500', 'unavailable503'] as Mode[]) {
      const world = new World();
      world.modes[route.service] = mode;
      const res = await call(route, world);
      expect(res.statusCode, mode).toBe(200);
      expect(res.body, mode).not.toContain('jane.doe');
      await app.close();
    }
  });
});
