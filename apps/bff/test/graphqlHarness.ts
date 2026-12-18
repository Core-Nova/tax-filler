import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { MemoryPortalAccessStore } from '../src/clients/portalAccessStore.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { ClientFlagService } from '../src/services/flags.js';
import { FirmAccountService } from '../src/services/firmAccount.js';
import { FirmScreenService } from '../src/services/firmScreens.js';
import { FinishService } from '../src/services/finish.js';
import { HomeService } from '../src/services/home.js';
import { PrepareService } from '../src/services/prepare.js';
import { PortalService } from '../src/services/portal.js';
import { RecordProxy } from '../src/services/records.js';
import { MemorySessionStore } from '../src/session.js';
import type { FilingClient } from '../src/upstream.js';
import { CSRF, FakeFiling, FakeSubmission, type Call, unusedDocs } from './finishHarness.js';
import { FakeFirmUpstream, FILE_KEY, START, firmOidc, jwt } from './firmHarness.js';

/** A taxpayer's token: no firm (`ws`), so the firm and portal gates refuse it. */
export const taxpayerToken = jwt({});

/** The flag service as the routes see it: `bff.graphql` on or off for everyone, or a service that fails. */
export function flagsWith(flag: boolean | 'fails'): ClientFlagService {
  return {
    forSubject: async () => {
      if (flag === 'fails') throw new Error('flag snapshot unavailable');
      return { flags: { 'bff.graphql': flag }, revision: 1 };
    },
  } as unknown as ClientFlagService;
}

export interface GraphqlApp {
  app: FastifyInstance;
  /** The case list and the Home reads (shared by REST `/cases` and `/home` and by the resolvers). */
  filing: FakeFiling;
  firm: FakeFirmUpstream;
  portalAccess: MemoryPortalAccessStore;
  cookie: string;
  lines: string[];
}

export interface GraphqlAppOptions {
  flag?: boolean | 'fails';
  accessToken?: string;
}

/** The whole BFF with fake services for Home (filing) and Today (firm), one cookie session and a captured log. */
export async function graphqlApp(options: GraphqlAppOptions = {}): Promise<GraphqlApp> {
  const lines: string[] = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  const config = loadConfig({ LOG_LEVEL: 'info' });
  const store = new MemorySessionStore(() => START);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER'],
      accessToken: options.accessToken ?? taxpayerToken,
      refreshToken: 'r',
      accessExpiresAt: START + 3_600_000,
      csrfToken: CSRF,
      createdAt: START,
      lastSeenAt: START,
    },
    1800,
  );
  const log: Call[] = [];
  const filing = new FakeFiling(log);
  const submission = new FakeSubmission(log);
  const firm = new FakeFirmUpstream();
  const portalAccess = new MemoryPortalAccessStore();
  const app = await buildApp({
    config,
    store,
    oidc: firmOidc,
    filing: { listCases: (token: string) => filing.listCases(token) } as unknown as FilingClient,
    documents: unusedDocs,
    flags: flagsWith(options.flag ?? true),
    finish: {
      finish: new FinishService(filing, submission),
      prepare: new PrepareService(filing, submission),
      home: new HomeService(filing),
    },
    firm: {
      records: new RecordProxy(firm),
      screens: new FirmScreenService(firm, { timeoutMs: 2000 }),
      account: new FirmAccountService(firm, 2000),
    },
    portal: new PortalService(firm, portalAccess, {
      timeoutMs: 2000,
      now: () => START,
      newKey: () => FILE_KEY,
    }),
    logStream,
    now: () => START,
  });
  return { app, filing, firm, portalAccess, cookie: `${sessionCookieName(config)}=sess-1`, lines };
}

/** POST /api/graphql with the cookie session and its CSRF token, as the web app sends it. */
export function postQuery(ctx: GraphqlApp, body: Record<string, unknown>, extra = {}) {
  return ctx.app.inject({
    method: 'POST',
    url: '/api/graphql',
    headers: {
      cookie: ctx.cookie,
      'x-csrf-token': CSRF,
      'content-type': 'application/json',
      ...extra,
    },
    payload: body,
  });
}

/** The value without its null fields: GraphQL answers null where REST leaves a field out. */
export function withoutNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNulls);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== null)
      .map(([k, v]) => [k, withoutNulls(v)]),
  );
}
