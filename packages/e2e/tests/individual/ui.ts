import type { Page } from '@playwright/test';

import { expectAccessible } from '../a11y';
import { keyOfOption, tabTo } from '../desktop';
import { expect, linkTokenFromMail, PASSWORD, signIn } from '../fixtures';
import { option } from '../helpers';
import { PNG } from '../firm/world';
import { flat } from '../journey';
import type { ExpectedResult } from './amounts';

/**
 * AF63: the taxpayer's screens of the individual journey, one function per step. Every selector is a test id or an
 * accessible name copied from apps/client (the file of the screen is named at each step); the suite runs in Bulgarian
 * (`locale: 'bg-BG'` in playwright.config.ts), so texts are the Bulgarian ones of apps/client/src/i18n.
 *
 * Two ways to act: `pointer` clicks and types, `keyboard` reaches the control with Tab (`tabTo`, desktop.ts) and acts with
 * Enter or Space, or with the number key of a single choice. Everything else is the same, so one journey is both walks.
 */
export type Mode = 'pointer' | 'keyboard';
export const LOADED = { timeout: 30_000 };

/** The state words of the screens (apps/client/src/i18n: portalJourneyMessages, portalReturnDocsMessages). */
export const WORDS = {
  stepDone: 'готово',
  lineSent: /Изпратен/,
  lineRejected: /Върнат от фирмата/,
  lineAccepted: /Приет от фирмата/,
  toPay: 'Данък за плащане',
  refund: 'Данък за връщане',
  /** Catalogue of notification-service: `case.tax_to_pay`, `case.refund_due`. */
  filedNotice: { pay: 'Има плащане по нея', refund: 'Очаква се възстановяване' },
};

/** Acts on a control by its test id: a click (inside `within`, a test id, when the page has the id twice), or Tab to it and Enter (Space for a tick box). */
export async function press(
  page: Page,
  testId: string,
  mode: Mode,
  key: 'Enter' | 'Space' = 'Enter',
  within?: string,
): Promise<void> {
  if (mode === 'pointer') {
    await (within ? page.getByTestId(within) : page).getByTestId(testId).click();
    return;
  }
  await tabTo(page, testId, 80);
  await page.keyboard.press(key);
}

/**
 * Ticks a check box: a click, or Tab to it and Space (the ARIA check box pattern). The shared `AckCheckbox` of the app
 * (sign-up terms, the proposal's consent: a pressable with role checkbox) does not react to Space, only to Enter, so a
 * keyboard-only person cannot tick it the way every other check box works. The Space press is asserted softly, which fails
 * the test and names the defect, and Enter carries the journey on so the later screens are still proved.
 */
export async function tick(page: Page, testId: string, mode: Mode): Promise<void> {
  if (mode === 'pointer') {
    await page.getByTestId(testId).click();
    return;
  }
  await tabTo(page, testId, 80);
  await page.keyboard.press('Space');
  const box = page.getByTestId(testId);
  await expect
    .soft(box, `Space ticks ${testId} (ARIA check box pattern; AckCheckbox answers only to Enter)`)
    .toHaveAttribute('aria-checked', 'true', { timeout: 2_000 });
  if ((await box.getAttribute('aria-checked')) !== 'true') await page.keyboard.press('Enter');
}

/** Types into a field by its test id: fills it, or Tabs to it and types. */
export async function typeInto(
  page: Page,
  testId: string,
  text: string,
  mode: Mode,
): Promise<void> {
  if (mode === 'pointer') {
    await page.getByTestId(testId).fill(text);
    return;
  }
  await tabTo(page, testId, 80);
  await page.keyboard.type(text);
}

/** The first painted background found from the screen's marker up its ancestors (the colour the person sees there). */
function paintedBackground(page: Page, ready: string): Promise<string> {
  return page
    .getByTestId(ready)
    .first()
    .evaluate((el) => {
      for (let node: Element | null = el; node; node = node.parentElement) {
        const colour = window.getComputedStyle(node).backgroundColor;
        if (colour !== 'rgba(0, 0, 0, 0)' && colour !== 'transparent') return colour;
      }
      return 'none';
    });
}

/**
 * The device's colour scheme (the app follows it while the stored choice is "system", its default): no reload, so a screen
 * that only exists in memory (the "sent" page after a sign-up) keeps its state. Waits until the screen repaints.
 */
async function setTheme(
  page: Page,
  scheme: 'light' | 'dark',
  ready: string,
  was: string,
): Promise<string> {
  await page.emulateMedia({ colorScheme: scheme });
  await expect(page.getByTestId(ready).first()).toBeVisible(LOADED);
  await expect.poll(() => paintedBackground(page, ready), LOADED).not.toBe(was);
  return paintedBackground(page, ready);
}

