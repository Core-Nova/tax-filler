import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { type Config, loadConfig } from '../src/config.js';
import { HttpStoreSender, parseDsn, storeUrl } from '../src/clients/errorTracker.js';
import { buildErrorReporter } from '../src/errorReporting.js';
import type { ErrorEvent } from '../src/models/errorEvent.js';
import type { OidcClient } from '../src/oidc.js';
import { ErrorScrubber, loadPatterns } from '../src/services/errorScrubber.js';
import {
  type ErrorReporter,
  NO_ERROR_REPORTER,
  ScrubbingErrorReporter,
  framesOf,
} from '../src/services/errorReporting.js';
import { MemorySessionStore } from '../src/session.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

// A fixed instant for the session store: these routes never read a session, so the time is irrelevant.
const FIXED_NOW_MS = Date.UTC(2026, 0, 1);

// Obviously synthetic values shaped to match the log redaction patterns (deploy/platform/monitoring/log-patterns.json).
// test-quality: synthetic made-up digits (1975-01-01), checksum-valid on purpose to prove redaction
const EGN = '7501010010';
const EMAIL = 'test.person@example.invalid';
const IBAN = 'BG00TEST00000000000000';
const TOKEN = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGlj';
const NAME = 'Testina Syntheva';
const CYRILLIC = 'Тестина Синтетична';
const PERSONAL = [EGN, EMAIL, IBAN, TOKEN, NAME, 'Testina', 'Syntheva', CYRILLIC, 'Тестина'];
const DSN = 'https://publickey0001@glitchtip.glitchtip.svc/7';

const leakyMessage = () =>
  `save failed for ${NAME} <${EMAIL}> (${CYRILLIC}), EGN ${EGN}, IBAN ${IBAN}, Bearer ${TOKEN}`;

interface Captured {
  url: string;
  init: RequestInit;
}

/** A fetch that records the calls; `answer` decides what each call does. */
function recordingFetch(answer: () => Promise<Response> = async () => new Response('{}')) {
  const calls: Captured[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return answer();
  }) as typeof fetch;
  return { calls, fetchImpl };
}

function config(env: Record<string, string> = {}): Config {
  return loadConfig({ LOG_LEVEL: 'silent', TAXFILLER_COMMIT: 'abc1234', ...env });
}

function reporterWith(flagOn: boolean, fetchImpl: typeof fetch, env: Record<string, string> = {}) {
  const drops: string[] = [];
  const reporter = buildErrorReporter(config({ ERROR_TRACKING_DSN: DSN, ...env }), {
    enabled: async () => flagOn,
    log: (entry) => drops.push(entry.reason),
    env: { TAXFILLER_COMMIT: 'abc1234' },
    fetchImpl,
  });
  return { reporter, drops };
}

const sentEvent = (c: Captured): ErrorEvent => JSON.parse(String(c.init.body)) as ErrorEvent;

