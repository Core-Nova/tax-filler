import { expect, test as playwrightTest } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';

import { scanScreen, setProject } from './a11y';
import { isOnOrigin } from './a11y-scans';
import { GOOGLE_MOCK_URL } from './env';

/**
 * TP09: the `test` every spec uses (fixtures.ts builds on it). An automatic fixture watches every page of the test,
 * also those of contexts the test makes with `browser.newContext()`: after each main-frame navigation to a new screen
 * (project plus path, ids folded) it waits for the page to settle, runs axe (WCAG 2.2 A and AA) and, when the test ends,
 * fails the test with the findings that are not in a11y-baseline.json. The scans are one per screen and test, and they
 * never interrupt the test: a page that navigates away mid-scan is simply skipped. The mock Google provider's own pages
 * are not scanned: they are not ours to fix.
 *
 * Off for a test with `test.use({ a11yAuto: false })` or for the whole run with `A11Y_AUTO=0`. Screens that need a
 * state axe cannot reach by navigation are still checked by name with `checkA11y(page, name)` (a11y.ts).
 */
const SETTLE_MS = 6_000;
const AUTO = process.env['A11Y_AUTO'] !== '0';

interface Watch {
  pending: Promise<void>[];
  fail: string[];
  scanned: Set<string>;
}

function watchPage(page: Page, project: string, w: Watch): void {
  setProject(page, project);
  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame() || !/^https?:/.test(frame.url())) return;
    const url = frame.url();
    if (isOnOrigin(url, GOOGLE_MOCK_URL)) return;
    w.pending.push(scan(page, project, url, w));
  });
}

async function scan(page: Page, project: string, url: string, w: Watch): Promise<void> {
  try {
    await page.waitForLoadState('load', { timeout: SETTLE_MS });
    await page.waitForLoadState('networkidle', { timeout: SETTLE_MS }).catch(() => undefined);
    // test-quality: allow-sleep let enter animations and late layout finish, so axe sees the screen as a person does
    await page.waitForTimeout(400);
    if (page.url() !== url || page.isClosed()) return; // moved on: the next screen gets its own scan
    const key = `${project}:${new URL(url).pathname}`;
    if (w.scanned.has(key)) return;
    w.scanned.add(key);
    const r = await scanScreen(page, project);
    w.fail.push(...r.fail);
  } catch {
    // the page navigated or closed during the scan: nothing to report
  }
}

function watchContext(context: BrowserContext, project: string, w: Watch): void {
  for (const p of context.pages()) watchPage(p, project, w);
  context.on('page', (p) => watchPage(p, project, w));
}

/** Makes `browser.newContext` register its contexts for the watch, and puts the original back afterwards. */
function patchBrowser(browser: Browser, project: string, w: Watch): () => void {
  const original = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await original(options);
    watchContext(context, project, w);
    return context;
  };
  return () => {
    browser.newContext = original;
  };
}

export const test = playwrightTest.extend<{ a11yAuto: boolean; a11yWatch: void }>({
  a11yAuto: [AUTO, { option: true }],
  a11yWatch: [
    async ({ a11yAuto, context, browser }, use, testInfo) => {
      if (!a11yAuto) {
        await use();
        return;
      }
      const w: Watch = { pending: [], fail: [], scanned: new Set() };
      watchContext(context, testInfo.project.name, w);
      const restore = patchBrowser(browser, testInfo.project.name, w);
      await use();
      restore();
      await Promise.all(w.pending);
      expect.soft(w.fail, 'new axe findings (not in a11y-baseline.json)').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
