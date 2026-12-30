import type { Page } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { Synthetic } from '../../test-data/src/index';
import type { Person } from '../../test-data/src/index';
import {
  BFF,
  PASSWORD,
  PINNED_FLAGS,
  expect,
  pinFlags,
  randomEmail,
  signIn,
  tokenFromMail,
} from './fixtures';
import { goInApp } from './i18n';
import {
  answerEmployerQuestions,
  answerNothingAbroad,
  bff,
  pick,
  proceed,
  startInterview,
  tick,
  typeAnswer,
} from './helpers';
import { pdfPagesText } from './pdfText';

// M15: full journeys (sign-up to prepared return), shared by journey-employee, journey-freelancer and
// journey-currency. All people, numbers and companies are synthetic (packages/test-data).

export type Currency = 'EUR' | 'BGN';

/** The case currency and the symbol the screens and the PDF print for it. */
export const SYMBOL: Record<Currency, string> = { EUR: '€', BGN: 'лв.' };

/** A synthetic person with children, from a seed that differs per run (the accounts are new anyway). */
export interface Household {
  synthetic: Synthetic;
  person: Person;
  eik: string;
  children: { firstName: string; egn: string }[];
}

export function household(salt: number, childYears: [number, number] = [2017, 2021]): Household {
  const synthetic = new Synthetic((randomInt(1_000_000_007) + salt) % 1_000_000_007);
  const person = synthetic.person();
  return {
    synthetic,
    person,
    eik: synthetic.eik(),
    children: [
      { firstName: 'Мила', egn: synthetic.egn(new Date(Date.UTC(childYears[0], 2, 9)), false) },
      { firstName: 'Иво', egn: synthetic.egn(new Date(Date.UTC(childYears[1], 10, 21)), true) },
    ],
  };
}

// ---- sign-up, sign-in, navigation

/** Sign-up through the app, the verification link out of the mail Mailpit caught, then the identity sign-in form. */
export async function signUpAndSignIn(page: Page): Promise<string> {
  const email = randomEmail();
  await pinFlags(page, PINNED_FLAGS);
  await page.goto('/');
  await page.getByRole('link', { name: 'Създай профил' }).click();
  await page.getByRole('textbox', { name: 'Имейл' }).fill(email);
  await page.getByRole('textbox', { name: 'Парола' }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /^Приемам общите условия/ }).click();
  await page.getByRole('button', { name: 'Създай профил' }).click();
  await expect(page.getByRole('heading', { name: 'Провери имейла си' })).toBeVisible();
  const token = await tokenFromMail(email);
  await page.goto(`/verify-email?token=${token}`);
  await expect(page.getByRole('heading', { name: 'Имейлът е потвърден' })).toBeVisible();
  await signIn(page, email);
  return email;
}

/**
 * How a journey moves between screens. `reload` is a full page load (the default return of the person, the newest open
 * year); `app` is navigation inside the app, which keeps the return picked on Home (needed for any other year).
 */
export type Navigation = 'reload' | 'app';

export async function go(page: Page, route: string, nav: Navigation): Promise<void> {
  if (nav === 'reload') await page.goto(route);
  else await goInAppSurely(page, route);
}

/**
 * goInApp, but sure the screen changed: a popstate sent while the router is still settling after the last screen is
 * dropped (the URL changes, the old screen stays), so the event is sent again until the page content differs.
 */
async function goInAppSurely(page: Page, route: string): Promise<void> {
  const before = await page.locator('body').innerText();
  await goInApp(page, route);
  for (let i = 0; i < 4; i += 1) {
    try {
      await expect
        .poll(async () => page.locator('body').innerText(), { timeout: 3000 })
        .not.toBe(before);
      return;
    } catch {
      await page.evaluate(() => dispatchEvent(new PopStateEvent('popstate')));
    }
  }
}

