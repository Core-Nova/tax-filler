import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { Deps } from '../src/appDeps.js';
import type { RecordCall, RecordUpstream } from '../src/clients/records.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { FirmService } from '../src/models/records.js';
import type { OidcClient } from '../src/oidc.js';
import { FirmAccountService } from '../src/services/firmAccount.js';
import { FirmScreenService } from '../src/services/firmScreens.js';
import { RecordProxy } from '../src/services/records.js';
import { MemoryPortalAccessStore } from '../src/clients/portalAccessStore.js';
import { CHAT_EVENT_SUBJECTS, chatEventsOf } from '../src/models/firmEvents.js';
import { ChatStateService } from '../src/services/chatState.js';
import { ClientAccessCheck, PortalChatAccess } from '../src/services/eventAccess.js';
import { FirmEventHub } from '../src/services/firmEvents.js';
import type { ActionUrlPolicy } from '../src/services/paymentAttempts.js';
import { PortalService } from '../src/services/portal.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CSRF, unusedDocs } from './finishHarness.js';
import { installHopChecks, observeHop } from './contract/consumer/hops.js';

installHopChecks();

export const START = Date.parse('2026-12-09T10:00:00Z');
export const MEMBER = '5d6e7f80-91a2-4b3c-8d4e-5f6a7b8c9d0e';
export const FIRM = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
export const OTHER_FIRM = '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a';
export const CLIENT = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
export const JOB = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a';
export const KEY = '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b';

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** An unsigned JWT with these claims: the fake identity provider accepts it, the BFF only reads it. */
export const jwt = (claims: Record<string, unknown>) =>
  [b64({ alg: 'RS256' }), b64({ sub: MEMBER, ...claims }), 'signature'].join('.');

export const memberToken = jwt({ ws: FIRM, ws_roles: ['accountant'] });

/** Accepts any token that parses as a JWT: what matters here is what the BFF reads from it. */
export const firmOidc: OidcClient = {
  authorizeUrl: () => '',
  exchangeCode: async () => {
    throw new Error('unused');
  },
  refresh: async () => {
    throw new Error('unused');
  },
  verifyAccessToken: async (token) => {
    const sub = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()).sub;
    return { userId: sub, roles: ['ACCOUNTANT'] };
  },
  register: async () => ({ status: 202, body: {} }),
  verifyEmail: async () => ({ status: 204, body: undefined }),
  requestPasswordReset: async () => ({ status: 202, body: {} }),
  confirmPasswordReset: async () => ({ status: 204, body: undefined }),
};

export type Answer = UpstreamResponse | 'throw' | 'hang';

export interface Seen {
  service: FirmService;
  token: string;
  call: RecordCall;
}

/**
 * The firm services: answers by `"<service> <METHOD> <path>"`, first with its query, then without; unknown is 200 `{}`. `hang` waits for the
 * call's deadline and then fails as the real client's abort does.
 */
export class FakeFirmUpstream implements RecordUpstream {
  seen: Seen[] = [];
  answers: Record<string, Answer> = {};

  async call(service: FirmService, token: string, call: RecordCall): Promise<UpstreamResponse> {
    this.seen.push({ service, token, call });
    const key = `${service} ${call.method} ${call.path}`;
    const answer = this.answers[key] ?? this.answers[key.split('?')[0] ?? key];
    observeHop(service, call, answer === 'throw' || answer === 'hang' ? undefined : answer);
    if (answer === 'throw') throw new Error('connection refused');
    if (answer === 'hang') {
      // test-quality: allow-sleep an upstream that hangs until the caller's own deadline
      await new Promise((resolve) => setTimeout(resolve, call.timeoutMs ?? 10_000));
      throw Object.assign(new Error('aborted'), { name: 'TimeoutError' });
    }
    return answer ?? { status: 200, body: {} };
  }

