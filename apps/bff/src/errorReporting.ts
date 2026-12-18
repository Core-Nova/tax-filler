import type { Config } from './config.js';
import { HttpStoreSender, parseDsn } from './clients/errorTracker.js';
import { ErrorScrubber, loadPatterns } from './services/errorScrubber.js';
import {
  type ErrorReporter,
  NO_ERROR_REPORTER,
  ScrubbingErrorReporter,
} from './services/errorReporting.js';

/** OP01: the flag that switches error reports on (off by default; flags/registry.yaml). */
export const ERROR_REPORTING_FLAG = 'ops.error_reporting';

export interface ErrorReportingWiring {
  /** The flag, read through the flag client at every report. */
  enabled: () => Promise<boolean>;
  log: (entry: { msg: string; reason: string }) => void;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

/**
 * The reporter the server runs. No DSN (the default), a malformed DSN or an unreadable pattern file: the no-op
 * reporter, so nothing is initialised and no network call is ever made. Otherwise reports are still sent only while
 * `ops.error_reporting` is on.
 */
export function buildErrorReporter(config: Config, wiring: ErrorReportingWiring): ErrorReporter {
  const dsn = parseDsn(config.ERROR_TRACKING_DSN);
  if (!dsn) {
    if (config.ERROR_TRACKING_DSN.trim()) wiring.log({ msg: 'error reporting off', reason: 'dsn' });
    return NO_ERROR_REPORTER;
  }
  let scrubber: ErrorScrubber;
  try {
    scrubber = new ErrorScrubber(loadPatterns(config.ERROR_TRACKING_PATTERNS_PATH));
  } catch {
    wiring.log({ msg: 'error reporting off', reason: 'patterns' });
    return NO_ERROR_REPORTER;
  }
  const env = wiring.env ?? process.env;
  return new ScrubbingErrorReporter(
    {
      environment: config.VERSION_ENVIRONMENT ?? config.FLAGS_ENVIRONMENT,
      release: env.TAXFILLER_COMMIT || 'unknown',
      service: 'bff',
      maxPerMinute: config.ERROR_TRACKING_MAX_PER_MINUTE,
    },
    {
      sender: new HttpStoreSender(dsn, {
        timeoutMs: config.ERROR_TRACKING_TIMEOUT_MS,
        ...(wiring.fetchImpl ? { fetchImpl: wiring.fetchImpl } : {}),
      }),
      scrubber,
      enabled: wiring.enabled,
      log: wiring.log,
    },
  );
}
