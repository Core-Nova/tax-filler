import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { isAllowed } from '../../cookieConsent';
import { parseDsn } from '../model/dsn';
import type { ErrorKind } from '../model/event';
import { getRouteTemplate } from '../model/routeStore';
import {
  type ClientErrorReporter,
  NO_ERROR_REPORTER,
  ScrubbingClientReporter,
} from '../model/reporter';
import { ClientScrubber } from '../model/scrubber';
import {
  type ErrorUtilsLike,
  type WindowLike,
  attachNativeHandler,
  attachWebHandlers,
} from './globalHandlers';
import { FetchStoreSender } from './transport';

/** The public settings (`EXPO_PUBLIC_*` values are in the bundle: a DSN's key is public by design, never a secret). */
export interface ErrorTrackingEnv {
  dsn?: string | undefined;
  environment?: string | undefined;
}

function randomId(): string {
  let id = '';
  for (let i = 0; i < 32; i += 1) id += Math.floor(Math.random() * 16).toString(16);
  return id;
}

/**
 * The reporter for these settings. No DSN, or a malformed or secret one: the no-op reporter, so nothing is created and
 * no network call is ever made. With one, a report is sent only while the person's `analytics` consent is given
 * (assumption in ADR 0005: a diagnostics purpose does not exist yet; the flag `ops.error_reporting` is server side).
 */
export function buildClientReporter(
  env: ErrorTrackingEnv,
  deps: {
    fetchImpl?: typeof fetch;
    allowed?: () => boolean;
    now?: () => number;
  } = {},
): ClientErrorReporter {
  const dsn = parseDsn(env.dsn);
  if (!dsn) return NO_ERROR_REPORTER;
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
  return new ScrubbingClientReporter(
    {
      environment: env.environment?.trim() || 'production',
      release: Constants.expoConfig?.version ?? '0.0.0',
      platform,
    },
    {
      sender: new FetchStoreSender(dsn, deps.fetchImpl),
      scrubber: new ClientScrubber(),
      allowed: deps.allowed ?? (() => isAllowed('analytics')),
      route: getRouteTemplate,
      now: deps.now ?? Date.now,
      newId: randomId,
    },
  );
}

let active: ClientErrorReporter = NO_ERROR_REPORTER;
let installed = false;

/** Reports an unexpected error through the installed reporter (a no-op until installed, and without a DSN). */
export function reportUnexpectedError(error: unknown, kind: ErrorKind): void {
  active.report(error, kind);
}

/** Installs the reporter and the global handlers once; without a DSN nothing is created or attached. */
export function installErrorReporting(): void {
  if (installed) return;
  installed = true;
  // Expo inlines only direct `process.env.EXPO_PUBLIC_*` reads
  active = buildClientReporter({
    dsn: process.env.EXPO_PUBLIC_ERROR_TRACKING_DSN,
    environment: process.env.EXPO_PUBLIC_ERROR_TRACKING_ENVIRONMENT,
  });
  if (active === NO_ERROR_REPORTER) return;
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') attachWebHandlers(active, window as WindowLike);
    } else {
      const utils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
      if (utils) attachNativeHandler(active, utils);
    }
  } catch {
    // no handler is better than a failing start
  }
}
