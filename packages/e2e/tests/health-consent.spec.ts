import type { Page } from '@playwright/test';

import {
  NETWORK,
  acceptInvitation,
  bffCall,
  inviteAccountant,
  openOnlyClient,
  signedInContext,
  verifiedAccountant,
} from './accountant-world';
import { expect, test } from './fixtures';
import {
  answerEmployerQuestions,
  bff,
  heading,
  interview,
  option,
  pick,
  proceed,
  startInterview,
  tick,
} from './helpers';

/**
 * V34: the health-data consent (V13) in a real browser. Three parts, each a test:
 *  1. the interview: before the first disability question of the pack (L2, then L3) the consent has a screen of its own with
 *     two equal buttons and nothing ticked; "No, continue without" records no decision and answers the question with its
 *     none value ("no"), and the next disability question asks again;
 *  2. the account page: the consent is given and withdrawn there; withdrawing asks first and says that the answers are
 *     deleted;
 *  3. the delegate: an accountant acting for a client never gives or withdraws it. The consents are hidden for them, and in
 *     the interview the step comes up only when filing-service refuses the answer, with "continue without" as its only action.
 *
 * Flags. The client flag `consent.health_data` is pinned on in the browser (`test.use`, as the other specs pin client
 * flags). The enforcement is filing-service's own flag, `FILING_FLAGS_ENABLED=consent.health_data`, which `dev-stack --e2e`
 * does not set: with it on, children.spec.ts (a disabled child, health data saved without consent) is refused. Parts 1 and 2
 * do not need it; part 3 does and skips itself unless the run says the stack has it (`E2E_FILING_HEALTH_CONSENT=1`).
 * Synthetic data only.
 */
const FLAGS: Record<string, boolean> = { ...NETWORK, 'consent.health_data': true };
const LOADED = { timeout: 30_000 };
const SLOW = 600_000;
const FILING_ENFORCES = process.env['E2E_FILING_HEALTH_CONSENT'] === '1';

test.use({ flags: FLAGS });

const text = (bg: string, en: string) => new RegExp(`${bg}|${en}`);
const STATUS = {
  none: text('Не е прието', 'Not accepted'),
  given: text('Прието', 'Accepted'),
  withdrawn: text('Оттеглено', 'Withdrawn'),
};

interface ConsentsView {
  purposes: { purpose: string; status: string }[];
  history: { purpose: string; decision: string }[];
}

/** Where the health-data consent stands at identity, read through the app's own session. */
async function healthConsent(page: Page): Promise<{ status: string; decisions: number }> {
  const all = await bff<ConsentsView>(page, '/api/v1/account/consents');
  return {
    status: all.purposes.find((p) => p.purpose === 'health_data')?.status ?? 'missing',
    decisions: all.history.filter((h) => h.purpose === 'health_data').length,
  };
}

/** An employee with children who claims the relief herself, up to the question about a child with a disability (L2). */
async function toDisabilityQuestion(page: Page): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page); // E4 yes, E5 no
  await pick(page, 'Не'); // S4
  await pick(page, 'Да'); // S3 (children)
  // the screen after L1 is the consent step, which has no level-1 heading: not `pick`, which waits for one
  await option(page, 'Не, аз ще го ползвам', 'button').click(); // L1
}

/**
 * The consent step on screen. The interview keeps the screens behind the current one mounted and hidden, so after the
 * first step a second `health-consent` exists in the page; only the visible one counts.
 */
const openStep = (page: Page) => page.getByTestId('health-consent').locator('visible=true');

/** The step stands on its own: what, why, how to withdraw; two equal buttons; no box, nothing ticked. */
async function expectStepIsPlainAndEqual(page: Page): Promise<void> {
  const step = openStep(page);
  await expect(step).toBeVisible(LOADED);
  for (const id of ['health-title', 'health-what', 'health-why', 'health-withdraw']) {
    await expect(step.getByTestId(id)).toBeVisible();
  }
  await expect(step.getByTestId('health-owner-only')).toHaveCount(0);
  await expect(step.getByRole('checkbox')).toHaveCount(0);
  const agree = step.getByTestId('health-agree');
  const decline = step.getByTestId('health-decline');
  await expect(agree).toBeEnabled();
  await expect(decline).toBeEnabled();
  const first = await agree.boundingBox();
  const second = await decline.boundingBox();
  if (!first || !second) throw new Error('the two buttons are not drawn');
  expect(Math.abs(first.height - second.height), 'equally tall').toBeLessThanOrEqual(1);
  expect(Math.abs(first.x - second.x), 'start at the same edge').toBeLessThanOrEqual(1);
}

/** The question the interview stands on now, from the server. */
const currentQuestion = async (page: Page) => (await interview(page)).step.question?.key;

/** While acting, identity answers 403 for the consents and the account page shows no consents section. */
async function expectConsentsHidden(accountant: Page): Promise<void> {
  const reply = await bffCall(accountant, 'GET', '/api/v1/account/consents');
  expect(reply.status, 'consents are the owner’s: refused while acting').toBe(403);
  await accountant.goto('/account');
  await expect(accountant.getByTestId('consents-section')).toBeHidden(LOADED);
}

