import { Platform } from 'react-native';

/**
 * Tells the browser the language the page is written in (`<html lang>`), so a screen reader picks the right voice and
 * the browser the right hyphenation and quotes. Follows the person's chosen language (AF47). Does nothing on a phone app.
 */
export function applyDocumentLanguage(lang: string): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.documentElement.lang = lang;
}
