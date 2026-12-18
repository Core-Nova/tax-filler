/**
 * OP01: the error report the BFF may send to GlitchTip (Sentry's `store` event format, a deliberately small subset).
 *
 * Only these fields ever leave the process. There is no `request`, `user`, `contexts`, `breadcrumbs`, `modules` or
 * `server_name`, no local variables and no source lines: an event is built field by field, never copied from the error.
 */
export interface ErrorFrame {
  /** Path relative to `apps/bff/` or `node_modules/` (never an absolute path, which can hold a user's home folder). */
  filename: string;
  function: string;
  lineno?: number;
  colno?: number;
  in_app: boolean;
}

export interface ErrorException {
  /** The error's class name (`TypeError`). */
  type: string;
  /** The error message after scrubbing. */
  value: string;
  stacktrace?: { frames: ErrorFrame[] };
}

/** Scalar extras only: nested objects are never sent. */
export type ExtraValue = string | number | boolean;

export interface ErrorEvent {
  event_id: string;
  /** Seconds since the epoch. */
  timestamp: number;
  platform: 'node';
  level: 'error' | 'fatal';
  logger: string;
  environment: string;
  release: string;
  tags: Record<string, string>;
  exception: { values: ErrorException[] };
  extra: Record<string, ExtraValue>;
  sdk: { name: string; version: string };
}

/** Where an error was seen: a request the error handler turned into a 500, or a process-level failure. */
export interface ErrorContext {
  kind: 'request' | 'unhandled';
  /** The route template (`/api/v1/cases/:id`), never the raw URL. */
  route?: string;
  method?: string;
  requestId?: string;
  /** Extra scalar facts; scrubbed like the message. */
  extra?: Record<string, unknown>;
}

/** Sends one finished event; resolves false (never rejects) when it could not be delivered. */
export interface ErrorEventSender {
  send(event: ErrorEvent): Promise<boolean>;
}
