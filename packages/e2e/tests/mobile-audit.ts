import type { Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect } from './base';

/**
 * MB12: what the phone-size walkthroughs (mobile-walkthrough.spec.ts, firm/mobile-walkthrough.spec.ts) check on each
 * screen: sideways scroll (also anything drawn past the right edge, the app scrolls inside its own container), text cut
 * off by its own box (also with an ellipsis) and tap targets under 44 px. With MB_SHOTS naming a folder each screen is
 * also photographed, once as the window shows it and once in a tall window for the whole screen. MB_MIN_TARGET raises the
 * size, to prove the check can fail.
 */
const MIN_TARGET = Number(process.env['MB_MIN_TARGET'] ?? 44);
const SHOTS = process.env['MB_SHOTS'];

export interface Finding {
  screen: string;
  overflow: number;
  small: string[];
  clipped: string[];
}

const TARGETS =
  'button, [role="button"], [role="link"], a[href], [role="tab"], [role="checkbox"], [role="radio"], input:not([type="hidden"]), select';

/** Runs in the page: controls smaller than `min` px in either direction, as "name WxH". */
function smallTargets({ selector, min }: { selector: string; min: number }): string[] {
  const found: string[] = [];
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
    const box = el.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    // a link inside a sentence is as big as the sentence; one that stands alone in its parent is a control
    const own = el.textContent.trim();
    const inSentence =
      el.tagName === 'A' &&
      getComputedStyle(el).display === 'inline' &&
      (el.parentElement?.textContent.trim() ?? own) !== own;
    if (inSentence || (box.height >= min - 0.5 && box.width >= min - 0.5)) continue;
    found.push(
      `${el.getAttribute('data-testid') ?? own.slice(0, 30)} ${String(Math.round(box.width))}x${String(Math.round(box.height))}`,
    );
  }
  return found;
}

/** Runs in the page: texts of leaf elements that clip their own text (hidden overflow, ellipsis or not). */
function clippedTexts(): string[] {
  const found: string[] = [];
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
    if (el.children.length > 0 || !['hidden', 'clip'].includes(getComputedStyle(el).overflowX)) {
      continue;
    }
    if (el.scrollWidth > el.clientWidth + 1) found.push(el.textContent.trim().slice(0, 40));
  }
  return found;
}

/**
 * Runs in the page: how far anything reaches past the right edge of the window, in px (0 when nothing does). What stands
 * in a strip that scrolls sideways by itself (a row of tabs) is not counted, only the strip is.
 */
function widestPastEdge(): number {
  let past = 0;
  const strips = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(
    // a page that scrolls down may not hide what sticks out: only a strip that moves sideways and nothing else
    (el) =>
      ['auto', 'scroll'].includes(getComputedStyle(el).overflowX) &&
      getComputedStyle(el).overflowY === 'hidden',
  );
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
    if (strips.some((strip) => strip !== el && strip.contains(el))) continue;
    const box = el.getBoundingClientRect();
    if (box.width > 0) past = Math.max(past, box.right - window.innerWidth);
  }
  return Math.max(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
    Math.round(past),
  );
}

async function photograph(page: Page, screen: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${screen}-window.png`) });
  // the app scrolls inside its own container, so a tall window shows the whole screen in one picture
  await page.setViewportSize({ width: 375, height: 2400 });
  await page.screenshot({ path: path.join(SHOTS, `${screen}.png`) });
  await page.setViewportSize({ width: 375, height: 812 });
}

export async function audit(page: Page, screen: string): Promise<Finding> {
  await page.waitForLoadState('networkidle');
  await photograph(page, screen);
  return {
    screen,
    overflow: await page.evaluate(widestPastEdge),
    small: await page.evaluate(smallTargets, { selector: TARGETS, min: MIN_TARGET }),
    clipped: await page.evaluate(clippedTexts),
  };
}

/** Writes the findings next to the pictures and fails softly for each screen that does not fit or cannot be tapped. */
export function reportFindings(
  findings: Finding[],
  name: string,
  /** Cut-off texts that are a listed gap (docs/testing/mobile-web-walkthrough-2026-12.md); an empty list is the goal. */
  knownClipped: string[] = [],
): void {
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(path.join(SHOTS, `${name}.json`), JSON.stringify(findings, null, 2));
  }
  for (const f of findings) {
    const clipped = f.clipped.filter((t) => !knownClipped.includes(t));
    expect.soft(f.overflow, `${f.screen} scrolls sideways`).toBeLessThanOrEqual(1);
    expect.soft(clipped, `${f.screen}: text cut off`).toEqual([]);
    expect.soft(f.small, `${f.screen}: tap targets under ${String(MIN_TARGET)} px`).toEqual([]);
  }
}
