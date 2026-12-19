// The capturing transport and the table-driven suite behind the consumer contract tests (Q02): every public method of a
// BFF service client is called against a fake `fetch` that records the request and answers what the contract allows.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureDownstream } from '../../../src/clients/downstream.js';
import { contractFile, type Declared, type RecordedRequest } from '../serviceContract.js';
import { example, type Shape } from './example.js';

/** What the fake service answers. `raw` wins over `body` (files, text, empty answers). */
export interface FakeAnswer {
  status: number;
  contentType?: string;
  body?: unknown;
  raw?: string | Uint8Array;
  headers?: Record<string, string>;
}

function headersOf(init: RequestInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, name) => {
    out[name.toLowerCase()] = value;
  });
  return out;
}

/** Records every request and answers with `answer`; no socket is opened. */
export class CapturingTransport {
  requests: RecordedRequest[] = [];
  answer: FakeAnswer = { status: 200, contentType: 'application/json', body: {} };

  readonly fetch = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    const body = typeof init?.body === 'string' ? init.body : undefined;
    this.requests.push({
      method: (init?.method ?? 'GET').toUpperCase(),
      url,
      headers: headersOf(init),
      body,
    });
    return Promise.resolve(this.respond());
  };

  private respond(): Response {
    const { status, contentType, body, raw, headers } = this.answer;
    const empty = status === 204 || status === 304;
    const payload = raw ?? (body === undefined ? '' : JSON.stringify(body));
    const type = contentType ?? (raw === undefined ? 'application/json' : 'text/plain');
    const bytes = typeof payload === 'string' ? payload : Buffer.from(payload);
    return new Response(empty ? null : bytes, {
      status,
      headers: { ...(payload === '' || empty ? {} : { 'content-type': type }), ...headers },
    });
  }

  /** Routes the BFF's own downstream caller and the global `fetch` here, without retries. */
  install(): void {
    configureDownstream({ fetchFn: this.fetch as typeof fetch, policy: { maxAttempts: 1 } });
    vi.stubGlobal('fetch', this.fetch);
  }

  restore(): void {
    configureDownstream({});
    vi.unstubAllGlobals();
  }
}

/** A known mismatch the BFF cannot fix alone; the list may only shrink (a listed entry that no longer applies fails). */
export interface ClientBaselineEntry {
  suite: string;
  /** `<client method> <METHOD /template>: <issue>`. */
  key: string;
  reason: string;
}

const clientBaseline = (
  JSON.parse(readFileSync(new URL('./clientBaseline.json', import.meta.url), 'utf8')) as {
    entries: ClientBaselineEntry[];
  }
).entries;

/** One call of a client method and the contract operation it has to reach. */
export interface ClientCase<C> {
  /** The public method of the client this case covers. */
  method: string;
  call: (client: C) => Promise<unknown>;
  /** The operation the request must be: `"GET /v1/cases/{id}"` (path as written in the contract file). */
  hits: string;
  /** The contract file when it is not the suite's (a client that talks to several services). */
  contract?: string;
  /** The status the fake service answers; the first 2xx the operation declares by default. */
  status?: number;
  /** Answer body when the generated example is not enough (a pattern the generator cannot meet). */
  body?: unknown;
  /** Non-JSON answer (a file, text, an empty body); then the body is not checked against a schema. */
  raw?: Pick<FakeAnswer, 'raw' | 'contentType' | 'headers'>;
  /** What the call must have returned; by default the answer's status and body come back unchanged. */
  check?: (result: unknown, answer: FakeAnswer) => void;
}

export interface ClientSuite<C> {
  name: string;
  /** The contract file of the service the client talks to. */
  contract: string;
  make: () => C;
  clientClass: { prototype: object };
  /** Methods of the class that are not part of its public surface (private helpers). */
  helpers: string[];
  /** Public methods that make no call to a service, each with the reason. */
  noHop?: Record<string, string>;
  cases: ClientCase<C>[];
}

function parseHit(hit: string): Declared {
  const [method, template] = hit.split(' ');
  return { method: method!, template: template! };
}

/** The public methods of a class, found at run time, so a new one without a case fails the suite. */
export function publicMethods(clientClass: { prototype: object }, helpers: string[]): string[] {
  return Object.getOwnPropertyNames(clientClass.prototype)
    .filter((name) => name !== 'constructor' && !helpers.includes(name))
    .filter(
      (name) => typeof (clientClass.prototype as Record<string, unknown>)[name] === 'function',
    )
    .sort();
}

function firstSuccess(statuses: string[]): number {
  const ok = statuses
    .map(Number)
    .filter((s) => s >= 200 && s < 300)
    .sort((a, b) => a - b);
  if (ok.length === 0) throw new Error('the operation declares no 2xx answer');
  return ok[0]!;
}