/** axe on the screen in the light theme and in the dark one; leaves it light. `ready` is a test id that marks the screen. */
export async function axeBothThemes(page: Page, name: string, ready: string): Promise<void> {
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.getByTestId(ready).first()).toBeVisible(LOADED);
  const light = await paintedBackground(page, ready);
  await expectAccessible(page, `${name} (light)`);
  const dark = await setTheme(page, 'dark', ready, light);
  await expectAccessible(page, `${name} (dark)`);
  await setTheme(page, 'light', ready, dark);
}

/** The firm's public page (`/firms/<slug>`, features/publicPage) opened, with its services listed. */
export async function visitPublicPage(page: Page, slug: string): Promise<void> {
  await page.goto(`/firms/${slug}`);
  await expect(page.getByTestId('pub-page')).toBeVisible(LOADED);
  await expect(page.getByTestId('pub-services')).toBeVisible();
}

/** The sign-up button of the page opens the form. */
export async function startSignUp(page: Page, slug: string, mode: Mode): Promise<void> {
  await press(page, 'pub-sign-up', mode);
  await expect(page).toHaveURL(new RegExp(`/firms/${slug}/sign-up$`));
}

/** The sign-up form (SignUpScreen): name, address, password, terms and privacy ticked, news left off; then the sent page. */
export async function fillSignUp(
  page: Page,
  person: { name: string; email: string },
  mode: Mode,
): Promise<void> {
  await expect(page.getByTestId('pub-submit')).toBeVisible(LOADED);
  await typeInto(page, 'pub-name-field', person.name, mode);
  await typeInto(page, 'pub-email', person.email, mode);
  await typeInto(page, 'pub-password', PASSWORD, mode);
  await tick(page, 'pub-terms', mode);
  await tick(page, 'pub-privacy', mode);
  await expect(page.getByTestId('pub-terms')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('pub-privacy')).toHaveAttribute('aria-checked', 'true');
  await press(page, 'pub-submit', mode);
  await expect(page.getByTestId('pub-sent')).toBeVisible(LOADED);
}

/** The address is verified from the mail Mailpit caught (the link of the mail, opened in the browser). */
export async function verifyAddress(page: Page, email: string): Promise<void> {
  const token = await linkTokenFromMail(email, 'verify-email');
  await page.goto(`/verify-email?token=${token}`);
  await expect(page.getByRole('heading', { name: 'Имейлът е потвърден' })).toBeVisible(LOADED);
}

/** She signs in on the identity form and lands in the app; her token carries the firm only when the portal access exists. */
export async function signInToApp(page: Page, email: string): Promise<void> {
  await signIn(page, email);
}

