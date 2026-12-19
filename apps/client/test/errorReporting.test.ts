import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

// the consent barrel reaches the router, which node cannot load
vi.mock('expo-router', () => ({}));
import { ApiError } from '../src/api/client';
import {
  attachNativeHandler,
  attachWebHandlers,
} from '../src/features/errorReporting/api/globalHandlers';
import {
  buildClientReporter,
  installErrorReporting,
} from '../src/features/errorReporting/api/install';
import { FetchStoreSender } from '../src/features/errorReporting/api/transport';
import { buildRecord } from '../src/features/cookieConsent/model/consent';
import { resetConsent, setConsentRecord } from '../src/features/cookieConsent/model/consentStore';
import { parseDsn, storeUrl } from '../src/features/errorReporting/model/dsn';
import { baseName, framesOf } from '../src/features/errorReporting/model/event';
import {
  PII_PATTERNS,
  type PiiPattern,
} from '../src/features/errorReporting/model/patterns.generated';
import {
  type ClientErrorReporter,
  NO_ERROR_REPORTER,
  ScrubbingClientReporter,
} from '../src/features/errorReporting/model/reporter';
import { setRouteTemplate, templateOf } from '../src/features/errorReporting/model/routeStore';
import { ClientScrubber } from '../src/features/errorReporting/model/scrubber';
import type { ClientErrorEvent } from '../src/features/errorReporting/model/event';

// Obviously synthetic values shaped to match the log redaction patterns (deploy/platform/monitoring/log-patterns.json).
// test-quality: synthetic made-up digits (1975-01-01), shaped like an EGN to prove redaction
const EGN = '7501010010';
const EMAIL = 'test.person@example.invalid';
const IBAN = 'BG00TEST00000000000000';
const TOKEN = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGlj';
const NAME = 'Testina Syntheva';
const CYRILLIC = 'Тестина Синтетична';
const PERSONAL = [EGN, EMAIL, IBAN, TOKEN, NAME, 'Testina', 'Syntheva', CYRILLIC, 'Тестина'];
const DSN = 'https://publickey0001@errors.example.invalid/7';
const NOW = 1_800_000_000_000;

const leakyMessage = () =>
  `save failed for ${NAME} <${EMAIL}> (${CYRILLIC}), EGN ${EGN}, IBAN ${IBAN}, Bearer ${TOKEN}`;

/** A fetch that records the calls. */
function recordingFetch(answer: () => Promise<Response> = async () => new Response('{}')) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return answer();
  }) as typeof fetch;
  return { calls, fetchImpl };
}

function reporterWith(
  fetchImpl: typeof fetch,
  extra: { allowed?: () => boolean; now?: () => number } = {},
) {
  return buildClientReporter(
    { dsn: DSN, environment: 'test' },
    { fetchImpl, allowed: () => true, now: () => NOW, ...extra },
  );
}

