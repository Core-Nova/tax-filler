import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { configureDownstream } from '../src/clients/downstream.js';
import { HttpEstimateClient } from '../src/clients/estimate.js';
import { HttpFinishFilingClient } from '../src/clients/finishFiling.js';
import { HttpJurisdictionsClient } from '../src/clients/jurisdictions.js';
import { HttpDocumentTypesClient } from '../src/clients/documentTypes.js';
import { HttpObligationsClient } from '../src/clients/obligations.js';
import { HttpAdvanceTaxClient } from '../src/clients/advanceTax.js';
import { HttpLegalClient } from '../src/clients/legal.js';
import { HttpDataAccessClient } from '../src/clients/dataAccess.js';
import { HttpExportClient, HttpIdentityAccountClient } from '../src/clients/account.js';
import { HttpHelpSupportClient } from '../src/clients/helpSupport.js';
import { HttpRecordUpstream } from '../src/clients/records.js';
import { HttpSubmissionClient } from '../src/clients/submission.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { AccountService } from '../src/services/account.js';
import { AccountExportService } from '../src/services/accountExport.js';
import { ApprovalService } from '../src/services/approval.js';
import { DataAccessService } from '../src/services/dataAccess.js';
import { EstimateService } from '../src/services/estimate.js';
import { FinishService } from '../src/services/finish.js';
import { FirmAccountService } from '../src/services/firmAccount.js';
import { FirmEventHub } from '../src/services/firmEvents.js';
import { FirmScreenService } from '../src/services/firmScreens.js';
import { ClientAccessCheck } from '../src/services/eventAccess.js';
import { HelpSupportService } from '../src/services/helpSupport.js';
import { HomeService } from '../src/services/home.js';
import { JurisdictionsService } from '../src/services/jurisdictions.js';
import { DocumentTypesService } from '../src/services/documentTypes.js';
import { ObligationsService } from '../src/services/obligations.js';
import { AdvanceTaxService } from '../src/services/advanceTax.js';
import { LegalService } from '../src/services/legal.js';
import { PrepareService } from '../src/services/prepare.js';
import { RecordProxy } from '../src/services/records.js';
import { MemorySessionStore } from '../src/session.js';
import { HttpDocumentClient, HttpFilingClient } from '../src/upstream.js';
import { CSRF } from './finishHarness.js';
import { MEMBER, firmOidc, memberToken } from './firmHarness.js';

/** The services the BFF calls, by the name used in logs, with the port of the local default address. */
export const SERVICES = {
  identity: 8081,
  taxengine: 8083,
  filing: 8084,
  document: 8085,
  notification: 8086,
  admin: 8087,
  submission: 8089,
  audit: 8090,
  practice: 8091,
  work: 8092,
  conversation: 8093,
  compliance: 8094,
  insights: 8095,
  billing: 8096,
} as const;
export type ServiceName = keyof typeof SERVICES;

/** What a service does with a call: answers (`ok`), refuses the connection, never answers, or fails. */
export type Mode = 'ok' | 'down' | 'slow' | 'error500' | 'unavailable503';

/** Text a failing service puts in its body: it must never reach the browser. */
export const LEAK =
  'java.lang.IllegalStateException at com.example.internal.Repo.find(Repo.java:42) jane.doe@example.com';

export type Handler = (
  path: string,
  method: string,
) => { status: number; body: unknown } | undefined;

const SERVICE_OF_PORT = new Map<number, ServiceName>(
  (Object.entries(SERVICES) as [ServiceName, number][]).map(([name, port]) => [port, name]),
);

const START = Date.parse('2026-12-09T10:00:00Z');
const SESSION = 'sess-chaos';
const NOW = () => START;

/** The services of the world as the BFF sees them: one mode and one set of canned answers each. */
export class World {
  modes: Partial<Record<ServiceName, Mode>> = {};
  /** One path of a service failing while the rest of it answers: `[service, path pattern, mode]`. */
  pathModes: [ServiceName, RegExp, Mode][] = [];
  handlers: Partial<Record<ServiceName, Handler>> = {};
  /** Every call that reached the (fake) network: `<service> <METHOD> <path>`. */
  calls: string[] = [];

  fetchFn = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const service = SERVICE_OF_PORT.get(Number(url.port));
    if (!service) throw new Error(`unexpected host ${url.host}`);
    const method = (init?.method ?? 'GET').toUpperCase();
    this.calls.push(`${service} ${method} ${url.pathname}`);
    const mode =
      this.pathModes.find(([s, path]) => s === service && path.test(url.pathname))?.[2] ??
      this.modes[service] ??
      'ok';
    if (mode === 'down') throw new TypeError('fetch failed');
    if (mode === 'slow') return neverAnswers(init?.signal);
    if (mode === 'error500') return reply(500, { code: 'boom', message: LEAK });
    if (mode === 'unavailable503') return reply(503, { message: LEAK });
    const answer = this.handlers[service]?.(url.pathname + url.search, method);
    return answer ? reply(answer.status, answer.body) : reply(200, {});
  }) as typeof fetch;

  callsTo(service: ServiceName): string[] {
    return this.calls.filter((c) => c.startsWith(`${service} `));
  }
}

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A service that accepted the connection and says nothing: ends only when the caller's deadline aborts it. */
function neverAnswers(signal: AbortSignal | null | undefined): Promise<Response> {
  return new Promise((_, rejectWith) => {
    signal?.addEventListener('abort', () => rejectWith(new DOMException('aborted', 'AbortError')));
  });
}

