/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/restrict-template-expressions -- the BFF's JSON bodies are read field by field in the journey, as in individual-journey.api.spec.ts */
import type { Page } from '@playwright/test';

import { expect, test } from './base';
import { PASSWORD, PINNED_FLAGS, pinFlags, randomEmail } from './fixtures';
import type { Tokens } from './firm/identity';
import { type Firm, makeFirm } from './firm/world';
import { expectedResult } from './individual/amounts';
import { flagOff, JOURNEY_CLIENT_FLAGS } from './individual/flags';
import {
  caseOf,
  fileHerJob,
  firmMovesLine,
  sendReturnToHer,
  typeDetails,
  typeSalary,
  waitForLine,
  sendPoaToHer,
} from './individual/firmSide';
import {
  type Mode,
  LOADED,
  answerQuestionnaire,
  approveReturn,
  axeBothThemes,
  expectFiled,
  expectSentBack,
  fillSignUp,
  homeOffers,
  homeShows,
  notePaid,
  openDocuments,
  openReturnToApprove,
  press,
  sendQuestionnaire,
  signProposal,
  approvePoa,
  startQuestionnaire,
  startSignUp,
  uploadToLine,
  uploadableLines,
  signInToApp,
  verifyAddress,
  visitPublicPage,
  WORDS,
} from './individual/ui';
import {
  PERSON_NAME,
  draftAndSendIndividualProposal,
  FIRM_NAME_IN_LAW,
  openingYear,
  openPublicPage,
  portalSession,
  readPublicPage,
  selfSignUpLead,
} from './individual/world';

/**
 * AF63: the individual client's journey in a browser, desktop and phone. A person signs up on a firm's public page,
 * signs the proposal, answers her questionnaire, uploads her documents, has one file sent back and uploads it again; the
 * firm prepares and files; she approves, and pays (a note of the day, the app has no checkout) or is told of her refund.
 *
 * Three runs of one flow (`runJourney`):
 * - `pay`: an employee with no child, tax to pay; every screen has axe in both themes (the screens are named in each step);
 * - `refund`: the same with one child and more tax withheld than due, ending in a refund (axe on the result screen only);
 * - `keyboard`: the `pay` flow reached with Tab, Enter, Space and the number keys, no click (desktop only: a phone has no
 *   keyboard; axe is left to the pointer run).
 *
 * What goes through the API, and why, is in tests/individual/firmSide.ts: the firm sends a file back and accepts it, the
 * firm's "prepare and send to her" (no screen, no BFF route for a firm client's case), her salary as a typed employer
 * certificate, and the filing of the job. The firm's own proposal, too (world.ts: the page of AF62 is not driven here).
 *
 * Needs the journey flags on in the stack (`pnpm dev:stack -- --e2e`, packages/e2e/README.md) and, in the browser, the
 * client flags pinned below. Run live 2026-12-22 (README, "Individual client journey (AF63)": what passes and the product
 * findings it fails on). Tag `@individual`. Synthetic data only.
 */
const INDIVIDUAL = { tag: '@individual' };
const SLOW = 900_000;

interface Variant {
  name: string;
  mode: Mode;
  /** One child (and a refund) or none (and tax to pay). */
  child: boolean;
  /** The tax the employer withheld: under the tax due without a child, over it with one. */
  withheld: string;
  axe: boolean;
}

const INCOME = '24000.00';
const PAY: Variant = { name: 'pay', mode: 'pointer', child: false, withheld: '1000.00', axe: true };
const REFUND: Variant = {
  name: 'refund',
  mode: 'pointer',
  child: true,
  withheld: '3000.00',
  axe: false,
};
const KEYBOARD: Variant = { ...PAY, name: 'keyboard', mode: 'keyboard', axe: false };

/** Her portal session: the token, her client group and the tax year of her return. */
interface Session {
  tokens: Tokens;
  clientId: string;
  year: number;
}

interface Run {
  page: Page;
  firm: Firm;
  slug: string;
  v: Variant;
  email: string;
}

