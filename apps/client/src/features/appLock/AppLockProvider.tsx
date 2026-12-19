import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';
import { usePlatform } from '../../platform';
import { useAuth, useI18n } from '../../providers';
import { useFlag } from '../flags/useFlag';
import { AppLockController } from './model/appLockController';
import type { LockState } from './model/lockPolicy';
import { loadLockPreference, saveLockPreference } from './model/lockPreference';
import { AppLockOverlay } from './components/AppLockOverlay';

interface AppLock {
  /** The device can unlock with biometrics and the flag is on: the settings switch is shown. */
  offered: boolean;
  /** The person's choice. */
  on: boolean;
  setOn: (on: boolean) => void;
  /** Switches on after the biometric check succeeded; false when nothing is enrolled or the check failed. */
  enable: () => Promise<boolean>;
}

const AppLockContext = createContext<AppLock>({
  offered: false,
  on: false,
  setOn: () => undefined,
  enable: () => Promise.resolve(false),
});

/** The switch for the settings screen. */
export const useAppLock = () => useContext(AppLockContext);

/** Subscribes the controller to the system's app state while `watch` is true. */
function useWatchAppState(controller: AppLockController, watch: boolean): void {
  useEffect(() => {
    if (!watch) return undefined;
    const subscription = AppState.addEventListener('change', (next) =>
      controller.appStateChanged(next),
    );
    return () => subscription.remove();
  }, [controller, watch]);
}

/** The saved choice, loaded once, and the way to change it. */
function useLockPreference(): [boolean, (on: boolean) => void] {
  const { secureStorage } = usePlatform();
  const [on, setOnState] = useState(false);
  const store = useMemo(
    () => ({
      get: (key: string) => secureStorage.getItem(key),
      set: (key: string, value: string) => secureStorage.setItem(key, value),
      remove: (key: string) => secureStorage.removeItem(key),
    }),
    [secureStorage],
  );
  useEffect(() => {
    void loadLockPreference(store).then(setOnState);
  }, [store]);
  const setOn = useCallback(
    (next: boolean) => {
      setOnState(next);
      void saveLockPreference(store, next);
    },
    [store],
  );
  return [on, setOn];
}

/**
 * Covers the app while it is in the app switcher or the background, and locks it after a minute away when the person
 * chose biometric unlock (R02). Phones only: on the web neither capability exists and this renders just the children.
 * The children stay mounted under the cover, so nothing the person typed is lost.
 */
export function AppLockProvider({ children }: { children: ReactNode }) {
  const { biometrics, screenPrivacy } = usePlatform();
  const { state: auth } = useAuth();
  const biometricFlag = useFlag('security.biometric_unlock');
  const privacyFlag = useFlag('security.screen_privacy');
  const [preference, setOn] = useLockPreference();
  const signedIn = auth.status === 'signedIn';
  const offered = biometricFlag && biometrics.available;
  const lockEnabled = offered && preference && signedIn;
  const coverEnabled = privacyFlag && screenPrivacy.available && signedIn;

  const enabledRef = useRef(false);
  enabledRef.current = lockEnabled;
  const [controller] = useState(
    () => new AppLockController({ now: Date.now, enabled: () => enabledRef.current }),
  );
  useWatchAppState(controller, lockEnabled || coverEnabled);
  useEffect(() => {
    if (!signedIn) controller.reset();
  }, [signedIn, controller]);

  const lock: LockState = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );
  const { t } = useI18n();
  const enable = useCallback(async () => {
    if (!(await biometrics.isEnrolled())) return false;
    const ok = await biometrics.authenticate(t('lock.reason'));
    if (ok) setOn(true);
    return ok;
  }, [biometrics, setOn, t]);
  const value = useMemo(
    () => ({ offered, on: preference, setOn, enable }),
    [offered, preference, setOn, enable],
  );
  return (
    <AppLockContext.Provider value={value}>
      {children}
      <AppLockOverlay
        covered={coverEnabled && lock.covered}
        locked={lockEnabled && lock.locked}
        onUnlocked={() => controller.unlocked()}
        onSignedOut={() => controller.reset()}
      />
    </AppLockContext.Provider>
  );
}
