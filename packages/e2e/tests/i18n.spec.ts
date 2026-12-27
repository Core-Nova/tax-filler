import type { Page } from '@playwright/test';
import { APP_URL } from './env';
import { PINNED_FLAGS, expect, test } from './fixtures';
import { giveHealthConsentOnStep, healthConsentStep } from './helpers';
import {
  type Lang,
  type Problem,
  findProblems,
  format,
  goInApp,
  languageSwitch,
  visibleTexts,
} from './i18n';

/**
 * Q06: the main screens in Bulgarian and in English show no raw message keys, no unfilled placeholders, no English
 * words on a Bulgarian screen and no Bulgarian words on an English one (small allow lists in `i18n.ts`). The
 * language is kept in memory only, so the walk switches it once and then moves with in-app navigation.
 * Server-rendered pages (the identity sign-in form) are not part of this walk.
 */
// the walk says that a child has a disability, which is health data: filing-service asks for the consent first (V13)
test.use({ flags: { ...PINNED_FLAGS, 'consent.health_data': true } });

const CONTINUE = /^(Продължи|Continue)$/;
const OPTION = /, \d+ (от|of) \d+$/;

async function scan(page: Page, screen: string, lang: Lang, found: Problem[]): Promise<void> {
  await expect(page.locator('body')).not.toBeEmpty();
  found.push(...findProblems(screen, lang, await visibleTexts(page)));
}

async function chooseLanguage(page: Page, lang: Lang): Promise<void> {
  const switcher = languageSwitch(page);
  await expect(switcher).toBeVisible();
  if (lang === 'en') await switcher.click();
  await expect(languageSwitch(page)).toHaveText(lang === 'en' ? 'Български' : 'English');
}

/** Waits for the screen after `title`; the consent step on the way (it has no level-1 heading) is scanned and agreed to. */
async function awaitNext(page: Page, title: string, lang: Lang, found: Problem[]): Promise<void> {
  const step = healthConsentStep(page);
  const next = page.getByRole('heading', { level: 1 }).filter({ hasNotText: title });
  await expect(step.or(next).first()).toBeVisible();
  if (!(await step.isVisible())) return;
  await scan(page, 'health-data consent', lang, found);
  await giveHealthConsentOnStep(page);
}

/** Answers the first questions with the first choice, scanning every screen; stops at the first section end. */
async function walkQuestions(page: Page, lang: Lang, found: Problem[]): Promise<void> {
  await goInApp(page, '/interview/S1');
  for (let step = 0; step < 14; step += 1) {
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeVisible();
    const title = await heading.innerText();
    await scan(page, `question ${step + 1}`, lang, found);
    const checkbox = page.getByRole('checkbox').first();
    if (await checkbox.isVisible()) {
      await checkbox.click();
    } else {
      const choice = page.getByRole('button', { name: OPTION }).first();
      if (await choice.isVisible()) {
        await choice.click();
        await awaitNext(page, title, lang, found);
        continue;
      }
    }
    const next = page.getByRole('button', { name: CONTINUE });
    if (!(await next.isVisible())) return;
    await next.click();
    await awaitNext(page, title, lang, found);
  }
}

const SIGNED_IN_SCREENS = [
  '/documents',
  '/details',
  '/review',
  '/finish',
  '/account',
  '/account/security',
  '/data-access',
  '/delegations',
  '/update-app',
  '/this-page-does-not-exist',
];

for (const lang of ['bg', 'en'] as const) {
  test(`signed in screens in ${lang} have no missing strings`, async ({ page }) => {
    test.setTimeout(180_000);
    const found: Problem[] = [];
    await page.goto('/');
    await chooseLanguage(page, lang);
    await scan(page, 'home', lang, found);
    for (const route of SIGNED_IN_SCREENS) {
      await goInApp(page, route);
      await scan(page, route, lang, found);
    }
    await walkQuestions(page, lang, found);
    await goInApp(page, '/');
    await scan(page, 'home after answers', lang, found);
    expect(format(found), 'strings that are missing or in the wrong language').toBe('');
  });

  test(`signed out screens in ${lang} have no missing strings`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: APP_URL, locale: 'bg-BG' });
    try {
      const page = await context.newPage();
      const found: Problem[] = [];
      await page.goto('/');
      await chooseLanguage(page, lang);
      await scan(page, 'welcome', lang, found);
      for (const route of [
        '/sign-up',
        '/forgot-password',
        '/reset-password?token=not-a-real-token',
        '/verify-email?token=not-a-real-token',
        '/account-deleted',
      ]) {
        await goInApp(page, route);
        await scan(page, route.split('?')[0]!, lang, found);
      }
      expect(format(found), 'strings that are missing or in the wrong language').toBe('');
    } finally {
      await context.close();
    }
  });
}