/** The firm, with its public page open for sign-up; `undefined` (and the reason) when a flag of the journey is off. */
async function makeWorld(): Promise<{ firm: Firm; slug: string } | string> {
  const firm = await makeFirm();
  const made = await openPublicPage(firm);
  if (!made) return flagOff('portal.public_page');
  const open = await readPublicPage(made.slug);
  if (open.status !== 200 || open.body.signUpOpen !== true) return flagOff('portal.self_signup');
  return { firm, slug: made.slug };
}

/** Axe on the screen when the run asks for it (both themes). */
async function axe(run: Run, name: string, ready: string): Promise<void> {
  if (run.v.axe)
    await axeBothThemes(run.page, `${name} (${run.page.viewportSize()?.width ?? 0}px)`, ready);
}

/**
 * Step 1: the public page, the sign-up form, the mail, then the first sign-in. She signs in only once the firm has her
 * (the lead and her portal access exist): a token issued before carries no firm and the app shows the old self-filing
 * Home instead of her portal. Returns her portal tokens (for the firm-side calls), her client group and the tax year the
 * app opens (the pack registry's default, which the screen cannot change: the firm's proposal, her case and the filing use it).
 */
async function signUpStep(run: Run): Promise<Session> {
  const { page, slug, firm, v } = run;
  await visitPublicPage(page, slug);
  await axe(run, 'firm public page', 'pub-page');
  await startSignUp(page, slug, v.mode);
  await axe(run, 'sign-up from the page', 'pub-submit');
  await fillSignUp(page, { name: PERSON_NAME, email: run.email }, v.mode);
  await axe(run, 'sign-up sent', 'pub-sent');
  await verifyAddress(page, run.email);
  const { clientId } = await selfSignUpLead(firm, run.email);
  const session = await portalSession({ email: run.email, password: PASSWORD }, clientId);
  await signInToApp(page, run.email);
  return { ...session, year: await openingYear(session.tokens) };
}

/** Step 2: the firm's proposal reaches her Home, she signs it. */
async function signStep(run: Run, session: Session): Promise<void> {
  const { page, firm, v } = run;
  await draftAndSendIndividualProposal(firm, session.clientId, session.year);
  await homeOffers(page, 'Прочети и подпиши');
  await axe(run, 'portal Home with the journey', 'journey-home');
  await signProposal(page, PERSON_NAME, v.mode);
  await axe(run, 'proposal signed', 'proposal-signed');
  await homeShows(page, 'signatures', WORDS.stepDone);
}

/** Step 2b: the firm's power of attorney: she reads its whole text and approves it. */
async function poaStep(run: Run, clientId: string): Promise<void> {
  const { page, firm, v } = run;
  await sendPoaToHer(firm, clientId);
  await homeOffers(page, 'Прочети и одобри');
  await approvePoa(page, PERSON_NAME, FIRM_NAME_IN_LAW, v.mode);
  await axe(run, 'power of attorney approved', 'poa-detail');
  await homeShows(page, 'signatures', WORDS.stepDone);
}

/** Step 3: the questionnaire, from its first screen to "sent to the firm". */
async function questionnaireStep(run: Run): Promise<void> {
  const { page, v } = run;
  await homeOffers(page, 'Към въпросника');
  await press(page, 'journey-first-action', v.mode);
  await expect(page).toHaveURL(/\/portal\/return\/questionnaire/);
  await axe(run, 'questionnaire first screen', 'q-intro');
  await startQuestionnaire(page, v.mode);
  await axe(run, 'questionnaire, a question', 'q-step');
  await answerQuestionnaire(page, v.mode, v.child);
  await press(page, 'q-to-review', v.mode);
  await expect(page.getByTestId('q-review')).toBeVisible(LOADED);
  await axe(run, 'questionnaire review', 'q-review');
  await sendQuestionnaire(page, v.mode);
}

/**
 * Step 4: the document list, a file for every line, one sent back by the firm and uploaded again, all accepted.
 * Returns when every line is accepted.
 */
