import {
  INITIAL_LOCK_STATE,
  type LockState,
  type SystemAppState,
  onAppState,
  onUnlocked,
} from './lockPolicy';

export interface AppLockControllerDeps {
  now: () => number;
  /** Read at each change, so the flag and the person's choice apply without a restart. */
  enabled: () => boolean;
}

/**
 * Holds the lock state and tells listeners when it changes (useSyncExternalStore shape). React-free so the timing can
 * be tested with a fake clock.
 */
export class AppLockController {
  private state: LockState = INITIAL_LOCK_STATE;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly deps: AppLockControllerDeps) {}

  getState = (): LockState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  appStateChanged(next: SystemAppState): void {
    this.set(onAppState(this.state, next, { now: this.deps.now(), enabled: this.deps.enabled() }));
  }

  unlocked(): void {
    this.set(onUnlocked(this.state));
  }

  /** Back to the start (sign-out): nothing stays locked or covered for the next person. */
  reset(): void {
    this.set(INITIAL_LOCK_STATE);
  }

  private set(next: LockState): void {
    if (
      next.covered === this.state.covered &&
      next.locked === this.state.locked &&
      next.backgroundedAt === this.state.backgroundedAt
    )
      return;
    this.state = next;
    this.listeners.forEach((l) => l());
  }
}
