import type { Platform } from './clientInfo';

/** Where the app is updated: the store page on a phone, nothing on the web (the page is reloaded). */
export function storeUrl(
  platform: Platform,
  env: Record<string, string | undefined> = {},
): string | null {
  if (platform === 'web') return null;
  if (platform === 'ios') {
    return env['EXPO_PUBLIC_STORE_URL_IOS'] ?? 'https://apps.apple.com/search?term=Danak';
  }
  return (
    env['EXPO_PUBLIC_STORE_URL_ANDROID'] ??
    'https://play.google.com/store/apps/details?id=bg.taxfiller.client'
  );
}
