import { Platform } from 'react-native';

const STYLE_ID = 'tf-focus-ring';

/** Fields one types in: as wide as what scrolls them, so a ring outside their border would lose its sides. */
const FIELDS = ':is(input:not([type=checkbox], [type=radio]), textarea):focus-visible';

/** The rule: a clear ring on whatever has keyboard focus, in the brand colour of the theme; inside the border of a field. */
export function focusRingCss(color: string): string {
  return `:focus-visible { outline: 3px solid ${color} !important; outline-offset: 2px !important; }
${FIELDS} { outline-offset: -3px !important; }`;
}

/**
 * Makes the keyboard focus ring visible on the web (react-native-web hides the browser's own on
 * some controls). Writes one style element and updates it when the theme changes; does nothing on
 * a phone.
 */
export function applyFocusRing(color: string): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  let el = document.getElementById(STYLE_ID);
  if (!el) {
    el = document.createElement('style');
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = focusRingCss(color);
}
