import * as SplashScreen from 'expo-splash-screen';

/**
 * R09: the native splash stays up until the fonts are ready, so the person never sees the
 * blank frame the root layout renders (null) while they load. Called at module load, before
 * the first render; on the web there is no native splash and the call does nothing.
 * A failure here must never stop the app from starting.
 */
export function holdSplash(): void {
  SplashScreen.preventAutoHideAsync().catch(() => undefined);
}

/** Hides the splash once the first real screen can be drawn. */
export function releaseSplash(): void {
  SplashScreen.hideAsync().catch(() => undefined);
}