/** Her portal Home with the stepper (features/journey); waits until `step` shows `word`, reading again until it does. */
export async function homeShows(page: Page, step: string, word: string): Promise<void> {
  await expect(async () => {
    await page.goto('/portal');
    await expect(page.getByTestId(`journey-state-${step}`)).toHaveText(word, { timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
}

/** Reads Home again until its first task offers `label` (the task follows an event from the firm's service). */
export async function homeOffers(page: Page, label: string): Promise<void> {
  await expect(async () => {
    await page.goto('/portal');
    await expect(page.getByTestId('journey-first-action')).toHaveText(label, { timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
}

/** The proposal (ProposalsScreen): the first task of Home opens it; typed name, the tick, "accept". */
export async function signProposal(page: Page, name: string, mode: Mode): Promise<void> {
  await expect(page.getByTestId('journey-home')).toBeVisible(LOADED);
  await press(page, 'journey-first-action', mode);
  await expect(page).toHaveURL(/\/portal\/proposals\/[0-9a-f-]+$/);
  await expect(page.getByTestId('signer-name')).toBeVisible(LOADED);
  await typeInto(page, 'signer-name', name, mode);
  await tick(page, 'consent', mode);
  // V44: a private person reads the information and, to have the work start at once, ticks both statements
  await expect(page.getByTestId('consumer-text')).toBeVisible();
  await tick(page, 'consumer-express', mode);
  await tick(page, 'consumer-acknowledge', mode);
  await expect(page.getByTestId('accept')).toBeEnabled();
  await press(page, 'accept', mode);
  await expect(page.getByTestId('proposal-signed')).toBeVisible(LOADED);
}

/** The power of attorney (V45): the first task of Home opens it; the whole text, the typed name, the tick, approve. */
export async function approvePoa(
  page: Page,
  name: string,
  firmNameInLaw: string,
  mode: Mode,
): Promise<void> {
  await expect(page.getByTestId('journey-home')).toBeVisible(LOADED);
  await press(page, 'journey-first-action', mode);
  await expect(page).toHaveURL(/\/portal\/poas\/[0-9a-f-]+$/);
  const text = page.getByTestId('poa-text');
  await expect(text).toContainText('ПЪЛНОМОЩНО', LOADED);
  await expect(text).toContainText(firmNameInLaw);
  await expect(text).toContainText('Оттегляне');
  await expect(page.getByTestId('poa-note')).toContainText('още не е подпис пред НАП');
  await typeInto(page, 'poa-signer-name', name, mode);
  await tick(page, 'poa-consent', mode);
  await press(page, 'poa-approve', mode);
  await expect(page.getByTestId('poa-approved')).toContainText(name, LOADED);
  await expect(page.getByTestId('poa-copy')).toBeVisible();
}

/** The text of the question on the screen (`question-text` of the shared question heading; the page's h1 is the screen's title). */
function questionOf(page: Page, timeout = LOADED.timeout): Promise<string> {
  return page.getByTestId('question-text').innerText({ timeout });
}

/** After an answer: waits until the next question is there, or the end of the questions ("to the review"). */
async function nextQuestion(page: Page, before: string): Promise<void> {
  await expect
    .poll(async () => {
      if (await page.getByTestId('q-to-review').isVisible()) return 'end';
      const now = await questionOf(page, 500).catch(() => before);
      return now === before ? 'same' : 'next';
    }, LOADED)
    .not.toBe('same');
}

/** Answers the question on the screen with the answer named `label` (a click, or its number key). */
async function answer(page: Page, label: string, mode: Mode): Promise<void> {
  const before = await questionOf(page);
  if (mode === 'pointer') await option(page, label, 'button').click();
  else await page.keyboard.press(await keyOfOption(page, label));
  await nextQuestion(page, before);
}

/** A multiple choice question: ticks the one answer with this test id and goes on. */
async function chooseOnly(page: Page, testId: string, mode: Mode): Promise<void> {
  await expect(page.getByTestId(testId)).toBeVisible(LOADED);
  await tick(page, testId, mode);
  await expect(page.getByTestId(testId)).toHaveAttribute('aria-checked', 'true');
  const before = await questionOf(page);
  await press(page, 'continue', mode);
  await nextQuestion(page, before);
}

/** Her questionnaire's first screen (QuestionnaireScreen): what the firm will see, and the start button. */
export async function startQuestionnaire(page: Page, mode: Mode): Promise<void> {
  await expect(page.getByTestId('q-intro')).toBeVisible(LOADED);
  await press(page, 'q-start', mode);
  await expect(page.getByTestId('q-step')).toBeVisible(LOADED);
}

/**
 * Her answers, from the first question: the employee's answers of journey-employee.spec.ts (a main employer, no relief
 * through the employer), the child questions when she has one, and "no" to every other question until the end. Ends on
 * "to the review".
 */
export async function answerQuestionnaire(
  page: Page,
  mode: Mode,
  withChild: boolean,
): Promise<void> {
  await chooseOnly(page, 'option-employed', mode); // S1
  await answer(page, 'Да', mode); // S2
  await chooseOnly(page, 'option-none', mode); // S7: nothing abroad, no large loan
  const fixed = ['1', 'Да', 'Не', 'Не', withChild ? 'Да' : 'Не'];
  const child = withChild ? ['Не, аз ще го ползвам', 'Не'] : [];
  for (const label of [...fixed, ...child]) await answer(page, label, mode);
  for (let i = 0; i < 40 && !(await page.getByTestId('q-to-review').isVisible()); i += 1) {
    await answer(page, 'Не', mode);
  }
  await expect(page.getByTestId('q-to-review')).toBeVisible();
}

/** The review (QuestionnaireReviewScreen) once opened: "send to the firm"; waits for the sent line. */
export async function sendQuestionnaire(page: Page, mode: Mode): Promise<void> {
  await expect(page.getByTestId('q-send')).toBeEnabled();
  await press(page, 'q-send', mode);
  await expect(page.getByTestId('q-sent')).toBeVisible(LOADED);
}

/**
 * The ids of the lines of her return's document list that take a file (the `rd-line-<id>` rows with a `file-<id>` button).
 * A line the pack says is not available yet (the employer certificate of a year still running: "Още не е излязъл") offers
 * "Върни го в списъка" instead (`rd-reopen-<id>`): she has the paper already, so she puts it back on the list first.
 */
export async function uploadableLines(page: Page, mode: Mode): Promise<string[]> {
  await expect(page.getByTestId('rd-list')).toBeVisible(LOADED);
  const waiting = await idsOf(page, 'rd-reopen-');
  for (const id of waiting) {
    await press(page, `rd-reopen-${id}`, mode);
    await expect(page.getByTestId('rd-list').getByTestId(`file-${id}`)).toBeVisible(LOADED);
  }
  const ids = await idsOf(page, 'file-');
  expect(ids.length, 'the document list has a line that takes a file').toBeGreaterThan(0);
  return ids;
}

/** The ids after `prefix` of the test ids in the return's list that start with it. */
function idsOf(page: Page, prefix: string): Promise<string[]> {
  return page
    .getByTestId('rd-list')
    .locator(`[data-testid^="${prefix}"]`)
    .evaluateAll(
      (els, cut) => els.map((el) => el.getAttribute('data-testid')?.slice(cut) ?? ''),
      prefix.length,
    );
}

/** Waits for the document list to have a line to act on (the lines follow her answers through events and a debounced sync of about two minutes), reading the page again. */
export async function openDocuments(page: Page): Promise<void> {
  await expect(async () => {
    await page.goto('/portal/documents');
    await expect(page.getByTestId('rd-list')).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 240_000 });
}

/** Adds a file to a line: the "file" button opens the browser's chooser; the line shows "sent" afterwards. */
export async function uploadToLine(page: Page, lineId: string, mode: Mode): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    press(page, `file-${lineId}`, mode, 'Enter', 'rd-list'),
  ]);
  await chooser.setFiles({ name: 'certificate.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId(`rd-state-${lineId}`)).toHaveText(WORDS.lineSent, LOADED);
}

/** The line the firm sent back says so with the reason, and takes a new file. */
export async function expectSentBack(page: Page, lineId: string): Promise<void> {
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId(`rd-state-${lineId}`)).toHaveText(WORDS.lineRejected, {
      timeout: 5_000,
    });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByTestId(`rd-rejected-${lineId}`)).toBeVisible();
  // the Documents screen also lists an upload slot for the same line (a home to-do): the id is there twice
  await expect(page.getByTestId('rd-list').getByTestId(`file-${lineId}`)).toBeVisible();
}

/** Her return (ReturnSummaryScreen) while it waits for her: reads again until the approval block is there. */
export async function openReturnToApprove(page: Page, want: ExpectedResult): Promise<void> {
  await expect(async () => {
    await page.goto('/portal/return');
    await expect(page.getByTestId('rs-approve')).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  await expect(page.getByTestId('rs-summary')).toBeVisible();
  await expect(page.getByTestId('rs-result-amount')).toBeVisible();
  expect(flat(await page.getByTestId('rs-result-amount').innerText())).toBe(
    flat(want.printedAmount),
  );
}

/** She approves in person: the button, then the confirm step that says what approving does. */
export async function approveReturn(page: Page, mode: Mode): Promise<void> {
  await press(page, 'rs-approve-open', mode);
  await expect(page.getByTestId('rs-approve-confirm')).toBeVisible();
  await press(page, 'rs-approve-yes', mode);
  await expect(page.getByTestId('rs-approve')).toBeHidden(LOADED);
}

/** Her return after the firm filed it: the receipt number, and the amount to pay or the refund. */
export async function expectFiled(page: Page, nra: string, want: ExpectedResult): Promise<void> {
  const kind = want.kind === 'pay' ? 'to_pay' : 'refund';
  await expect(async () => {
    await page.goto('/portal/return');
    await expect(page.getByTestId('rs-filed')).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  await expect(page.getByTestId('rs-nra')).toHaveText(nra);
  await expect(page.getByTestId('rs-result')).toContainText(
    kind === 'to_pay' ? WORDS.toPay : WORDS.refund,
  );
  if (kind === 'refund') {
    await expect(page.getByTestId('rs-refund')).toBeVisible();
    expect(flat(await page.getByTestId('rs-refund').innerText())).toContain(
      flat(want.printedAmount),
    );
    await expect(page.getByTestId('rs-pay')).toHaveCount(0);
    return;
  }
  await expect(page.getByTestId('rs-pay-amount')).toBeVisible();
  expect(flat(await page.getByTestId('rs-pay-amount').innerText())).toContain(
    flat(want.printedAmount),
  );
  await expect(page.getByTestId('rs-pay-iban')).toBeVisible();
}

/** She notes that she paid (PaidNote): today's day is in the field already; the note shows back. */
export async function notePaid(page: Page, mode: Mode): Promise<void> {
  await expect(page.getByTestId('rs-paid')).toBeVisible();
  await press(page, 'rs-paid-save', mode);
  await expect(page.getByTestId('rs-paid-on')).toBeVisible(LOADED);
}
