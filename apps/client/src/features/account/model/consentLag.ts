import { ApiError } from '../../../api/client';
import { HEALTH_CONSENT_REQUIRED } from './healthConsent';

/**
 * V39: filing learns of a consent through an event, a second or two after identity recorded it. A health save sent in
 * that gap is refused with `health_consent_required` although the person has agreed; it is repeated this many times,
 * this many milliseconds apart, before the refusal is shown.
 */
export const CONSENT_LAG = { tries: 4, delayMs: 750 } as const;

export interface ConsentLagDeps {
  /** True when identity says the consent is given (read fresh, not from the cache). */
  isGiven: () => Promise<boolean>;
  /** Resolves after the delay, or at once when the screen is gone. */
  wait: (ms: number) => Promise<void>;
  /** True once the screen is gone: no more tries. */
  cancelled: () => boolean;
  tries?: number;
  delayMs?: number;
}

function isRefusal(e: unknown): boolean {
  return e instanceof ApiError && e.code === HEALTH_CONSENT_REQUIRED;
}

/**
 * Runs a health save. When filing refuses it for the missing consent and identity says the consent is given, the same
 * save is repeated (bounded); when identity says it is not given, or the tries run out, the refusal is thrown as it is
 * so the consent step opens or the error shows, as before.
 */
export async function retryWhileConsentLags<T>(
  run: () => Promise<T>,
  deps: ConsentLagDeps,
): Promise<T> {
  const tries = deps.tries ?? CONSENT_LAG.tries;
  const delayMs = deps.delayMs ?? CONSENT_LAG.delayMs;
  let refusal: unknown;
  try {
    return await run();
  } catch (e) {
    if (!isRefusal(e) || !(await deps.isGiven())) throw e;
    refusal = e;
  }
  for (let i = 0; i < tries && !deps.cancelled(); i += 1) {
    await deps.wait(delayMs);
    if (deps.cancelled()) break;
    try {
      return await run();
    } catch (e) {
      if (!isRefusal(e)) throw e;
      refusal = e;
    }
  }
  throw refusal;
}
