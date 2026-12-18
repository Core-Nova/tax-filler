/**
 * Keyboard shortcuts of the taxpayer flow on the web (R06): one hook, registered only on the web (a phone has no
 * `document`), ignored while typing in a field, except Escape and the Alt arrows, which never type a character.
 *
 *   Alt+Right   next (continue the question)       Alt+Left  back
 *   /  or  Ctrl+K  search, where a screen has one  ?         the shortcuts dialog
 *   Escape      close
 */
import { consume, isEditableTarget, useKeydown } from './keyboard';

export type ShortcutAction = 'next' | 'back' | 'search' | 'help' | 'close';
export type ShortcutHandlers = Partial<Record<ShortcutAction, () => void>>;

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>;

/** The action a key press stands for; `typing` is true when the focus is in a text field. */
export function shortcutOf(e: Keys, typing: boolean): ShortcutAction | null {
  if (e.key === 'Escape') return 'close';
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    if (e.key === 'ArrowRight') return 'next';
    if (e.key === 'ArrowLeft') return 'back';
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') return 'search';
  if (typing || e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.key === '/') return 'search';
  if (e.key === '?') return 'help';
  return null;
}

/**
 * Calls the handler of the pressed shortcut. A key with a handler is consumed (so Alt+Left does not also
 * take the browser back); Escape is passed on, so a sheet that closes itself still does.
 */
export function useShortcuts(handlers: ShortcutHandlers, enabled = true): void {
  useKeydown((e) => {
    const action = shortcutOf(e, isEditableTarget(e.target));
    const handler = action ? handlers[action] : undefined;
    if (!action || !handler) return;
    if (action !== 'close') consume(e);
    handler();
  }, enabled);
}

/** The rows of the help dialog: message key of the label and the keys, in the order shown. */
export const SHORTCUT_ROWS = [
  { label: 'shortcuts.next', keys: 'Alt + →' },
  { label: 'shortcuts.back', keys: 'Alt + ←' },
  { label: 'shortcuts.continue', keys: 'Enter' },
  { label: 'shortcuts.pick', keys: '1 – 9' },
  { label: 'shortcuts.search', keys: '/  ·  Ctrl + K' },
  { label: 'shortcuts.help', keys: '?' },
  { label: 'shortcuts.esc', keys: 'Esc' },
] as const;
