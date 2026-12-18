import { useEffect } from 'react';
import { Platform } from 'react-native';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The elements inside `container` that Tab can reach, in document order, without the hidden ones. */
export function tabStops(container: Element): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.getAttribute('aria-hidden') !== 'true' && !el.hasAttribute('hidden'),
  );
}

/**
 * Where Tab (or Shift+Tab) must go so focus stays inside `container`: the first stop after the last, the last before the
 * first, and the first when focus is outside. Null when the browser's own move stays inside.
 */
export function trapTarget(
  container: Element,
  active: Element | null,
  backwards: boolean,
): HTMLElement | null {
  const stops = tabStops(container);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) return null;
  if (!active || !container.contains(active)) return backwards ? last : first;
  if (backwards && active === first) return last;
  if (!backwards && active === last) return first;
  return null;
}

/**
 * Keeps Tab inside the element `find` returns while `enabled` (web only). For a modal dialog that is not a `Modal`
 * (react-native-web's own `Modal` already traps focus): the palette (AF47).
 */
/** The keydown listener of `useFocusTrap`: on Tab, moves focus to where the trap says, else leaves the key alone. */
function trapListener(find: () => Element | null): (e: KeyboardEvent) => void {
  return (e) => {
    if (e.key !== 'Tab') return;
    const container = find();
    const target = container ? trapTarget(container, document.activeElement, e.shiftKey) : null;
    if (!target) return;
    e.preventDefault();
    target.focus();
  };
}

/**
 * Keeps Tab inside the element `find` returns while `enabled` (web only). For a modal dialog that is not a `Modal`
 * (react-native-web's own `Modal` already traps focus): the palette (AF47).
 */
export function useFocusTrap(find: () => Element | null, enabled: boolean): void {
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const listener = trapListener(find);
    document.addEventListener('keydown', listener, true);
    return () => document.removeEventListener('keydown', listener, true);
  }, [enabled, find]);
}
