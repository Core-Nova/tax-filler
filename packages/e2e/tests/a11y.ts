import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  type BaselineFile,
  type Finding,
  diffScreen,
  findingsOf,
  parseBaseline,
  screenKey,
  verdict,
} from './a11y-baseline';
import { oneAtATime } from './a11y-scans';

/** WCAG 2.2 level A and AA, the target of the web app (skills/design/testing). */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Where each worker writes what it scanned, for `pnpm a11y:baseline` (seed, prune). */
export const OBSERVED_DIR = join(process.cwd(), 'test-results', 'a11y-observed');
const BASELINE_PATH = fileURLToPath(new URL('./a11y-baseline.json', import.meta.url));

let baselineCache: BaselineFile | undefined;
export const baseline = (): BaselineFile =>
  (baselineCache ??= parseBaseline(readFileSync(BASELINE_PATH, 'utf8')));

/** The project name the current page runs under (set by the base fixture), `mobile` or `desktop`. */
const projectOf = new WeakMap<Page, string>();
export const setProject = (page: Page, project: string): void => void projectOf.set(page, project);

const analyze = (page: Page) => new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();

/**
 * Runs axe on the page as it is now, with every rule of those tags (none is switched off), and
 * returns one line per violation: rule, impact, what is wrong and up to three selectors. Only
 * selectors are listed, never the text of the page.
 */
export async function axeViolations(page: Page): Promise<string[]> {
  const result = await oneAtATime(page, () => analyze(page));
  return result.violations.map((v) => {
    const where = v.nodes
      .slice(0, 3)
      .map((n) => n.target.join(' '))
      .join(' | ');
    return `${v.id} [${v.impact ?? '?'}] ${v.help}: ${v.nodes.length} element(s), e.g. ${where}`;
  });
}

/** Scans the page, records the finding for the baseline tool and returns the lines that must fail (or warn). */
export async function scanScreen(
  page: Page,
  project?: string,
): Promise<{ screen: string; fail: string[]; warn: string[]; fixed: Finding[] }> {
  // the address is read when the scan starts: the page may have moved on while it waited for another scan
  const { screen, result } = await oneAtATime(page, async () => ({
    screen: screenKey(project ?? projectOf.get(page) ?? 'desktop', page.url()),
    result: await analyze(page),
  }));
  const seen = findingsOf(screen, result.violations);
  mkdirSync(OBSERVED_DIR, { recursive: true });
  appendFileSync(
    join(OBSERVED_DIR, `${process.pid}.jsonl`),
    `${JSON.stringify({ screen, seen })}\n`,
  );
  const diff = diffScreen(baseline(), screen, seen);
  return { screen, ...verdict(baseline(), diff), fixed: diff.fixed };
}

/**
 * The screen, by name, on the baseline: fails (soft: the next screens are still scanned) with the findings that are not
 * in a11y-baseline.json; before the first seed they only warn. `screen` is the label for the message.
 */
export async function expectAccessible(page: Page, screen: string): Promise<void> {
  const r = await scanScreen(page);
  expect.soft(r.fail, `new axe findings on ${screen} (${r.screen})`).toEqual([]);
  if (r.warn.length > 0)
    console.warn(`a11y (baseline not seeded) ${screen}:\n  ${r.warn.join('\n  ')}`);
}

/** Alias used in specs that only want the screen checked: `await checkA11y(page, 'firm Today')`. */
export const checkA11y = expectAccessible;