/** The return of a tax year of this account, from the BFF. */
export async function caseOfYear(
  page: Page,
  year: number,
): Promise<{ id: string; currency: string }> {
  const cases = await bff<{ id: string; taxYear: number; currency: string }[]>(
    page,
    '/api/v1/cases',
  );
  const found = cases.find((c) => c.taxYear === year);
  expect(found, `the account has a case for ${year}`).toBeDefined();
  return found!;
}

/**
 * Opens the return of `year` from Home: starts it first when it is only offered ("Start a return": `start-BG-<year>`),
 * then opens its row. The other screens then work on this return until another is chosen.
 */
export async function openReturn(page: Page, year: number): Promise<void> {
  await page.goto('/');
  const open = page.getByTestId(`open-return-BG-${year}`);
  const start = page.getByTestId(`start-BG-${year}`);
  await expect(
    open.or(start),
    `Home offers a ${year} return (open year in the pack registry)`,
  ).toBeVisible();
  if (await start.isVisible()) {
    await start.click();
    await expect(open).toBeVisible();
  }
  await open.click();
  // Home rows have progress bars too: wait until the questionnaire route is really open and quiet, or a later
  // in-app navigation races with the redirect of the questionnaire to its current question
  await page.waitForURL((url) => url.pathname !== '/');
  await expect(page.getByRole('progressbar')).toBeVisible();
  await page.waitForLoadState('networkidle');
}

// ---- questionnaire

/** Employee with two children, up to the done screen; the first screen (S1) is already open. */
export async function answerEmployeeWithChildren(page: Page): Promise<void> {
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page); // E4 yes, E5 no
  await pick(page, 'Не'); // S4
  await pick(page, 'Да'); // S3 (children)
  await pick(page, 'Не, аз ще го ползвам'); // L1
  await pick(page, 'Не'); // L2 (no child with a disability)
  await answerRemaining(page);
}

