import { Platform } from 'react-native';
import type { ColorScheme } from '../theme/tokens';

const META_NAME = 'color-scheme';

/**
 * Tells the browser which scheme the page is drawn in, so its own parts follow: scrollbars, form
 * controls, the canvas behind the app and the address-bar colour on a phone. Does nothing on a phone app.
 */
export function applyColorScheme(scheme: ColorScheme, background: string): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.colorScheme = scheme;
  root.style.backgroundColor = background;
  setMeta(META_NAME, scheme);
  setMeta('theme-color', background);
}

function setMeta(name: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.name = name;
    document.head.appendChild(el);
  }
  el.content = content;
}
