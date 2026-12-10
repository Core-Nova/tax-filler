import { ApiError } from '../../../api/client';

export type Outcome<T> = { ok: true; value: T } | { ok: false; code: string };

/** Runs one call; a failure comes back as the problem code to show, never a throw. */
export async function attempt<T>(call: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await call() };
  } catch (e) {
    return { ok: false, code: e instanceof ApiError ? e.code : 'generic' };
  }
}
