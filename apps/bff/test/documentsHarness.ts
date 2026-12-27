import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { BrokerImportClient } from '../src/clients/brokerImport.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { OidcClient } from '../src/oidc.js';
import { MemorySessionStore } from '../src/session.js';
import type {
  BinaryResponse,
  CreateDocumentRequest,
  DocumentClient,
  FilingClient,
  UpstreamResponse,
} from '../src/upstream.js';

type Call = { op: string; token: string; args: unknown[] };
type Answers = Record<string, UpstreamResponse | 'throw'>;

/** Records calls and answers per operation; 'throw' simulates a service that is down. */
class Fake {
  calls: Call[] = [];
  by: Answers = {};
  protected pick(op: string, token: string, ...args: unknown[]) {
    this.calls.push({ op, token, args });
    const r = this.by[op];
    if (r === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(r ?? { status: 200, body: { ok: true } });
  }
}

export class FakeFiling extends Fake implements FilingClient {
  createCase(token: string, request: unknown) {
    return this.pick('createCase', token, request);
  }
  listCases(token: string) {
    return this.pick('listCases', token);
  }
  interview(token: string, id: string, at?: string) {
    return this.pick('interview', token, id, at);
  }
  answer(
    token: string,
    id: string,
    key: string,
    value: unknown,
    o: { ifMatch: string | undefined },
  ) {
    return this.pick('answer', token, id, key, value, o.ifMatch);
  }
  getCase(token: string, id: string) {
    return this.pick('getCase', token, id);
  }
  requiredDocuments(token: string, id: string) {
    return this.pick('requiredDocuments', token, id);
  }
  caseDocuments(token: string, id: string) {
    return this.pick('caseDocuments', token, id);
  }
  proposal(token: string, id: string, doc: string) {
    return this.pick('proposal', token, id, doc);
  }
  confirm(
    token: string,
    id: string,
    doc: string,
    fields: Record<string, unknown>,
    ifMatch: string | undefined,
  ) {
    return this.pick('confirm', token, id, doc, fields, ifMatch);
  }
  manual(token: string, id: string, doc: string, body: unknown) {
    return this.pick('manual', token, id, doc, body);
  }
  placeDocument(token: string, id: string, doc: string, docType: string) {
    return this.pick('placeDocument', token, id, doc, docType);
  }
  documentFields(token: string, id: string, docType: string) {
    return this.pick('documentFields', token, id, docType);
  }
  documentValues(token: string, id: string, doc: string) {
    return this.pick('documentValues', token, id, doc);
  }
  removeDocument(token: string, id: string, doc: string, ifMatch: string | undefined) {
    return this.pick('removeDocument', token, id, doc, ifMatch);
  }
}

export class FakeDocuments extends Fake implements DocumentClient {
  text(token: string, documentId: string) {
    return this.pick('text', token, documentId);
  }
  image: BinaryResponse = { status: 200, contentType: 'image/png', body: Buffer.from([1, 2, 3]) };
  list(token: string, caseId: string) {
    return this.pick('list', token, caseId);
  }
  create(token: string, body: CreateDocumentRequest) {
    return this.pick('create', token, body);
  }
  complete(token: string, id: string) {
    return this.pick('complete', token, id);
  }
  get(token: string, id: string) {
    return this.pick('get', token, id);
  }
  remove(token: string, id: string) {
    return this.pick('remove', token, id);
  }
  async pageImage(token: string, id: string, page: number) {
    this.calls.push({ op: 'pageImage', token, args: [id, page] });
    return this.image;
  }
}

export const oidc: OidcClient = {
  authorizeUrl: () => '',
  exchangeCode: async () => {
    throw new Error('unused');
  },
  refresh: async () => {
    throw new Error('unused');
  },
  verifyAccessToken: async (token) => {
    if (!token.startsWith('access-')) throw new Error('bad token');
    return { userId: 'user-1', roles: ['TAX_USER'] };
  },
  register: async () => ({ status: 202, body: {} }),
  verifyEmail: async () => ({ status: 204, body: undefined }),
  requestPasswordReset: async () => ({ status: 202, body: {} }),
  confirmPasswordReset: async () => ({ status: 204, body: undefined }),
};

export const CASE = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
export const DOC = '8b1d2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';
export const base = `/api/v1/cases/${CASE}`;
export const CSRF = 'csrf-token-for-tests';

/** Same for every test: the default config names the session cookie. */
export const cookie = `${sessionCookieName(loadConfig({ LOG_LEVEL: 'silent' }))}=sess-1`;
export const headers: Record<string, string> = { cookie, 'x-csrf-token': CSRF };

/** The app under test with its fakes and one signed-in session; `setup` builds a fresh one. */
export class DocsHarness {
  app!: FastifyInstance;
  filing!: FakeFiling;
  docs!: FakeDocuments;

  async setup(proposalTimeoutMs?: number, brokerImport?: BrokerImportClient) {
    const config = loadConfig({ LOG_LEVEL: 'silent' });
    const clock = 1_800_000_000_000;
    const store = new MemorySessionStore(() => clock);
    await store.set(
      {
        id: 'sess-1',
        userId: 'user-1',
        roles: ['TAX_USER'],
        accessToken: 'access-session',
        refreshToken: 'r',
        accessExpiresAt: clock + 600_000,
        csrfToken: CSRF,
        createdAt: clock,
        lastSeenAt: clock,
      },
      1800,
    );
    this.filing = new FakeFiling();
    this.docs = new FakeDocuments();
    this.app = await buildApp({
      config,
      store,
      oidc,
      filing: this.filing,
      documents: this.docs,
      now: () => clock,
      ...(proposalTimeoutMs === undefined ? {} : { proposalTimeoutMs }),
      ...(brokerImport ? { brokerImport } : {}),
    });
  }
}