/** The answer the fake service gives for a case: from the contract, unless the case brings its own. */
export function answerFor<C>(testCase: ClientCase<C>, file: string, shape: Shape): FakeAnswer {
  const contract = contractFile(testCase.contract ?? file);
  const op = parseHit(testCase.hits);
  if (contract.declaredStatuses(op).length === 0) {
    throw new Error(`${testCase.hits} is not an operation of ${testCase.contract ?? file}`);
  }
  const status = testCase.status ?? firstSuccess(contract.declaredStatuses(op));
  if (testCase.raw) return { status, ...testCase.raw };
  const pointers = contract.schemaPointers(op, status) ?? [];
  const body =
    testCase.body ??
    (pointers[0] ? example(contract, { $ref: `#${pointers[0]}` }, shape) : undefined);
  return { status, contentType: 'application/json', body };
}

/** The issues of the one request a case made, without the ones the baseline lists; the listed ones are returned too. */
function requestFindings(transport: CapturingTransport, testCase: ClientCase<never>, file: string) {
  const contract = contractFile(testCase.contract ?? file);
  expect(transport.requests, `${testCase.method} makes one request`).toHaveLength(1);
  const request = transport.requests[0]!;
  const { operation, issues } = contract.requestIssues(request);
  expect(
    operation && `${operation.method} ${operation.template}`,
    `${request.method} ${request.url.pathname}`,
  ).toBe(testCase.hits);
  return issues.map((issue) => `${testCase.method} ${testCase.hits}: ${issue}`);
}

function expectAnswer(result: unknown, answer: FakeAnswer, testCase: ClientCase<never>) {
  if (testCase.check) return testCase.check(result, answer);
  const got = result as { status: number; body?: unknown };
  expect(got.status).toBe(answer.status);
  if (!testCase.raw) expect(got.body).toEqual(answer.body);
}

/** A file or text answer: its status is declared (a content type is then listed) and so is its content type. */
function rawIssues(listed: string[], answer: FakeAnswer): string[] {
  if (listed.length === 0)
    return answer.raw === '' ? [] : ['the answer has a body but the contract lists none'];
  return listed.includes(answer.contentType ?? '')
    ? []
    : [`content type ${answer.contentType} is not in ${listed.join(', ')}`];
}

/** Registers the tests of one client: every public method has a case, every case sends a declared, valid request. */
export function defineClientSuite<C>(suite: ClientSuite<C>): void {
  const transport = new CapturingTransport();
  const matched = new Set<string>();

  describe(`${suite.name} against ${suite.contract}`, () => {
    beforeEach(() => transport.install());
    afterEach(() => transport.restore());

    it('has a case for every public method and no case for a missing one', () => {
      const covered = [...new Set(suite.cases.map((c) => c.method))].sort();
      const withoutCall = Object.keys(suite.noHop ?? {});
      expect([...covered, ...withoutCall].sort()).toEqual(
        publicMethods(suite.clientClass, suite.helpers),
      );
    });

    it('lists no known mismatch that no longer applies (runs after the cases)', () => {
      const stale = clientBaseline
        .filter((e) => e.suite === suite.name && !matched.has(`${e.suite} ${e.key}`))
        .map((e) => e.key);
      expect(stale, 'remove from clientBaseline.json').toEqual([]);
    });

    it.each(suite.cases.map((c) => [c.method + ' ' + c.hits, c] as const))(
      '%s sends a declared, valid request and copes with a contract-valid answer',
      async (_name, testCase) => {
        for (const shape of ['minimal', 'full'] as const) {
          transport.requests = [];
          transport.answer = answerFor(testCase, suite.contract, shape);
          const result = await testCase.call(suite.make());
          const found = requestFindings(transport, testCase as ClientCase<never>, suite.contract);
          const listed = new Set(
            clientBaseline.filter((e) => e.suite === suite.name).map((e) => e.key),
          );
          for (const key of found) matched.add(`${suite.name} ${key}`);
          expect(
            found.filter((key) => !listed.has(key)),
            'request issues not in clientBaseline.json',
          ).toEqual([]);
          expectAnswer(result, transport.answer, testCase as ClientCase<never>);
          const contract = contractFile(testCase.contract ?? suite.contract);
          const issues = testCase.raw
            ? rawIssues(
                contract.contentTypes(parseHit(testCase.hits), transport.answer.status),
                transport.answer,
              )
            : contract.responseIssues(
                parseHit(testCase.hits),
                transport.answer.status,
                transport.answer.body,
              );
          expect(issues, 'the answer the fake service gave is allowed by the contract').toEqual([]);
        }
      },
    );
  });
}
