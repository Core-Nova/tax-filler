const running = new WeakMap<object, Promise<unknown>>();

/**
 * Runs the scans of one page one after the other. The automatic scan (base.ts) works in the background, so it can meet
 * one the spec asks for; axe refuses a second run on the same page, which failed the spec or silently lost the screen.
 */
export function oneAtATime<T>(page: object, scan: () => Promise<T>): Promise<T> {
  const before = running.get(page) ?? Promise.resolve();
  const result = before.then(scan);
  running.set(
    page,
    result.catch(() => undefined),
  );
  return result;
}

/** True when the page's address has the same scheme, host and port as `base`. */
export function isOnOrigin(url: string, base: string): boolean {
  return new URL(url).origin === new URL(base).origin;
}
