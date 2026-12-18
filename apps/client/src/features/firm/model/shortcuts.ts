import type { FirmMe } from '@taxfiller/api-types';
import { navGroups, hrefOf } from './workspaceNav';

/** How long the letter after G is waited for. */
export const GO_WINDOW_MS = 1500;

/**
 * The letters after G and the page (route key under `/firm`, `''` is Today) each goes to. W (workflows) is left out:
 * the client has no workflows route yet (gap noted in SKILL.md). S goes to More, the home of the firm settings.
 */
export const GO_KEYS: Record<string, string> = {
  t: '',
  i: 'inbox',
  p: 'pipelines',
  c: 'clients',
  d: 'documents',
  b: 'billing',
  s: 'more',
};

/** The letter that goes to a page, uppercase, or null. */
export function goLetterOf(pageKey: string): string | null {
  const hit = Object.entries(GO_KEYS).find(([, key]) => key === pageKey);
  return hit ? hit[0].toUpperCase() : null;
}

/** The address a G-letter goes to for this member, or null when the letter is unknown or the page is not theirs. */
export function goHref(me: FirmMe, letter: string): string | null {
  const key = GO_KEYS[letter.toLowerCase()];
  if (key === undefined) return null;
  const allowed = navGroups(me).some((g) => g.items.some((i) => i.key === key));
  return allowed ? hrefOf(key) : null;
}

export type FirmKey =
  | { kind: 'new' }
  | { kind: 'comment' }
  | { kind: 'go' }
  | { kind: 'help' }
  | { kind: 'letter'; letter: string };

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>;

/**
 * What a key press means in the firm area. Nothing while typing or with Ctrl, Alt or Cmd held. `afterG` is true while
 * the letter after G is awaited: then a letter is a go-letter and anything else just ends the wait.
 */
export function firmKeyOf(e: Keys, typing: boolean, afterG: boolean): FirmKey | null {
  if (typing || e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.key === '?') return { kind: 'help' };
  if (e.shiftKey || e.key.length !== 1) return null;
  const letter = e.key.toLowerCase();
  if (afterG) return { kind: 'letter', letter };
  if (letter === 'n') return { kind: 'new' };
  if (letter === 'c') return { kind: 'comment' };
  if (letter === 'g') return { kind: 'go' };
  return null;
}

/** The rows of the help dialog: copy key of the label and the keys, in the order shown. */
export const FIRM_SHORTCUT_ROWS = [
  { label: 'firm.shortcuts.new', keys: 'N' },
  { label: 'firm.shortcuts.comment', keys: 'C' },
  { label: 'firm.shortcuts.today', keys: 'G T' },
  { label: 'firm.shortcuts.inbox', keys: 'G I' },
  { label: 'firm.shortcuts.pipelines', keys: 'G P' },
  { label: 'firm.shortcuts.clients', keys: 'G C' },
  { label: 'firm.shortcuts.documents', keys: 'G D' },
  { label: 'firm.shortcuts.billing', keys: 'G B' },
  { label: 'firm.shortcuts.settings', keys: 'G S' },
  { label: 'firm.shortcuts.palette', keys: 'Ctrl + K' },
  { label: 'firm.shortcuts.help', keys: '?' },
  { label: 'firm.shortcuts.esc', keys: 'Esc' },
] as const;