async function documentsStep(run: Run, clientId: string): Promise<void> {
  const { page, firm, v } = run;
  await openDocuments(page);
  await axe(run, 'return documents', 'rd-list');
  const lines = await uploadableLines(page, v.mode);
  for (const id of lines) await uploadToLine(page, id, v.mode);

  const sent = await waitForLine(firm, clientId, 'sent');
  await firmMovesLine(firm, sent, 'reject');
  await expectSentBack(page, sent.itemId);
  await axe(run, 'return documents, one file sent back', 'rd-list');
  await uploadToLine(page, sent.itemId, v.mode);

  for (let i = 0; i < lines.length; i += 1) {
    await firmMovesLine(firm, await waitForLine(firm, clientId, 'sent'), 'accept');
  }
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId(`rd-state-${sent.itemId}`)).toHaveText(WORDS.lineAccepted, {
      timeout: 5_000,
    });
  }).toPass({ timeout: 60_000 });
}

/** Step 5: the firm prepares and sends the return; she reads it and approves. */
async function approvalStep(run: Run, session: Session): Promise<void> {
  const { page, v } = run;
  const tokens = session.tokens;
  const want = expectedResult(session.year, {
    income: INCOME,
    withheld: v.withheld,
    child: v.child,
  });
  const her = await caseOf(tokens, session.clientId, session.year);
  await typeSalary(tokens, her.id, { income: INCOME, withheld: v.withheld, year: session.year });
  await typeDetails(tokens, her.id, { child: v.child });
  await sendReturnToHer(tokens, her.id);
  await openReturnToApprove(page, want);
  await axe(run, 'return waiting for her approval', 'rs-view');
  await approveReturn(page, v.mode);
}

/**
 * Her notices (`/portal/notifications`, AF61) hold what the firm did and what follows from the filed return, with axe in
 * both themes. A notice travels by event through three services.
 */
async function noticesScreen(run: Run, kind: 'pay' | 'refund'): Promise<void> {
  const { page } = run;
  await expect(async () => {
    await page.goto('/portal/notifications');
    await expect(page.getByTestId('notices-list')).toContainText(WORDS.filedNotice[kind], {
      timeout: 20_000,
    });
  }).toPass({ timeout: 90_000 });
  await axe(run, 'notifications', 'notices-list');
}

/** Step 6: the firm files; she sees the receipt number and what to pay or her refund, and notes her payment. */
async function filedStep(run: Run, clientId: string, year: number): Promise<void> {
  const { page, firm, v } = run;
  const nra = await fileHerJob(firm, clientId, year);
  const want = expectedResult(year, { income: INCOME, withheld: v.withheld, child: v.child });
  expect(want.kind, 'the variant ends as it is named').toBe(v.child ? 'refund' : 'pay');
  await expectFiled(page, nra, want);
  await axe(run, `filed return, ${want.kind}`, 'rs-filed');
  if (want.kind === 'pay') await notePaid(page, v.mode);
  await noticesScreen(run, v.child ? 'refund' : 'pay');
}

/** The whole journey of one variant. */
async function runJourney(page: Page, v: Variant): Promise<void> {
  await pinFlags(page, { ...PINNED_FLAGS, ...JOURNEY_CLIENT_FLAGS });
  const world = await makeWorld();
  if (typeof world === 'string') {
    test.skip(true, world);
    return;
  }
  const run: Run = {
    page,
    firm: world.firm,
    slug: world.slug,
    v,
    email: randomEmail(),
  };
  const session = await signUpStep(run);
  await signStep(run, session);
  await poaStep(run, session.clientId);
  await questionnaireStep(run);
  await documentsStep(run, session.clientId);
  await approvalStep(run, session);
  await filedStep(run, session.clientId, session.year);
}

test.describe('individual client journey, browser', () => {
  test(
    'signs up, answers, uploads, one file sent back, signs, approves and pays',
    INDIVIDUAL,
    async ({ page }) => {
      test.setTimeout(SLOW);
      await runJourney(page, PAY);
    },
  );

  test('a salary and one child end in a refund', INDIVIDUAL, async ({ page }) => {
    test.setTimeout(SLOW);
    await runJourney(page, REFUND);
  });

  test('the same journey with the keyboard only', INDIVIDUAL, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'a phone has no keyboard');
    test.setTimeout(SLOW);
    await runJourney(page, KEYBOARD);
  });
});
