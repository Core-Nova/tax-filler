/**
 * When the app covers itself and when it locks (R02). Pure: the clock and the system's app state come in as arguments.
 *
 * - Cover: the app is not the active one (`inactive` is what iOS reports in the app switcher, `background` is the
 *   home screen or another app). The cover shows no content, so the system's picture of the app shows nothing.
 * - Lock: the app was in the background for at least [LOCK_AFTER_MS] and unlocking is switched on. A short trip to
 *   another app, or the system's own sheets (permission prompt, the biometric prompt on iOS), do not lock.
 */
export const LOCK_AFTER_MS = 60_000;

export type SystemAppState = 'active' | 'inactive' | 'background' | 'unknown' | 'extension';

export interface LockState {
  /** Hide the content: the app is in the app switcher or in the background. */
  covered: boolean;
  /** Show the lock screen: the person has to unlock or sign in again. */
  locked: boolean;
  /** When the app went to the background (epoch ms); null while in front or only inactive. */
  backgroundedAt: number | null;
}

export const INITIAL_LOCK_STATE: LockState = {
  covered: false,
  locked: false,
  backgroundedAt: null,
};

export interface LockContext {
  now: number;
  /** Unlocking is on (flag, the person's choice, biometrics present). */
  enabled: boolean;
  timeoutMs?: number;
}

function leavingFront(state: LockState, next: SystemAppState, now: number): LockState {
  if (next === 'background') {
    return { ...state, covered: true, backgroundedAt: state.backgroundedAt ?? now };
  }
  return { ...state, covered: true };
}

function returningToFront(state: LockState, ctx: LockContext): LockState {
  const { backgroundedAt } = state;
  const away = backgroundedAt === null ? 0 : ctx.now - backgroundedAt;
  const lock =
    state.locked ||
    (ctx.enabled && backgroundedAt !== null && away >= (ctx.timeoutMs ?? LOCK_AFTER_MS));
  return { covered: false, locked: lock, backgroundedAt: null };
}

/** The state after the system reports its app state. */
export function onAppState(state: LockState, next: SystemAppState, ctx: LockContext): LockState {
  if (next === 'active') return returningToFront(state, ctx);
  if (next === 'inactive' || next === 'background') return leavingFront(state, next, ctx.now);
  return state;
}

/** The state after a successful unlock. */
export function onUnlocked(state: LockState): LockState {
  return { ...state, locked: false };
}

/** Whether the lock screen offers the biometric button: only while the device still has an enrolled finger, face or code. */
export function canOfferBiometrics(available: boolean, enrolled: boolean): boolean {
  return available && enrolled;
}
