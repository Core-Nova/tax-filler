import type { FirmMe } from '@taxfiller/api-types';
import { type MutableRefObject, useEffect, useRef } from 'react';
import { claimHelp } from '../../../interview/helpOwner';
import { consume, isEditableTarget, useKeydown } from '../../../interview/keyboard';
import { type FirmKey, GO_WINDOW_MS, firmKeyOf, goHref } from '../model/shortcuts';

export interface FirmShortcutActions {
  me: FirmMe;
  onNavigate: (href: string) => void;
  onNew: () => void;
  onComment: () => void;
  onHelp: () => void;
}

type Wait = MutableRefObject<ReturnType<typeof setTimeout> | null>;

/** A dialog the page cannot be used behind (the palette, the help): shortcuts wait until it is closed. */
const modalOpen = () =>
  typeof document !== 'undefined' && document.querySelector('[aria-modal="true"]') !== null;

function endWait(wait: Wait): void {
  if (wait.current) clearTimeout(wait.current);
  wait.current = null;
}

/** Runs what a key means; a key that does something is consumed so the page does not also act on it. */
function run(key: FirmKey, e: KeyboardEvent, actions: FirmShortcutActions, wait: Wait): void {
  if (key.kind === 'letter') {
    const href = goHref(actions.me, key.letter);
    if (!href) return;
    consume(e);
    actions.onNavigate(href);
    return;
  }
  consume(e);
  if (key.kind === 'go') wait.current = setTimeout(endWait.bind(null, wait), GO_WINDOW_MS);
  else if (key.kind === 'new') actions.onNew();
  else if (key.kind === 'comment') actions.onComment();
  else actions.onHelp();
}

/**
 * The keyboard shortcuts of the wide firm frame on the web (AF46): N new, C comment, G then a letter to go to a page,
 * ? the list. Never while typing, with a modifier held or behind a dialog; native has no document, so none there.
 * While enabled it owns "?" (the taxpayer dialog of the root stays closed).
 */
export function useFirmShortcuts(actions: FirmShortcutActions, enabled = true): void {
  const wait: Wait = useRef(null);
  useEffect(() => (enabled ? claimHelp() : undefined), [enabled]);
  useEffect(() => endWait.bind(null, wait), []);
  useKeydown((e) => {
    if (modalOpen()) return;
    const key = firmKeyOf(e, isEditableTarget(e.target), wait.current !== null);
    endWait(wait);
    if (key) run(key, e, actions, wait);
  }, enabled);
}
