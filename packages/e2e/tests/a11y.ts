import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/** WCAG 2.2 level A and AA, the target of the web app (skills/design/testing). */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Runs axe on the page as it is now, with every rule of those tags (none is switched off), and
 * returns one line per violation: rule, impact, what is wrong and up to three selectors. Only
 * selectors are listed, never the text of the page.
 */
export async function axeViolations(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return result.violations.map((v) => {
    const where = v.nodes
      .slice(0, 3)
      .map((n) => n.target.join(' '))
      .join(' | ');
    return `${v.id} [${v.impact ?? '?'}] ${v.help}: ${v.nodes.length} element(s), e.g. ${where}`;
  });
}

/** Fails with the list of violations when axe finds any on this screen (soft: the next screens are still scanned). */
export async function expectAccessible(page: Page, screen: string): Promise<void> {
  expect.soft(await axeViolations(page), `axe violations on ${screen}`).toEqual([]);
}
