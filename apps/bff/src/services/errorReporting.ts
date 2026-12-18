import { randomBytes } from 'node:crypto';
import type {
  ErrorContext,
  ErrorEvent,
  ErrorEventSender,
  ErrorFrame,
} from '../models/errorEvent.js';
import type { ErrorScrubber } from './errorScrubber.js';

/**
 * OP01: reports unexpected errors (the error handler's 500, a crash) to GlitchTip. Never 4xx, validation problems or
 * downstream outages (502/504, which the failing service reports itself). `report` never throws and never rejects:
 * a failure to report cannot change a response.
 */
export interface ErrorReporter {
  report(error: unknown, context: ErrorContext): Promise<void>;
}

/** The default: no DSN, nothing initialised, no network call. */
export const NO_ERROR_REPORTER: ErrorReporter = { report: async () => undefined };

export interface ReporterSettings {
  environment: string;
  release: string;
  service: string;
  /** Events allowed per minute; the rest are dropped (an error loop must not flood GlitchTip). */
  maxPerMinute: number;
}

export interface ReporterDeps {
  sender: ErrorEventSender;
  scrubber: ErrorScrubber;
  /** The flag `ops.error_reporting`, read through the flag client at every report. */
  enabled: () => Promise<boolean>;
  /** Counts what was dropped and why (never the content). */
  log: (entry: { msg: string; reason: string }) => void;
  now?: () => number;
}

const MAX_FRAMES = 30;
const FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/;
const SAFE_FUNCTION = /^[\w$.<>[\] ]{1,100}$/;

/** A file path cut to the part below `apps/bff/` or `node_modules/`, else its base name. */
export function relativeFile(raw: string): string {
  const path = raw.replace(/^file:\/\//, '').replace(/\\/g, '/');
  const nodeModules = path.lastIndexOf('node_modules/');
  if (nodeModules >= 0) return path.slice(nodeModules);
  const app = path.lastIndexOf('apps/bff/');
  if (app >= 0) return path.slice(app + 'apps/bff/'.length);
  return path.slice(path.lastIndexOf('/') + 1);
}

/** The frames of a V8 stack, oldest first (Sentry's order); the message lines of the stack are not read. */
export function framesOf(stack: string | undefined): ErrorFrame[] {
  const frames: ErrorFrame[] = [];
  for (const line of (stack ?? '').split('\n')) {
    const m = FRAME.exec(line);
    if (!m?.[2]) continue;
    const filename = relativeFile(m[2]);
    const fn = m[1] && SAFE_FUNCTION.test(m[1]) ? m[1] : '?';
    frames.push({
      filename,
      function: fn,
      lineno: Number(m[3]),
      colno: Number(m[4]),
      in_app: !filename.startsWith('node_modules/') && !filename.startsWith('node:'),
    });
  }
  return frames.slice(0, MAX_FRAMES).reverse();
}

/** Builds the event field by field from the error and its context; nothing else of the error is read. */
export function buildEvent(
  error: unknown,
  context: ErrorContext,
  settings: ReporterSettings,
  nowMs: number,
): ErrorEvent {
  const err = error instanceof Error ? error : new Error('non-error value thrown');
  const frames = framesOf(err.stack);
  const tags: Record<string, string> = { service: settings.service, kind: context.kind };
  if (context.route) tags.route = context.route;
  if (context.method) tags.method = context.method;
  if (context.requestId) tags.request_id = context.requestId;
  return {
    event_id: randomBytes(16).toString('hex'),
    timestamp: Math.floor(nowMs) / 1000,
    platform: 'node',
    level: context.kind === 'unhandled' ? 'fatal' : 'error',
    logger: settings.service,
    environment: settings.environment,
    release: settings.release,
    tags,
    exception: {
      values: [
        {
          type: err.name || 'Error',
          value: err.message,
          ...(frames.length ? { stacktrace: { frames } } : {}),
        },
      ],
    },
    extra: (context.extra ?? {}) as ErrorEvent['extra'],
    sdk: { name: 'taxfiller.bff', version: '1' },
  };
}

/** Flag check, rate cap, event, scrub (drop on failure), send (drop on failure). */
export class ScrubbingErrorReporter implements ErrorReporter {
  private windowStart = 0;
  private sentInWindow = 0;
  private readonly now: () => number;

  constructor(
    private readonly settings: ReporterSettings,
    private readonly deps: ReporterDeps,
  ) {
    this.now = deps.now ?? Date.now;
  }

  async report(error: unknown, context: ErrorContext): Promise<void> {
    try {
      if (!(await this.deps.enabled())) return;
      if (!this.withinRate()) return this.drop('rate');
      const event = this.deps.scrubber.event(buildEvent(error, context, this.settings, this.now()));
      if (!event) return this.drop('scrub');
      if (!(await this.deps.sender.send(event))) this.drop('send');
    } catch {
      this.drop('error');
    }
  }

  private withinRate(): boolean {
    const now = this.now();
    if (now - this.windowStart >= 60_000) {
      this.windowStart = now;
      this.sentInWindow = 0;
    }
    this.sentInWindow += 1;
    return this.sentInWindow <= this.settings.maxPerMinute;
  }

  private drop(reason: string): void {
    try {
      this.deps.log({ msg: 'error report dropped', reason });
    } catch {
      // a broken log sink must not escape either
    }
  }
}