describe('error reports leave the process scrubbed (OP01)', () => {
  it('removes an EGN, e-mail, IBAN, token and names from message, extra and tags', async () => {
    const { calls, fetchImpl } = recordingFetch();
    const { reporter } = reporterWith(true, fetchImpl);
    const error = new Error(leakyMessage());
    await reporter.report(error, {
      kind: 'request',
      route: '/api/v1/cases/:id',
      method: 'POST',
      requestId: `req-${EGN}`,
      extra: {
        note: leakyMessage(),
        [EMAIL]: 'key holds an address',
        count: 3,
        nested: { email: EMAIL },
        list: [EGN],
      },
    });
    expect(calls).toHaveLength(1);
    const body = String(calls[0]!.init.body);
    for (const value of PERSONAL) expect(body).not.toContain(value);
    const event = sentEvent(calls[0]!);
    expect(event.exception.values[0]!.value).toContain('[personal-number]');
    expect(event.exception.values[0]!.value).toContain('[email]');
    expect(event.exception.values[0]!.value).toContain('[iban]');
    expect(event.exception.values[0]!.value).toContain('[token]');
    expect(event.exception.values[0]!.value).toContain('[name]');
    expect(event.extra.count).toBe(3);
    expect(event.extra).not.toHaveProperty('nested');
    expect(event.extra).not.toHaveProperty('list');
  });

  it('sends only the allowed fields: no request, user, breadcrumbs, contexts or absolute paths', async () => {
    const { calls, fetchImpl } = recordingFetch();
    const { reporter } = reporterWith(true, fetchImpl);
    await reporter.report(new TypeError('x is undefined'), {
      kind: 'request',
      route: '/api/v1/home',
      method: 'GET',
      requestId: 'req-12ab',
    });
    const event = sentEvent(calls[0]!);
    expect(Object.keys(event).sort()).toEqual(
      [
        'environment',
        'event_id',
        'exception',
        'extra',
        'level',
        'logger',
        'platform',
        'release',
        'sdk',
        'tags',
        'timestamp',
      ].sort(),
    );
    expect(event.tags).toEqual({
      service: 'bff',
      kind: 'request',
      route: '/api/v1/home',
      method: 'GET',
      request_id: 'req-12ab',
    });
    expect(event.environment).toBe('dev');
    expect(event.release).toBe('abc1234');
    expect(event.exception.values[0]!.type).toBe('TypeError');
    for (const frame of event.exception.values[0]!.stacktrace!.frames) {
      expect(frame.filename).not.toMatch(/^([A-Za-z]:|\/)/);
      expect(Object.keys(frame).sort()).toEqual(
        ['colno', 'filename', 'function', 'in_app', 'lineno'].sort(),
      );
    }
    expect(calls[0]!.url).toBe('https://glitchtip.glitchtip.svc/api/7/store/');
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(Object.keys(headers).sort()).toEqual(['content-type', 'x-sentry-auth']);
    expect(headers['x-sentry-auth']).toContain('sentry_key=publickey0001');
  });

  it('masks the shared patterns exactly as the log pipeline does (scripts/log-pii-patterns.mjs)', async () => {
    const script = new URL('../../../scripts/log-pii-patterns.mjs', import.meta.url).href;
    const pipeline = (await import(script)) as {
      loadConfig: () => { patterns: { kind: string; regex: string; replace: string }[] };
      maskLine: (line: string, patterns: unknown[]) => { line: string };
    };
    const { patterns } = pipeline.loadConfig();
    const scrubber = new ErrorScrubber(loadPatterns());
    expect(loadPatterns()).toEqual(patterns);
    for (const line of [leakyMessage(), `call +359 88 123 4567 or 0888 123 456`, 'plain']) {
      expect(scrubber.shared(line)).toBe(pipeline.maskLine(line, patterns).line);
    }
  });

  it('drops the event when scrubbing fails or something still matches', () => {
    const broken = new ErrorScrubber([{ kind: 'bad', regex: '(unclosed', replace: '[x]' }]);
    expect(broken.event(eventWith('anything'))).toBeNull();
    // a pattern the scrubber cannot remove (its replacement matches it again) must not be sent
    const stubborn = new ErrorScrubber([{ kind: 'loop', regex: '(secret)', replace: 'secret' }]);
    expect(stubborn.event(eventWith('a secret'))).toBeNull();
  });

  it('cuts stack paths to the app or node_modules part', () => {
    const frames = framesOf(
      [
        // test-quality: synthetic the same made-up EGN-shaped digits as above
        'Error: Testina Syntheva 7501010010',
        '    at save (C:\\Users\\someone\\repo\\apps\\bff\\src\\services\\finish.ts:10:5)',
        '    at /home/someone/repo/node_modules/fastify/lib/route.js:20:7',
      ].join('\n'),
    );
    expect(frames.map((f) => f.filename)).toEqual([
      'node_modules/fastify/lib/route.js',
      'src/services/finish.ts',
    ]);
    expect(frames[1]!.function).toBe('save');
    expect(JSON.stringify(frames)).not.toContain('Syntheva');
  });
});

describe('nothing is sent unless the DSN is set and the flag is on (OP01)', () => {
  it('builds the no-op reporter without a DSN or with a malformed one', async () => {
    const { calls, fetchImpl } = recordingFetch();
    for (const dsn of ['', '   ', 'not a url', 'https://glitchtip.svc/7', 'ftp://k@host/7']) {
      const reporter = buildErrorReporter(config({ ERROR_TRACKING_DSN: dsn }), {
        enabled: async () => true,
        log: () => undefined,
        fetchImpl,
      });
      expect(reporter).toBe(NO_ERROR_REPORTER);
      await reporter.report(new Error(leakyMessage()), { kind: 'unhandled' });
    }
    expect(calls).toHaveLength(0);
    expect(loadConfig({}).ERROR_TRACKING_DSN).toBe('');
  });

  it('sends nothing while ops.error_reporting is off', async () => {
    const { calls, fetchImpl } = recordingFetch();
    const { reporter } = reporterWith(false, fetchImpl);
    await reporter.report(new Error('boom'), { kind: 'unhandled' });
    expect(calls).toHaveLength(0);
  });

  it('caps the reports per minute', async () => {
    const { calls, fetchImpl } = recordingFetch();
    const { reporter, drops } = reporterWith(true, fetchImpl, {
      ERROR_TRACKING_MAX_PER_MINUTE: '2',
    });
    for (let i = 0; i < 4; i += 1) await reporter.report(new Error('boom'), { kind: 'unhandled' });
    expect(calls).toHaveLength(2);
    expect(drops).toEqual(['rate', 'rate']);
  });

  it('parses DSNs with a path prefix and a port', () => {
    const dsn = parseDsn('http://k1@errors.local:8000/sub/42');
    expect(dsn).toEqual({ base: 'http://errors.local:8000/sub', publicKey: 'k1', projectId: '42' });
    expect(storeUrl(dsn!)).toBe('http://errors.local:8000/sub/api/42/store/');
  });
});

let app: FastifyInstance | undefined;

