import { afterEach, beforeEach, expect } from 'vitest';

/** Elements that say nothing by themselves: a list may hold its rows inside them. */
const PLAIN = new Set(['DIV', 'SPAN']);

/** What stands in [list] beside its rows, as `tag role`: a screen reader then counts wrong, or finds no rows at all. */
function strangersIn(list: Element): string[] {
  return Array.from(list.children).flatMap((child) => {
    const role = child.getAttribute('role');
    if (role === 'listitem' || child.tagName === 'LI' || child.hasAttribute('hidden')) return [];
    if (!role && PLAIN.has(child.tagName)) return strangersIn(child);
    return [`${child.tagName.toLowerCase()} ${role ?? ''}`.trim()];
  });
}

function nameOf(list: Element): string {
  return list.getAttribute('data-testid') ?? list.getAttribute('aria-label') ?? 'a list';
}

/**
 * Every list any component test renders owns only list items (axe aria-required-children). The browser scans see a list
 * only when it has rows, and many of them are empty in a scan; here every state a test draws is looked at.
 */
export function guardLists(): void {
  if (typeof document === 'undefined') return;
  const found = new Set<string>();
  const observer = new MutationObserver(() => {
    document.querySelectorAll('[role="list"]').forEach((list) => {
      strangersIn(list).forEach((what) => found.add(`${nameOf(list)}: ${what}`));
    });
  });
  beforeEach(() => {
    found.clear();
    observer.observe(document.body, { childList: true, subtree: true });
  });
  afterEach(() => {
    observer.disconnect();
    expect([...found], 'lists hold only list items').toEqual([]);
  });
}
