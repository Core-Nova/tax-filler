/**
 * OP01: the error report the app may send to GlitchTip (Sentry's `store` event format, a deliberately small subset,
 * the same as the BFF's). Only these fields ever leave the device. There is no `request`, `user`, `contexts`,
 * `breadcrumbs`, `modules`, `server_name`, no local variables, no source lines and no component stack: the event is
 * built field by field, never copied from the error.
 */
export type ErrorKind = 'render' | 'unhandled' | 'rejection' | 'global';
export type ClientPlatform = 'web' | 'ios' | 'android';

export interface ErrorFrame {
  /** Base name of the bundle file, never a URL or a path. */
  filename: string;
  function: string;
  lineno?: number;
  colno?: number;
  in_app: boolean;
}

export interface ClientErrorEvent {
  event_id: string;
  /** Seconds since the epoch. */
  timestamp: number;
  platform: 'javascript';
  level: 'error' | 'fatal';
  logger: 'client';
  environment: string;
  /** The app version. */
  release: string;
  /** `platform` (web, ios, android), `kind` and the route TEMPLATE; nothing else. */
  tags: Record<string, string>;
  exception: {
    values: { type: string; value: string; stacktrace?: { frames: ErrorFrame[] } }[];
  };
  sdk: { name: string; version: string };
}

export interface EventSettings {
  environment: string;
  release: string;
  platform: ClientPlatform;
}

const MAX_FRAMES = 30;
// V8 / Hermes: "at fn (file:1:2)" or "at file:1:2"; Safari / Firefox: "fn@file:1:2"
const AT_FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/;
const AT_SIGN_FRAME = /^\s*([^@\s]*)@(.+?):(\d+):(\d+)$/;
const SAFE_FUNCTION = /^[\w$.<>[\] ]{1,100}$/;
const SAFE_NAME = /^[A-Za-z][\w$]{0,60}$/;

/** The base name of a script location: no origin, path, query or fragment (they can carry ids and tokens). */
export function baseName(raw: string): string {
  const noQuery = (raw.split(/[?#]/)[0] ?? '').replace(/\\/g, '/');
  return noQuery.slice(noQuery.lastIndexOf('/') + 1) || 'unknown';
}

/** The frames of a JavaScript stack, oldest first (Sentry's order); the message lines of the stack are not read. */
export function framesOf(stack: string | undefined): ErrorFrame[] {
  const frames: ErrorFrame[] = [];
  for (const line of (stack ?? '').split('\n')) {
    const m = AT_FRAME.exec(line) ?? AT_SIGN_FRAME.exec(line);
    if (!m?.[2]) continue;
    const fn = m[1] && SAFE_FUNCTION.test(m[1]) ? m[1] : '?';
    frames.push({
      filename: baseName(m[2]),
      function: fn,
      lineno: Number(m[3]),
      colno: Number(m[4]),
      in_app: true,
    });
  }
  return frames.slice(0, MAX_FRAMES).reverse();
}

/** Where the error was seen. */
export interface ErrorSite {
  kind: ErrorKind;
  /** The route TEMPLATE of the screen in front. */
  route: string | undefined;
}

/** Builds the event from the error and where it was seen; the message is scrubbed later, as a whole event. */
export function buildEvent(
  error: unknown,
  site: ErrorSite,
  settings: EventSettings,
  stamp: { nowMs: number; eventId: string },
): ClientErrorEvent {
  const { kind, route } = site;
  const err = error instanceof Error ? error : new Error('non-error value thrown');
  const frames = framesOf(err.stack);
  const tags: Record<string, string> = { platform: settings.platform, kind };
  if (route) tags.route = route;
  return {
    event_id: stamp.eventId,
    timestamp: Math.floor(stamp.nowMs) / 1000,
    platform: 'javascript',
    level: kind === 'unhandled' || kind === 'global' ? 'fatal' : 'error',
    logger: 'client',
    environment: settings.environment,
    release: settings.release,
    tags,
    exception: {
      values: [
        {
          type: SAFE_NAME.test(err.name) ? err.name : 'Error',
          value: typeof err.message === 'string' ? err.message : '',
          ...(frames.length ? { stacktrace: { frames } } : {}),
        },
      ],
    },
    sdk: { name: 'taxfiller.client', version: '1' },
  };
}