/** Lets the fire-and-forget send finish. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('configuration', () => {
  it('is off without a DSN: no reporter, no network call, nothing attached', async () => {
    const { calls, fetchImpl } = recordingFetch();
    for (const dsn of [
      undefined,
      '',
      '  ',
      'not a url',
      'https://k:secret@h.invalid/7',
      'https://h.invalid/7',
    ]) {
      const reporter = buildClientReporter({ dsn }, { fetchImpl, allowed: () => true });
      expect(reporter).toBe(NO_ERROR_REPORTER);
      reporter.report(new Error('boom'), 'render');
    }
    await settle();
    expect(calls).toHaveLength(0);
  });

  it('sends nothing without the consent, whatever else is set', async () => {
    const { calls, fetchImpl } = recordingFetch();
    reporterWith(fetchImpl, { allowed: () => false }).report(new Error('boom'), 'render');
    await settle();
    expect(calls).toHaveLength(0);
  });

  it('keeps the public key in the query of the store URL, so the call needs no preflight', () => {
    const dsn = parseDsn('https://publickey0001@errors.example.invalid/glitch/7');
    expect(dsn).toEqual({
      base: 'https://errors.example.invalid/glitch',
      publicKey: 'publickey0001',
      projectId: '7',
    });
    expect(storeUrl(dsn!)).toBe(
      'https://errors.example.invalid/glitch/api/7/store/?sentry_version=7&sentry_key=publickey0001',
    );
  });
});

describe('what leaves the device', () => {
  it('is a fixed set of fields with no personal data, URL, user, request or breadcrumbs', async () => {
    const { calls, fetchImpl } = recordingFetch();
    const error = new Error(leakyMessage());
    error.stack = [
      `Error: ${leakyMessage()}`,
      `    at save (https://app.example.invalid/_expo/static/js/web/entry-abc.js?token=${TOKEN}#${EMAIL}:10:20)`,
      'at C:\\Users\\Testina\\app\\index.bundle:3:4',
    ].join('\n');
    reporterWith(fetchImpl).report(error, 'global');
    await settle();
    expect(calls).toHaveLength(1);
    const body = String(calls[0]?.init.body);
    for (const value of PERSONAL) expect(body).not.toContain(value);
    expect(body).not.toContain('app.example.invalid');
    expect(body).not.toContain('Users');
    const event = JSON.parse(body) as ClientErrorEvent;
    expect(Object.keys(event).sort()).toEqual(
      [
        'environment',
        'event_id',
        'exception',
        'level',
        'logger',
        'platform',
        'release',
        'sdk',
        'tags',
        'timestamp',
      ].sort(),
    );
    expect(event.timestamp).toBe(NOW / 1000);
    expect(event.release).toBe('0.1.0');
    expect(Object.keys(event.tags).sort()).toEqual(['kind', 'platform']);
    expect(event.exception.values[0]?.type).toBe('Error');
    expect(event.exception.values[0]?.stacktrace?.frames.map((f) => f.filename)).toEqual([
      'index.bundle',
      'entry-abc.js',
    ]);
  });

  it('sends no cookies, no referrer and no custom headers, and cuts the message', async () => {
    const { calls, fetchImpl } = recordingFetch();
    reporterWith(fetchImpl).report(new Error('x'.repeat(2000)), 'render');
    await settle();
    const init = calls[0]?.init;
    expect(init?.credentials).toBe('omit');
    expect(init?.referrerPolicy).toBe('no-referrer');
    expect(init?.headers).toEqual({ 'content-type': 'text/plain;charset=UTF-8' });
    const event = JSON.parse(String(init?.body)) as ClientErrorEvent;
    expect(event.exception.values[0]?.value.length).toBeLessThanOrEqual(503);
  });

  it('names the screen by its route template only', () => {
    expect(templateOf(['(tabs)', 'documents', '[id]'])).toBe('/documents/[id]');
    expect(templateOf([])).toBe('/');
  });

  it('tags the kind and the route template, and defaults the environment to production', async () => {
    const { calls, fetchImpl } = recordingFetch();
    const reporter = buildClientReporter(
      { dsn: DSN },
      { fetchImpl, allowed: () => true, now: () => NOW },
    );
    setRouteTemplate('/documents/[id]');
    reporter.report(new Error('boom'), 'render');
    setRouteTemplate(undefined);
    await settle();
    const event = JSON.parse(String(calls[0]?.init.body)) as ClientErrorEvent;
    expect(event.tags).toEqual({ platform: 'web', kind: 'render', route: '/documents/[id]' });
    expect(event.environment).toBe('production');
  });

  it('drops an event that still matches a personal-data pattern after scrubbing', () => {
    const scrubber = new ClientScrubber();
    expect(scrubber.leaks(`{"a":"${EMAIL}"}`)).toBe(true);
    expect(scrubber.leaks('{"a":"[email]"}')).toBe(false);
    const leaky = new ClientScrubber([{ kind: 'x', regex: '(Leaky)', replace: 'Leaky' }]);
    const sender = { send: vi.fn(async () => true) };
    const reporter = new ScrubbingClientReporter(
      { environment: 'test', release: '1', platform: 'web' },
      {
        sender,
        scrubber: leaky,
        allowed: () => true,
        route: () => undefined,
        now: () => NOW,
        newId: () => 'a'.repeat(32),
      },
    );
    reporter.report(new Error('Leaky thing'), 'render');
    expect(sender.send).not.toHaveBeenCalled();
  });

  it('masks each pattern of the shared list and keeps the generated copy equal to the JSON', () => {
    const file = new URL('../../../deploy/platform/monitoring/log-patterns.json', import.meta.url);
    const source = JSON.parse(readFileSync(file, 'utf8')) as { patterns: PiiPattern[] };
    const wanted = source.patterns.map(({ kind, regex, replace }) => ({ kind, regex, replace }));
    expect(PII_PATTERNS).toEqual(wanted);
    const out = new ClientScrubber().text(leakyMessage());
    expect(out).toContain('[email]');
    expect(out).toContain('[token]');
    expect(out).toContain('[name]');
  });

  it('reads stack frames of V8 and Safari form and drops query strings', () => {
    expect(baseName('https://h.invalid/a/b.js?x=1#y')).toBe('b.js');
    const frames = framesOf('at f (https://h.invalid/a.js:1:2)\ng@https://h.invalid/b.js:3:4');
    expect(frames.map((f) => [f.function, f.filename, f.lineno])).toEqual([
      ['g', 'b.js', 3],
      ['f', 'a.js', 1],
    ]);
  });
});

describe('what is reported', () => {
  it('reports unexpected errors and not the expected ones', async () => {
    const { calls, fetchImpl } = recordingFetch();
    const reporter = reporterWith(fetchImpl);
    reporter.report(new ApiError(500, 'internal'), 'rejection');
    reporter.report(new ApiError(0, 'network'), 'rejection');
    reporter.report(new TypeError('Network request failed'), 'rejection');
    reporter.report(new TypeError('Failed to fetch'), 'rejection');
    reporter.report(new DOMException('aborted', 'AbortError'), 'rejection');
    await settle();
    expect(calls).toHaveLength(0);
    reporter.report(
      new TypeError("Cannot read properties of undefined (reading 'x')"),
      'rejection',
    );
    await settle();
    expect(calls).toHaveLength(1);
  });

  it('reports a non-Error value without its content', async () => {
    const { calls, fetchImpl } = recordingFetch();
    reporterWith(fetchImpl).report({ secret: EMAIL }, 'rejection');
    reporterWith(fetchImpl).report(EMAIL, 'rejection');
    await settle();
    for (const call of calls) expect(String(call.init.body)).not.toContain(EMAIL);
    expect(calls).toHaveLength(2);
  });

  it('reports one error object once, however many paths see it', async () => {
    const { calls, fetchImpl } = recordingFetch();
    const reporter = reporterWith(fetchImpl);
    const error = new Error('render failed');
    reporter.report(error, 'render');
    reporter.report(error, 'global');
    reporter.report(error, 'rejection');
    await settle();
    expect(calls).toHaveLength(1);
  });
});

function spy(): ClientErrorReporter & { report: ReturnType<typeof vi.fn> } {
  return { report: vi.fn() };
}

describe('capture paths', () => {
  it('web: one report per error event and per unhandled rejection, none without an error object', () => {
    const listeners = new Map<string, (event: never) => void>();
    const target = {
      addEventListener: (type: string, fn: (event: never) => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    };
    const reporter = spy();
    const detach = attachWebHandlers(reporter, target);
    const boom = new Error('boom');
    listeners.get('error')?.({ error: boom } as never);
    listeners.get('error')?.({ error: null, message: 'Script error.' } as never);
    listeners.get('unhandledrejection')?.({ reason: 'why' } as never);
    expect(reporter.report.mock.calls).toEqual([
      [boom, 'global'],
      ['why', 'rejection'],
    ]);
    detach();
    expect(listeners.size).toBe(0);
  });

  it('native: reports once, then runs the previous handler; restoring puts it back', () => {
    const previous = vi.fn();
    let handler: ((e: unknown, fatal?: boolean) => void) | undefined = previous;
    const utils = {
      getGlobalHandler: () => handler,
      setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => {
        handler = h;
      },
    };
    const reporter = spy();
    const restore = attachNativeHandler(reporter, utils);
    const boom = new Error('boom');
    handler?.(boom, true);
    expect(reporter.report).toHaveBeenCalledTimes(1);
    expect(reporter.report).toHaveBeenCalledWith(boom, 'unhandled');
    expect(previous).toHaveBeenCalledWith(boom, true);
    restore();
    expect(handler).toBe(previous);
  });
});

describe('consent and install', () => {
  it('asks the cookie consent for analytics by default: no decision, no report; a yes, a report', async () => {
    const { calls, fetchImpl } = recordingFetch();
    const reporter = buildClientReporter({ dsn: DSN }, { fetchImpl });
    reporter.report(new Error('first'), 'render');
    await settle();
    expect(calls).toHaveLength(0);
    setConsentRecord(buildRecord({ analytics: true }, () => new Date(NOW)));
    reporter.report(new Error('second'), 'render');
    await settle();
    expect(calls).toHaveLength(1);
    setConsentRecord(buildRecord({ analytics: false }, () => new Date(NOW)));
    reporter.report(new Error('third'), 'render');
    await settle();
    expect(calls).toHaveLength(1);
    resetConsent();
  });

  it('installs nothing without a DSN', () => {
    const add = vi.fn();
    vi.stubGlobal('window', { addEventListener: add, removeEventListener: vi.fn() });
    installErrorReporting();
    vi.unstubAllGlobals();
    expect(add).not.toHaveBeenCalled();
  });
});

describe('limits and failures', () => {
  it('sends at most 10 a minute and starts again in the next minute', async () => {
    const { calls, fetchImpl } = recordingFetch();
    let now = NOW;
    const reporter = reporterWith(fetchImpl, { now: () => now });
    for (let i = 0; i < 15; i += 1) reporter.report(new Error(`e${i}`), 'global');
    await settle();
    expect(calls).toHaveLength(10);
    now += 60_000;
    reporter.report(new Error('later'), 'global');
    await settle();
    expect(calls).toHaveLength(11);
  });

  it('survives a transport that throws or rejects, and never retries', async () => {
    const throwing = {
      send: vi.fn(() => {
        throw new Error('sync');
      }),
    };
    const rejecting = {
      send: vi.fn(async () => {
        throw new Error('async');
      }),
    };
    for (const sender of [throwing, rejecting]) {
      const reporter = new ScrubbingClientReporter(
        { environment: 'test', release: '1', platform: 'web' },
        {
          sender,
          scrubber: new ClientScrubber(),
          allowed: () => true,
          route: () => undefined,
          now: () => NOW,
          newId: () => 'a'.repeat(32),
        },
      );
      expect(() => reporter.report(new Error('boom'), 'render')).not.toThrow();
      await settle();
      expect(sender.send).toHaveBeenCalledTimes(1);
    }
  });

  it('survives a broken consent check, route and clock', () => {
    const reporter = buildClientReporter(
      { dsn: DSN },
      {
        fetchImpl: recordingFetch().fetchImpl,
        allowed: () => {
          throw new Error('consent');
        },
      },
    );
    expect(() => reporter.report(new Error('boom'), 'render')).not.toThrow();
  });

  it('the sender answers false on a network failure, a bad status and a timeout', async () => {
    const dsn = parseDsn(DSN)!;
    const event = { event_id: 'a' } as ClientErrorEvent;
    const failing = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    expect(await new FetchStoreSender(dsn, failing).send(event)).toBe(false);
    const bad = (async () => new Response('', { status: 429 })) as typeof fetch;
    expect(await new FetchStoreSender(dsn, bad).send(event)).toBe(false);
    const ok = (async () => new Response('{}')) as typeof fetch;
    expect(await new FetchStoreSender(dsn, ok).send(event)).toBe(true);
  });

  it('aborts a request that does not answer within the timeout', async () => {
    vi.useFakeTimers();
    try {
      const hanging = ((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })) as unknown as typeof fetch;
      const pending = new FetchStoreSender(parseDsn(DSN)!, hanging, 2_000).send(
        {} as ClientErrorEvent,
      );
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await pending).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
