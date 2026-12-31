import { fileURLToPath } from 'node:url';

import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/**
 * Q05: shared parts of the visual regression specs. Every screenshot is taken the same way: the clock fixed, animations
 * and the caret off, web fonts loaded, volatile regions painted over with `mask`, and the pixel budget never above
 * maxDiffPixelRatio 0.01 (set once here).
 */

/** A Monday, 09:00 in Sofia: every date the app computes from the browser clock is this day or relative to it. */
export const FIXED_NOW = new Date('2026-03-09T07:00:00Z');

/** Fixes the browser clock before the screens are opened (timers keep running, only `Date` stands still). */
export async function fixClock(page: Page): Promise<void> {
  await page.clock.setFixedTime(FIXED_NOW);
}

/** Hides what the dev server draws over the page. */
const STYLE = fileURLToPath(new URL('./screenshot.css', import.meta.url));

/** Waits until the fonts are in and two frames have been drawn, so text is rendered in its final shape. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          resolve();
        }),
      ),
    );
  });
}

/**
 * Compares the page with the baseline `<name>.png` (one per project and platform, in the spec's `-snapshots` folder).
 * Soft, so one changed screen does not hide the others in the same test.
 */
export async function snap(page: Page, name: string, mask: Locator[] = []): Promise<void> {
  await settle(page);
  await expect.soft(page).toHaveScreenshot(`${name}.png`, {
    animations: 'disabled',
    caret: 'hide',
    mask,
    maskColor: '#ff00ff',
    stylePath: STYLE,
    maxDiffPixelRatio: 0.01,
  });
}

/** Text that changes from run to run on the screen: ids, addresses, times, "x minutes ago". */
export const volatileText = (page: Page): Locator =>
  page.getByText(
    /e2e-[\w-]+@example\.test|\b\d{1,2}:\d{2}\b|\b\d{1,2}\.\d{1,2}\.\d{4}\b|преди \d+|Кантора Тест \d+|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]+\b/,
  );