/** Freelancer on a civil contract, self-insured, paid by private people, no advance tax; the first screen (S1) is open. */
export async function answerCivilFreelancer(page: Page, income: string): Promise<void> {
  await tick(page, 'Свободна практика или граждански договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await tick(page, 'Граждански договори'); // F1
  await proceed(page);
  await tick(page, 'Частни лица'); // F2
  await proceed(page);
  await pick(page, 'Да'); // F3 pays own social security
  await pick(page, 'Пенсия и здраве'); // F3A
  await pick(page, 'Не'); // F4 no advance tax
  await typeAnswer(page, income); // F5
  await pick(page, 'Не, върху друга сума'); // F6A
  await typeAnswer(page, '1000'); // F6 monthly insurable income
  await typeAnswer(page, '12'); // F7 months
  await pick(page, 'Не'); // S4
  await pick(page, 'Не'); // S3 (children)
  await answerRemaining(page);
}

/** "No" to every remaining single-choice question until the section is done. */
async function answerRemaining(page: Page): Promise<void> {
  const done = page.getByRole('heading', { name: 'Готово с този раздел' });
  for (let i = 0; i < 30; i += 1) {
    if (await done.isVisible()) return;
    await pick(page, 'Не');
  }
  await expect(done).toBeVisible();
}

// ---- documents and details

/** Types the employer certificate by hand (the tile's "I don't have it"). Amounts are decimal strings. */
export async function typeEmployerCertificate(
  page: Page,
  h: Household,
  v: { year: number; income: string; withheld: string },
  nav: Navigation,
): Promise<void> {
  await go(page, '/documents', nav);
  await page
    .getByRole('button', { name: /^Служебна бележка от работодател/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Нямам го' }).click();
  const values: Record<string, string> = {
    'Работодател (наименование/име)': 'Test Employer',
    'ЕИК/Служебен № от регистъра на НАП на работодателя': h.eik,
    'ЕГН/ЛН/ЛНЧ': h.person.egn,
    Година: String(v.year),
    'Облагаем доход (колона 5)': v.income,
    'Общ размер на удържания данък за доходите от трудови правоотношения (ред 20)': v.withheld,
  };
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  // the sheet closes on click; the next screen must not load before the save is stored (it would read the old case version)
  const stored = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/documents\/[^/]+\/manual$/.test(r.url()),
  );
  await page.getByRole('button', { name: 'Запази' }).click();
  expect((await stored).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Запази' })).toBeHidden();
}

const childField = (page: Page, index: number, name: string) =>
  page.getByTestId(`child-${index}-${name}`);

/** "Your details" of the account holder (synthetic), tax residence Bulgaria, with the children when there are any. */
export async function fillDetails(
  page: Page,
  h: Household,
  nav: Navigation,
  withChildren: boolean,
): Promise<void> {
  await go(page, '/details', nav);
  await expect(page.getByTestId('details-title')).toBeVisible();
  await page.getByTestId('details-firstName').fill('Тест');
  await page.getByTestId('details-lastName').fill('Тестов');
  await page.getByTestId('details-egn').fill(h.person.egn);
  await page.getByTestId('details-address').fill('гр. София, ул. Тест 1');
  await page.getByTestId('details-iban').fill(h.person.iban);
  await page.getByTestId('details-residence-BG').click();
  if (withChildren) {
    for (const [i, child] of h.children.entries()) {
      await page.getByTestId('children-add').click();
      await childField(page, i, 'firstName').fill(child.firstName);
      await childField(page, i, 'lastName').fill('Тестов');
      await childField(page, i, 'personalId').fill(child.egn);
      await childField(page, i, 'residence-BG').click();
      await childField(page, i, 'role-parent').click();
      await childField(page, i, 'notInStateCare').click();
    }
  }
  await page.getByTestId('details-save').click();
  await expect(page).toHaveURL(/\/(finish|review)/);
}

// ---- review and the prepared return

/** What the BFF says about one return on the review screen (contracts/openapi/bff.yaml, Review). */
export interface ReviewJson {
  case: { id: string; taxYear: number; currency: string };
  result: { kind: 'refund' | 'pay' | 'zero'; amount: string };
  cards: { id: string; lines: { code: string; value: string }[] }[];
  warnings: { code: string; ackRequired: boolean; blocking: boolean }[];
  canPrepare: boolean;
  preparation: { id: string } | null;
}

/** The decimal string of one review line (step of the computation), or undefined. */
export function lineValue(review: ReviewJson, code: string): string | undefined {
  return review.cards.flatMap((c) => c.lines).find((l) => l.code === code)?.value;
}

/** "1234.5" -> "1 234,50" as the app and the forms write it (space as group separator, comma as decimal mark). */
export function bgNumber(decimal: string): string {
  const [whole = '0', fraction = ''] = decimal.replace(/^-/, '').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const sign = decimal.startsWith('-') ? '-' : '';
  return `${sign}${grouped},${fraction.padEnd(2, '0')}`;
}

/** The amount as one screen or form prints it: "6 135,50 €" or "12 000,00 лв.". */
export const printed = (decimal: string, currency: Currency): string =>
  `${bgNumber(decimal)} ${SYMBOL[currency]}`;

/** Text with every kind of space gone: robust against how a screen or a PDF splits an amount into pieces. */
export const flat = (text: string): string => text.replace(/[\s\u00a0\u202f]+/g, '');

/** Every amount with a currency sign in the text ("1 200,00 лв.", "213,55 €"), spaces normalised. */
export function moneyTokens(text: string): string[] {
  const normal = text.replace(/[\s\u00a0\u202f]+/g, ' ');
  return [...normal.matchAll(/-?\d(?:[\d ]*\d)?,\d{2} ?(?:€|лв\.)/g)].map((m) => m[0]);
}

/** Ticks every warning the review wants acknowledged, then prepares; returns once the prepared screen is open. */
export async function reviewAndPrepare(page: Page, nav: Navigation): Promise<void> {
  await go(page, '/review', nav);
  await expect(page.getByTestId('review-title')).toBeVisible();
  await expect(page.getByTestId('review-result')).toBeVisible();
  const acks = page.getByTestId(/^ack-/);
  for (let i = 0, n = await acks.count(); i < n; i += 1) await acks.nth(i).click();
  const prepare = page.getByTestId('review-prepare');
  await expect(prepare).toBeEnabled();
  await prepare.click();
  await expect(page).toHaveURL(/\/prepared\?/);
  await expect(page.getByTestId('prepared-title')).toBeVisible();
}

/** The PDF of the prepared return the prepared screen is on, as page texts. */
export async function preparedPdfText(page: Page): Promise<string[]> {
  const url = new URL(page.url());
  const pdf = await page.request.get(
    `${BFF}/api/v1/cases/${url.searchParams.get('case')}/preparations/${url.searchParams.get('preparation')}/form.pdf`,
  );
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  const body = await pdf.body();
  expect(body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  return pdfPagesText(body);
}

/** The BFF review of a return, read from inside the page like the app does. */
export function reviewOf(page: Page, caseId: string): Promise<ReviewJson> {
  return bff<ReviewJson>(page, `/api/v1/cases/${caseId}/review`);
}

/** The text of the review screen's amounts: the result card and every line. */
export async function reviewAmountsText(page: Page): Promise<string> {
  const parts = [
    ...(await page.getByTestId('review-result').allInnerTexts()),
    ...(await page.getByTestId(/^line-/).allInnerTexts()),
  ];
  return parts.join('\n');
}

/**
 * Collects the `currency` values of the BFF answers about a case (the case, its interview, missing, details and review),
 * per case id, while the journey runs. Call before the first navigation; read `seen` at the end.
 */
export function watchCaseCurrencies(page: Page): { seen: Map<string, Set<string>> } {
  const seen = new Map<string, Set<string>>();
  page.on('response', (response) => {
    const id =
      /\/api\/v1\/cases\/([0-9a-f-]{36})(?:\/(?:review|interview|missing|details))?(?:\?|$)/.exec(
        response.url(),
      )?.[1];
    if (!id || !(response.headers()['content-type'] ?? '').includes('json')) return;
    void response
      .text()
      .then((text) => {
        const found = seen.get(id) ?? new Set<string>();
        for (const m of text.matchAll(/"currency"\s*:\s*"([A-Z]{3})"/g)) found.add(m[1]!);
        seen.set(id, found);
      })
      .catch(() => undefined); // a body that is gone (redirect, navigation) says nothing
  });
  return { seen };
}

// ---- what the rule packs must give (computed by hand from rulepacks/BG/<year>/parameters.yaml)

/**
 * Employee with two children, one employer certificate (column 5 and row 20 typed by hand, no contributions), no other
 * relief, the parent claims the children relief in full (L1), no cashless credit (L8 no).
 *
 * 2026 (EUR, parameters.yaml relief.children.two = 6135.50): base 24000.00 - 6135.50 = 17864.50; tax 10% = 1786.45;
 * withheld 2000.00; result -213.55, a refund of 213.55 EUR.
 * 2025 (BGN, relief.children.two = 12000): base 24000.00 - 12000 = 12000.00; tax 1200.00; withheld 2000.00;
 * result -800.00, a refund of 800.00 BGN.
 */
export const EMPLOYEE_INCOME = { income: '24000.00', withheld: '2000.00' };
export const EMPLOYEE_RESULT: Record<
  Currency,
  { relief: string; taxable: string; due: string; refund: string }
> = {
  EUR: { relief: '6135.50', taxable: '17864.50', due: '1786.45', refund: '213.55' },
  BGN: { relief: '12000.00', taxable: '12000.00', due: '1200.00', refund: '800.00' },
};

/** The review of the employee return, from the BFF and as the screen prints it: amounts, lines and currency. */
export async function expectEmployeeReview(
  page: Page,
  review: ReviewJson,
  currency: Currency,
): Promise<void> {
  const want = EMPLOYEE_RESULT[currency];
  expect(review.case.currency).toBe(currency);
  expect(review.result).toMatchObject({ kind: 'refund', amount: want.refund });
  expect(lineValue(review, 'relief.children')).toBe(want.relief);
  expect(lineValue(review, 'base.total')).toBe(EMPLOYEE_INCOME.income);
  expect(lineValue(review, 'base.taxable')).toBe(want.taxable);
  expect(lineValue(review, 'tax.due')).toBe(want.due);

  const amount = page.getByTestId('review-result-amount');
  await expect(amount).toBeVisible();
  expect(flat(await amount.innerText())).toBe(flat(printed(want.refund, currency)));
  const lines: [string, string][] = [
    ['relief.children', want.relief],
    ['base.taxable', want.taxable],
    ['tax.due', want.due],
  ];
  for (const [code, value] of lines) {
    const row = page.getByTestId(`line-${code}`);
    await expect(row).toBeVisible();
    expect(flat(await row.innerText())).toContain(flat(printed(value, currency)));
  }
}

/**
 * Part IV of the prepared PDF: sum of the bases (row 1), reliefs (2), tax base (3), tax (4), taxes withheld (6) and the
 * overpaid amount (row 12, cut down to whole units: "213,xx" for 213.55). Compared with every space removed, because
 * the PDF text splits amounts into pieces.
 */
export function expectEmployeePdf(pages: string[], currency: Currency): void {
  const want = EMPLOYEE_RESULT[currency];
  const text = flat(pages.join(' '));
  const sign = SYMBOL[currency];
  for (const value of [
    EMPLOYEE_INCOME.income,
    want.relief,
    want.taxable,
    want.due,
    EMPLOYEE_INCOME.withheld,
  ]) {
    expect(text, `the PDF prints ${printed(value, currency)}`).toContain(
      flat(printed(value, currency)),
    );
  }
  const whole = want.refund.split('.')[0]!;
  expect(text).toMatch(new RegExp(`${whole},\\d\\d${sign.replace('.', '\\.')}`));
}

/** Every amount with a currency sign in the text is in `currency`, and there is at least one. */
export function expectOnlyCurrency(text: string, currency: Currency, what: string): void {
  const tokens = moneyTokens(text);
  expect(tokens.length, `${what} shows amounts`).toBeGreaterThan(0);
  const other = tokens.filter((t) => !t.endsWith(SYMBOL[currency]));
  expect(other, `${what}: amounts not in ${currency}`).toEqual([]);
}

/**
 * Opens the review of the employee return (`nav`), checks the BFF review and the screen in `currency`, and that the other
 * currency's relief amount is nowhere on the screen. Does not prepare.
 */
export async function checkEmployeeReviewScreen(
  page: Page,
  caseId: string,
  currency: Currency,
  nav: Navigation,
): Promise<void> {
  await go(page, '/review', nav);
  await expect(page.getByTestId('review-title')).toBeVisible();
  const review = await reviewOf(page, caseId);
  expect(review.canPrepare).toBe(true);
  await expectEmployeeReview(page, review, currency);
  const shown = await reviewAmountsText(page);
  expectOnlyCurrency(shown, currency, `the ${currency} review screen`);
  const other: Currency = currency === 'EUR' ? 'BGN' : 'EUR';
  expect(flat(shown), `no ${other} amount on the ${currency} review`).not.toContain(
    flat(printed(EMPLOYEE_RESULT[other].relief, other)),
  );
}

/** Answers the questionnaire as an employee with two employers who made donations, up to the done screen. */
export async function answerAsEmployeeWithDonations(page: Page): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  for (let i = 0; i < 30; i += 1) {
    const heading = await page.getByRole('heading', { level: 1 }).innerText();
    if (heading === 'Готово с този раздел') return;
    if (/големи заеми/i.test(heading)) await answerNothingAbroad(page);
    else if (/колко работодатели/i.test(heading)) await pick(page, '2');
    else if (/дарения/i.test(heading)) await pick(page, 'Да');
    else await pick(page, i === 0 ? 'Да' : 'Не');
  }
  throw new Error('the questionnaire did not end');
}