/** The accountant reaches the question without a step, answers "yes", is refused, and may only continue without. */
async function answerAsDelegate(accountant: Page, clientCase: string): Promise<void> {
  await startInterview(accountant);
  await expect(heading(accountant)).toContainText(text('увреждане', 'disability'), LOADED);
  await expect(accountant.getByTestId('health-consent')).toHaveCount(0);
  expect(await currentQuestion(accountant)).toBe('L2');
  expect((await interview(accountant)).case.id).toBe(clientCase);

  await option(accountant, 'Да', 'button').click();
  const step = accountant.getByTestId('health-consent');
  await expect(step).toBeVisible(LOADED);
  await expect(accountant.getByTestId('health-owner-only')).toBeVisible();
  await expect(accountant.getByTestId('health-agree')).toHaveCount(0);
  await expect(accountant.getByTestId('health-decline')).toBeVisible();

  await accountant.getByTestId('health-decline').click();
  await expect.poll(() => currentQuestion(accountant), LOADED).not.toBe('L2');
  expect((await interview(accountant)).answers['L2']).toBe('no');
}

test('the interview: a screen of its own, two equal buttons, continuing without records nothing', async ({
  page,
}) => {
  test.setTimeout(SLOW);
  await toDisabilityQuestion(page);
  await expectStepIsPlainAndEqual(page);
  expect(await currentQuestion(page)).toBe('L2');
  expect(await healthConsent(page)).toEqual({ status: 'none', decisions: 0 });

  await openStep(page).getByTestId('health-decline').click();
  await expect.poll(() => currentQuestion(page), LOADED).toBe('L3');
  expect((await interview(page)).answers['L2']).toBe('no');
  expect(await healthConsent(page), 'declining records no decision').toEqual({
    status: 'none',
    decisions: 0,
  });

  // the person's own disability decision is health data too: the step asks again, and declining goes on
  await expectStepIsPlainAndEqual(page);
  await openStep(page).getByTestId('health-decline').click();
  await expect.poll(() => currentQuestion(page), LOADED).not.toBe('L3');
  expect((await interview(page)).answers['L3']).toBe('no');
  await expect(openStep(page)).toHaveCount(0, LOADED);
  await expect(heading(page)).toBeVisible();
  expect(await healthConsent(page)).toEqual({ status: 'none', decisions: 0 });
});

test('the account page: give, back out of a withdrawal, withdraw', async ({ page }) => {
  test.setTimeout(SLOW);
  await page.goto('/account');
  await expect(page.getByTestId('consents-section')).toBeVisible(LOADED);
  await expect(page.getByTestId('consent-health_data')).toBeVisible(LOADED);
  await expect(page.getByTestId('consent-health_data-description')).toBeVisible();
  await expect(page.getByTestId('consent-health_data-status')).toContainText(STATUS.none);
  await expect(page.getByTestId('consent-health_data-withdraw')).toHaveCount(0);

  await page.getByTestId('consent-health_data-give').click();
  await expect(page.getByTestId('consent-health_data-status')).toContainText(STATUS.given, LOADED);
  expect(await healthConsent(page)).toEqual({ status: 'given', decisions: 1 });
  await expect(page.getByTestId('consent-health_data-give')).toHaveCount(0);

  // withdrawing asks first and says that the answers are deleted; "No" leaves the consent as it is
  await page.getByTestId('consent-health_data-withdraw').click();
  const ask = page.getByTestId('confirm-consent-health_data-withdraw');
  await expect(ask).toBeVisible();
  await expect(ask).toContainText(text('изтрива отговорите', 'deletes the disability answers'));
  await page.getByTestId('confirm-consent-health_data-withdraw-no').click();
  await expect(ask).toBeHidden();
  expect((await healthConsent(page)).status).toBe('given');

  await page.getByTestId('consent-health_data-withdraw').click();
  await page.getByTestId('confirm-consent-health_data-withdraw-yes').click();
  await expect(page.getByTestId('consent-health_data-status')).toContainText(
    STATUS.withdrawn,
    LOADED,
  );
  expect(await healthConsent(page)).toEqual({ status: 'withdrawn', decisions: 2 });
  await expect(page.getByTestId('consent-health_data-give')).toBeVisible();
  await expect(page.getByTestId('consent-health_data-withdraw')).toHaveCount(0);
});

test.describe('the delegate', () => {
  test.beforeEach(({ browserName: _browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'two browsers side by side');
    test.skip(
      !FILING_ENFORCES,
      'owned: needs filing-service started with FILING_FLAGS_ENABLED=consent.health_data (dev-stack --e2e leaves it off because children.spec.ts saves a disabled child without consent); set E2E_FILING_HEALTH_CONSENT=1 when it is on',
    );
  });

  test('an accountant acting for a client never gives or withdraws it: hidden, and "continue without" only after a refusal', async ({
    page,
    browser,
    request,
  }) => {
    test.setTimeout(SLOW);
    // the client stands at the first disability question (their own screen is the step)
    await toDisabilityQuestion(page);
    await expect(page.getByTestId('health-consent')).toBeVisible(LOADED);
    const clientCase = (await interview(page)).case.id;

    const accountantUser = await verifiedAccountant(request);
    const accountant = await signedInContext(browser, accountantUser.email, FLAGS);
    try {
      const code = await inviteAccountant(page, accountantUser.email);
      await acceptInvitation(accountant.page, code);
      await openOnlyClient(accountant.page);
      await expectConsentsHidden(accountant.page);
      await answerAsDelegate(accountant.page, clientCase);
    } finally {
      await accountant.context.close();
    }
    // nothing the accountant did is a consent of the client
    expect(await healthConsent(page)).toEqual({ status: 'none', decisions: 0 });
  });
});
