import type { ErrorKind } from '../model/event';
import type { ClientErrorReporter } from '../model/reporter';

/** The part of `window` the web handlers use. */
export interface WindowLike {
  addEventListener(type: string, listener: (event: never) => void): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
}

/** React Native's global error utility (`globalThis.ErrorUtils`). */
export interface ErrorUtilsLike {
  getGlobalHandler(): ((error: unknown, isFatal?: boolean) => void) | undefined;
  setGlobalHandler(handler: (error: unknown, isFatal?: boolean) => void): void;
}

type Listener = (event: never) => void;

/**
 * Web: `error` and `unhandledrejection` on the window. An `error` event without an error object (a cross-origin
 * "Script error.") carries nothing worth sending and is skipped. Returns the function that removes them.
 */
export function attachWebHandlers(reporter: ClientErrorReporter, target: WindowLike): () => void {
  const onError = webErrorListener(reporter);
  const onRejection = webRejectionListener(reporter);
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}

const webErrorListener =
  (reporter: ClientErrorReporter): Listener =>
  (event) => {
    const { error } = event as { error?: unknown };
    if (error) reporter.report(error, 'global');
  };

const webRejectionListener =
  (reporter: ClientErrorReporter): Listener =>
  (event) => {
    reporter.report((event as { reason?: unknown }).reason, 'rejection');
  };

/**
 * Native: wraps the global handler; the previous one (React Native's red box in development, the crash in release)
 * still runs after the report, so behaviour does not change. Returns the function that puts the previous one back.
 */
export function attachNativeHandler(
  reporter: ClientErrorReporter,
  utils: ErrorUtilsLike,
  kind: ErrorKind = 'unhandled',
): () => void {
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    reporter.report(error, kind);
    previous?.(error, isFatal);
  });
  return () => {
    if (previous) utils.setGlobalHandler(previous);
  };
}
