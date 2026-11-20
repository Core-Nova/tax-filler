/**
 * Keyboard support on the web: number keys pick an answer, Enter continues. Everything here is a
 * no-op on a phone (no `document`). The handler listens on the document in the capture phase, so
 * Enter on a focused answer continues instead of only toggling it.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

const TILE_PREFIX = 'option-';

function element(target: EventTarget | null): Element | null {
  return target && typeof (target as Element).closest === 'function' ? (target as Element) : null;
}

/** A field where typing happens: it handles Enter itself (a new line, or "done"). */
export function isEditableTarget(target: EventTarget | null): boolean {
  const el = element(target);
  return Boolean(el?.closest('input, textarea, select, [contenteditable="true"]'));
}

/** The answer tile under the target: its option value, or null. */
export function tileValueOf(target: EventTarget | null): string | null {
  const id = element(target)?.closest('[data-testid^="option-"]')?.getAttribute('data-testid');
  return id ? id.slice(TILE_PREFIX.length) : null;
}

/** A button, link or the like that is not an answer tile: Enter keeps its own meaning there. */
export function isOtherControl(target: EventTarget | null): boolean {
  const el = element(target);
  if (!el || tileValueOf(target) !== null) return false;
  return Boolean(el.closest('button, a, [role="button"], [role="link"], [role="checkbox"]'));
}

/** 1 to 9 for a plain digit key (no Ctrl, Alt or Meta), else null. */
export function digitOf(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'>,
): number | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  return /^[1-9]$/.test(e.key) ? Number(e.key) : null;
}

export function isPlainEnter(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>,
) {
  return e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
}

type HandlerRef = { current: (e: KeyboardEvent) => void };

/** Forwards a key press to the newest handler, so the listener itself never changes. */
function callLatest(latest: HandlerRef, e: KeyboardEvent): void {
  latest.current(e);
}

/** Calls `handler` for every key press on the page while `enabled`; never on native. */
export function useKeydown(handler: (e: KeyboardEvent) => void, enabled: boolean): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const listener = callLatest.bind(null, latest);
    document.addEventListener('keydown', listener, true);
    return () => document.removeEventListener('keydown', listener, true);
  }, [enabled]);
}

/** Stops the key from also reaching the control that has focus. */
export function consume(e: KeyboardEvent): void {
  e.preventDefault();
  e.stopPropagation();
}
