import { describe, expect, it } from 'vitest';
import { AppLockController } from '../src/features/appLock/model/appLockController';
import { AppLockOverlay } from '../src/features/appLock/components/AppLockOverlay';
import {
  INITIAL_LOCK_STATE,
  LOCK_AFTER_MS,
  canOfferBiometrics,
  onAppState,
} from '../src/features/appLock/model/lockPolicy';
import {
  LOCK_PREFERENCE_KEY,
  loadLockPreference,
  saveLockPreference,
} from '../src/features/appLock/model/lockPreference';
import { createMemoryStore } from '../src/platform/keyValueStore';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { createWebAdapters } from '../src/platform/web';
import { html } from './render';

const ON = { now: 0, enabled: true };

describe('lock policy (R02)', () => {
  it('covers when the app goes inactive or to the background, and uncovers when it returns', () => {
    const inactive = onAppState(INITIAL_LOCK_STATE, 'inactive', ON);
    expect(inactive).toMatchObject({ covered: true, locked: false, backgroundedAt: null });
    const background = onAppState(INITIAL_LOCK_STATE, 'background', ON);
    expect(background).toMatchObject({ covered: true, backgroundedAt: 0 });
    expect(onAppState(background, 'active', { ...ON, now: 1000 })).toEqual(INITIAL_LOCK_STATE);
  });

  it('does not lock after a short trip, and locks at the timeout', () => {
    const away = onAppState(INITIAL_LOCK_STATE, 'background', ON);
    const quick = onAppState(away, 'active', { ...ON, now: LOCK_AFTER_MS - 1 });
    expect(quick.locked).toBe(false);
    const slow = onAppState(away, 'active', { ...ON, now: LOCK_AFTER_MS });
    expect(slow).toMatchObject({ locked: true, covered: false });
  });

  it('never locks when unlocking is off', () => {
    const away = onAppState(INITIAL_LOCK_STATE, 'background', ON);
    expect(onAppState(away, 'active', { now: 10 * LOCK_AFTER_MS, enabled: false }).locked).toBe(
      false,
    );
  });

  it('keeps the first background time through inactive flickers and stays locked until unlocked', () => {
    let state = onAppState(INITIAL_LOCK_STATE, 'background', { ...ON, now: 5 });
    state = onAppState(state, 'inactive', { ...ON, now: 50_000 });
    expect(state.backgroundedAt).toBe(5);
    state = onAppState(state, 'active', { ...ON, now: 5 + LOCK_AFTER_MS });
    expect(state.locked).toBe(true);
    state = onAppState(state, 'inactive', { ...ON, now: 5 + LOCK_AFTER_MS + 1 });
    state = onAppState(state, 'active', { ...ON, now: 5 + LOCK_AFTER_MS + 2 });
    expect(state.locked).toBe(true);
  });

  it('offers biometrics only when present and enrolled', () => {
    expect(canOfferBiometrics(true, true)).toBe(true);
    expect(canOfferBiometrics(true, false)).toBe(false);
    expect(canOfferBiometrics(false, true)).toBe(false);
  });
});

describe('lock controller', () => {
  it('follows the app state with a fake clock and tells listeners once per change', () => {
    let now = 0;
    let enabled = true;
    const controller = new AppLockController({ now: () => now, enabled: () => enabled });
    let notified = 0;
    controller.subscribe(() => (notified += 1));
    controller.appStateChanged('background');
    controller.appStateChanged('background');
    expect(notified).toBe(1);
    now = LOCK_AFTER_MS + 1;
    controller.appStateChanged('active');
    expect(controller.getState().locked).toBe(true);
    controller.unlocked();
    expect(controller.getState().locked).toBe(false);
    enabled = false;
    controller.appStateChanged('background');
    now += 5 * LOCK_AFTER_MS;
    controller.appStateChanged('active');
    expect(controller.getState().locked).toBe(false);
  });

  it('forgets everything on reset (sign-out)', () => {
    const controller = new AppLockController({ now: () => 0, enabled: () => true });
    controller.appStateChanged('background');
    controller.reset();
    expect(controller.getState()).toEqual(INITIAL_LOCK_STATE);
  });
});

describe('preference', () => {
  it('is off until chosen, kept as a switch, and removed when turned off', async () => {
    const store = createMemoryStore();
    expect(await loadLockPreference(store)).toBe(false);
    await saveLockPreference(store, true);
    expect(await store.get(LOCK_PREFERENCE_KEY)).toBe('on');
    expect(await loadLockPreference(store)).toBe(true);
    await saveLockPreference(store, false);
    expect(await store.get(LOCK_PREFERENCE_KEY)).toBeNull();
  });
});

function shown(covered: boolean, locked: boolean): string {
  const platform = createFakePlatform();
  return html(
    <PlatformProvider adapters={platform}>
      <AppLockOverlay
        covered={covered}
        locked={locked}
        onUnlocked={() => undefined}
        onSignedOut={() => undefined}
      />
    </PlatformProvider>,
  );
}

describe('overlay', () => {
  it('shows nothing, the cover or the lock screen, never personal data', () => {
    expect(shown(false, false)).not.toContain('privacy-cover');
    const cover = shown(true, false);
    expect(cover).toContain('privacy-cover');
    expect(cover).toContain('Данък');
    const lock = shown(true, true);
    expect(lock).toContain('app-lock');
    expect(lock).toContain('lock-sign-in');
  });

  it('the web adapters have no screen privacy and no biometrics', () => {
    const web = createWebAdapters();
    expect(web.screenPrivacy.available).toBe(false);
    expect(web.biometrics.available).toBe(false);
  });
});