  pathOf(service: FirmService, prefix: string): string | undefined {
    return this.seen.find((s) => s.service === service && s.call.path.startsWith(prefix))?.call
      .path;
  }
}

export const envelope = (type: string, status: string, over: Record<string, unknown> = {}) => ({
  id: JOB,
  type,
  version: 4,
  firmId: FIRM,
  data: {},
  status: { key: status, tone: 'info' },
  actions: [{ key: 'approve', kind: 'transition', to: 'ready_to_file' }],
  lock: null,
  ...over,
});

export const page = (items: unknown[], counts?: Record<string, number>) => ({
  items,
  nextCursor: null,
  ...(counts ? { counts } : {}),
});

export const config = loadConfig({ LOG_LEVEL: 'silent' });
export const cookie = `${sessionCookieName(config)}=sess-1`;
export { CSRF };

const now = () => START;

export interface FirmApp {
  app: FastifyInstance;
  upstream: FakeFirmUpstream;
  store: MemorySessionStore;
  /** The portal access projection (empty: no portal contact gets in). */
  portalAccess: MemoryPortalAccessStore;
  hub: FirmEventHub;
  /** AF15: the portal's chat stream hub. */
  portalHub: FirmEventHub;
}

export const FILE_KEY = '4f5a6b7c-8d9e-4f0a-9b1c-2d3e4f5a6b7c';

/**
 * A BFF with the firm and portal modules, one cookie session `sess-1` holding `accessToken`, and fake firm services.
 */
export async function firmApp(
  accessToken = memberToken,
  timeoutMs = 2000,
  actionUrls?: ActionUrlPolicy,
  /** More dependencies built on the fake services (AF57: the questionnaire), or overrides such as `config`. */
  extra: (upstream: FakeFirmUpstream) => Partial<Deps> = () => ({}),
): Promise<FirmApp> {
  const store = new MemorySessionStore(now);
  await store.set(
    {
      id: 'sess-1',
      userId: MEMBER,
      roles: ['ACCOUNTANT'],
      accessToken,
      refreshToken: 'r',
      accessExpiresAt: START + 3_600_000,
      csrfToken: CSRF,
      createdAt: START,
      lastSeenAt: START,
    },
    1800,
  );
  const upstream = new FakeFirmUpstream();
  const portalAccess = new MemoryPortalAccessStore();
  const hub = new FirmEventHub(new ClientAccessCheck(upstream, { timeoutMs, ttlMs: 60_000, now }), {
    bufferSize: 200,
    bufferMs: 300_000,
    now,
  });
  const portalHub = new FirmEventHub(new PortalChatAccess(), {
    bufferSize: 200,
    bufferMs: 300_000,
    now,
    subjects: CHAT_EVENT_SUBJECTS,
    eventsOf: chatEventsOf,
  });
  const app = await buildApp({
    config,
    store,
    oidc: firmOidc,
    filing: {} as never,
    documents: unusedDocs,
    now,
    notifications: new RecordProxy(upstream),
    firm: {
      records: new RecordProxy(upstream),
      screens: new FirmScreenService(upstream, { timeoutMs }),
      account: new FirmAccountService(upstream, timeoutMs),
      today: () => '2026-12-09',
      events: { hub, heartbeatMs: 50, now },
    },
    portal: new PortalService(upstream, portalAccess, {
      timeoutMs,
      now,
      newKey: () => FILE_KEY,
      ...(actionUrls ? { actionUrls } : {}),
    }),
    portalLive: {
      chat: new ChatStateService(upstream, timeoutMs),
      events: { hub: portalHub, heartbeatMs: 50, now },
    },
    ...extra(upstream),
  });
  return { app, upstream, store, portalAccess, hub, portalHub };
}

/**
 * Builds and closes one BFF so the one-time cold start of the process (first module evaluation, seconds on a loaded machine) is not charged to the first test of a file. Call it from `beforeAll`.
 */
export async function warmUp(): Promise<void> {
  await (await firmApp()).app.close();
}