/** A minimal app with three test routes: an unexpected error, a refused request (422) and a JSON echo. */
async function appWith(reporter: ErrorReporter) {
  app = await buildApp({
    config: config(),
    store: new MemorySessionStore(() => FIXED_NOW_MS),
    oidc: {} as OidcClient,
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
    errorReporter: reporter,
  });
  app.get('/test/boom/:id', async () => {
    throw new Error(leakyMessage());
  });
  app.get('/test/teapot', async () => {
    throw Object.assign(new Error('refused'), { statusCode: 422 });
  });
  app.post('/test/echo', async (req) => req.body);
  return app;
}

class Recorder implements ErrorReporter {
  seen: { route?: string | undefined; method?: string | undefined; kind: string }[] = [];
  async report(_error: unknown, context: { kind: string; route?: string; method?: string }) {
    this.seen.push({ kind: context.kind, route: context.route, method: context.method });
  }
}

describe('the error handler reports 500s only, and reporting never changes a response (OP01)', () => {
  afterEach(async () => app?.close());

  it('reports an unexpected error with the route template, never the URL', async () => {
    const recorder = new Recorder();
    await appWith(recorder);
    const res = await app!.inject({ method: 'GET', url: `/test/boom/${EGN}?email=${EMAIL}` });
    expect(res.statusCode).toBe(500);
    expect(res.json().code).toBe('internal_error');
    expect(recorder.seen).toEqual([{ kind: 'request', route: '/test/boom/:id', method: 'GET' }]);
  });

  it('does not report 4xx: a refused request, malformed JSON or an unknown route', async () => {
    const recorder = new Recorder();
    await appWith(recorder);
    expect((await app!.inject({ method: 'GET', url: '/test/teapot' })).statusCode).toBe(422);
    const malformed = await app!.inject({
      method: 'POST',
      url: '/test/echo',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:8082' },
      payload: '{not json',
    });
    expect(malformed.statusCode).toBeGreaterThanOrEqual(400);
    expect(malformed.statusCode).toBeLessThan(500);
    expect((await app!.inject({ method: 'GET', url: '/nowhere' })).statusCode).toBe(404);
    expect(recorder.seen).toEqual([]);
  });

  it('answers the same when the reporter throws, rejects, or GlitchTip is down or slow', async () => {
    const throwing: ErrorReporter = {
      report: () => {
        throw new Error('reporter broke');
      },
    };
    const rejecting: ErrorReporter = { report: () => Promise.reject(new Error('nope')) };
    const down = reporterWith(
      true,
      recordingFetch(() => Promise.reject(new TypeError('fetch failed'))).fetchImpl,
    ).reporter;
    const failing = reporterWith(
      true,
      recordingFetch(async () => new Response('', { status: 500 })).fetchImpl,
    ).reporter;
    const never = reporterWith(
      true,
      recordingFetch(() => new Promise<Response>(() => undefined)).fetchImpl,
    ).reporter;
    for (const reporter of [throwing, rejecting, down, failing, never]) {
      await appWith(reporter);
      const res = await app!.inject({ method: 'GET', url: '/test/boom/1' });
      expect(res.statusCode).toBe(500);
      expect(res.json().code).toBe('internal_error');
      await app!.close();
    }
    await appWith(NO_ERROR_REPORTER);
  });

  it('drops a report on timeout, network error or non-2xx and resolves false', async () => {
    const dsn = parseDsn(DSN)!;
    const slow = new HttpStoreSender(dsn, {
      timeoutMs: 20,
      fetchImpl: ((_u: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        )) as typeof fetch,
    });
    expect(await slow.send(eventWith('x'))).toBe(false);
    const down = new HttpStoreSender(dsn, {
      timeoutMs: 100,
      fetchImpl: recordingFetch(() => Promise.reject(new Error('refused'))).fetchImpl,
    });
    expect(await down.send(eventWith('x'))).toBe(false);
    const refused = new HttpStoreSender(dsn, {
      timeoutMs: 100,
      fetchImpl: recordingFetch(async () => new Response('', { status: 403 })).fetchImpl,
    });
    expect(await refused.send(eventWith('x'))).toBe(false);
  });

  it('logs only the reason of a drop, never the content', async () => {
    const lines: string[] = [];
    const reporter = new ScrubbingErrorReporter(
      { environment: 'test', release: 'r', service: 'bff', maxPerMinute: 10 },
      {
        sender: { send: async () => false },
        scrubber: new ErrorScrubber(loadPatterns()),
        enabled: async () => true,
        log: (entry) => lines.push(JSON.stringify(entry)),
      },
    );
    await reporter.report(new Error(leakyMessage()), { kind: 'unhandled' });
    expect(lines).toEqual([JSON.stringify({ msg: 'error report dropped', reason: 'send' })]);
  });
});

function eventWith(value: string): ErrorEvent {
  return {
    event_id: '0'.repeat(32),
    timestamp: 1,
    platform: 'node',
    level: 'error',
    logger: 'bff',
    environment: 'test',
    release: 'r',
    tags: {},
    exception: { values: [{ type: 'Error', value }] },
    extra: {},
    sdk: { name: 'taxfiller.bff', version: '1' },
  };
}
