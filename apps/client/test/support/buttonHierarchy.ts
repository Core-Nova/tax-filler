import { fireEvent } from '@testing-library/react';

/**
 * Helpers of the AF48 button hierarchy tests. A button carries `data-variant` (primary, secondary, tertiary, danger); an
 * `Area` carries `data-area`. The area of a button is its nearest area ancestor, else the whole page.
 */
const PAGE = 'page';

/** Primary buttons per area element (the page for one outside any area); rows must hold none. */
export function primariesByArea(root: ParentNode): Map<Element | typeof PAGE, string[]> {
  const found = new Map<Element | typeof PAGE, string[]>();
  for (const button of root.querySelectorAll('[data-variant="primary"]')) {
    const area = button.closest('[data-area]') ?? PAGE;
    const names = found.get(area) ?? [];
    names.push(button.getAttribute('data-testid') ?? button.textContent ?? '?');
    found.set(area, names);
  }
  return found;
}

/** What breaks the hierarchy: an area with two primaries, or a primary in a list row. */
export function hierarchyProblems(root: ParentNode): string[] {
  const problems: string[] = [];
  for (const [area, names] of primariesByArea(root)) {
    const where = area === PAGE ? PAGE : (area.getAttribute('data-area') ?? '?');
    if (names.length > 1)
      problems.push(`${where}: ${names.length} primaries (${names.join(', ')})`);
    if (area !== PAGE && area.getAttribute('data-area-kind') === 'row') {
      problems.push(`${where}: a row holds a primary (${names.join(', ')})`);
    }
  }
  return problems;
}

/** The danger buttons that start something (the confirm button inside a confirm dialog is not one of them). */
export function dangerTriggers(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-variant="danger"]')].filter(
    (button) => !button.closest('[role="alertdialog"]'),
  );
}

/** Presses every danger trigger and returns the test ids of those that did not open a confirm dialog. */
export function dangerWithoutConfirm(root: ParentNode): string[] {
  const missing: string[] = [];
  for (const id of dangerTriggers(root).map((b) => b.getAttribute('data-testid') ?? '?')) {
    const button = root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    if (!button) continue;
    fireEvent.click(button);
    const dialog = root.querySelector('[role="alertdialog"]');
    if (!dialog) {
      missing.push(id);
      continue;
    }
    const cancel = dialog.querySelector<HTMLElement>('[data-variant="tertiary"]');
    if (cancel) fireEvent.click(cancel);
  }
  return missing;
}