export const cookie = `${sessionCookieName(loadConfig({ LOG_LEVEL: 'silent' }))}=${SESSION}`;

/** Short limits so a "slow" service costs milliseconds; the retry sleep is a no-op. */
export const CHAOS_POLICY = { connectTimeoutMs: 15, totalTimeoutMs: 40, maxAttempts: 2 };

/** The BFF wired as `server.ts` wires it for the taxpayer and firm routes, over the fake network of `world`. */
export async function chaosApp(world: World): Promise<FastifyInstance> {
  configureDownstream({
    fetchFn: world.fetchFn,
    sleep: async () => undefined,
    random: () => 0,
    policy: CHAOS_POLICY,
  });
  const config = loadConfig({ LOG_LEVEL: 'silent' });
  const store = new MemorySessionStore(NOW);
  await store.set(
    {
      id: SESSION,
      userId: MEMBER,
      roles: ['TAX_USER', 'ACCOUNTANT'],
      accessToken: memberToken,
      refreshToken: 'r',
      accessExpiresAt: START + 3_600_000,
      csrfToken: CSRF,
      createdAt: START,
      lastSeenAt: START,
    },
    1800,
  );
  const limiter = new MemoryRateLimiter(NOW);
  const finishFiling = new HttpFinishFilingClient(config.FILING_URL);
  const submission = new HttpSubmissionClient(config.SUBMISSION_URL);
  const firmUpstream = new HttpRecordUpstream({
    identity: config.IDENTITY_INTERNAL_URL,
    practice: config.PRACTICE_URL,
    work: config.WORK_URL,
    conversation: config.CONVERSATION_URL,
    compliance: config.COMPLIANCE_URL,
    billing: config.BILLING_URL,
    accounting: config.ACCOUNTING_URL,
    document: config.DOCUMENT_URL,
    insights: config.INSIGHTS_URL,
    notification: config.NOTIFICATION_URL,
    audit: config.AUDIT_URL,
    taxengine: config.TAX_ENGINE_URL,
  });
  const timeoutMs = 40;
  return buildApp({
    config,
    store,
    oidc: firmOidc,
    now: NOW,
    filing: new HttpFilingClient(config.FILING_URL),
    documents: new HttpDocumentClient(config.DOCUMENT_URL),
    finish: {
      finish: new FinishService(finishFiling, submission),
      prepare: new PrepareService(finishFiling, submission),
      home: new HomeService(finishFiling),
      approval: new ApprovalService(finishFiling),
    },
    jurisdictions: new JurisdictionsService(
      new HttpJurisdictionsClient(config.TAX_ENGINE_URL),
      0,
      NOW,
    ),
    obligations: new ObligationsService(new HttpObligationsClient(config.TAX_ENGINE_URL)),
    advanceTax: new AdvanceTaxService(new HttpAdvanceTaxClient(config.TAX_ENGINE_URL)),
    documentTypes: new DocumentTypesService(new HttpDocumentTypesClient(config.DOCUMENT_URL), 0),
    legal: new LegalService(new HttpLegalClient(config.IDENTITY_INTERNAL_URL)),
    helpSupport: new HelpSupportService(new HttpHelpSupportClient(config.ADMIN_URL)),
    estimate: new EstimateService(new HttpEstimateClient(config.TAX_ENGINE_URL), limiter, {
      limit: 1000,
      windowSeconds: 60,
    }),
    account: {
      account: new AccountService(
        new HttpIdentityAccountClient(config.IDENTITY_INTERNAL_URL),
        config.IDENTITY_ISSUER,
      ),
      export: new AccountExportService(
        new HttpExportClient({
          identity: config.IDENTITY_INTERNAL_URL,
          filing: config.FILING_URL,
          documents: config.DOCUMENT_URL,
          submission: config.SUBMISSION_URL,
          notifications: config.NOTIFICATION_URL,
          support: config.ADMIN_URL,
          billing: config.BILLING_URL,
        }),
        limiter,
        { limit: 100, windowSeconds: 60 },
      ),
      dataAccess: new DataAccessService(new HttpDataAccessClient(config.AUDIT_URL)),
    },
    notifications: new RecordProxy(firmUpstream),
    firm: {
      records: new RecordProxy(firmUpstream),
      screens: new FirmScreenService(firmUpstream, { timeoutMs }),
      account: new FirmAccountService(firmUpstream, timeoutMs),
      today: () => '2026-12-09',
      events: {
        hub: new FirmEventHub(
          new ClientAccessCheck(firmUpstream, { timeoutMs, ttlMs: 60_000, now: NOW }),
          {
            bufferSize: 10,
            bufferMs: 1000,
            now: NOW,
          },
        ),
        heartbeatMs: 50,
        now: NOW,
      },
    },
  });
}
