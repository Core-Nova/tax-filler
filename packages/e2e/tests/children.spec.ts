import type { Page } from '@playwright/test';
import { BFF, PINNED_FLAGS, expect, test } from './fixtures';
import { Synthetic } from '../../test-data/src/index';
import {
  answerEmployerQuestions,
  giveHealthConsentOnStep,
  heading,
  interview,
  option,
  pick,
  proceed,
  startInterview,
  tick,
} from './helpers';
import { pdfPagesText, sheetText } from './pdfText';

// DX12a: the children of forms 2005 and 2006 are entered on "Your details" and the prepared return
// can be downloaded. Needs the local stack on the code of DX10 (filing-service with `children`,
// submission-service filling the 2005 sheet) and the web app with the children section.
// V38: a disabled child is health data (V13). The second test pins the client flag `consent.health_data` on and gives the
// consent on the step the app shows before the question, so it passes whether or not filing-service enforces the flag
// (`dev-stack --e2e` turns it on). The first test answers "no" and saves no health data, so it needs no consent.

const synthetic = new Synthetic(12);
const PERSON = synthetic.person();
const EIK = '123456786'; // synthetic company number with a valid check digit
const CHILD_FIRST_NAMES = ['Мила', 'Иво'];
const CHILD_EGNS = [
  synthetic.egn(new Date(Date.UTC(2017, 2, 9)), true),
  synthetic.egn(new Date(Date.UTC(2021, 10, 21)), false),
];

/**
 * Employee with children (S3 yes, the relief is claimed by this parent; L2 says whether a child is disabled), up to the
 * done screen. With `consent`, the health-data consent is given on the step that comes before L2 (client flag pinned on).
 */
async function answerAsEmployeeWithChildren(
  page: Page,
  disabledChild: boolean,
  consent = false,
): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page); // E4 yes, E5 no
  await pick(page, 'Не'); // S4
  await pick(page, 'Да'); // S3 (children)
  if (consent) {
    await option(page, 'Не, аз ще го ползвам', 'button').click(); // L1
    await giveHealthConsentOnStep(page);
  } else {
    await pick(page, 'Не, аз ще го ползвам'); // L1
  }
  if (consent && disabledChild)
    await pickOnceFilingHasTheConsent(page, 'Да'); // L2
  else await pick(page, disabledChild ? 'Да' : 'Не'); // L2 (a child with a disability?)
  for (let i = 3; i <= 9; i += 1) await pick(page, 'Не'); // L3 .. L9
  await page.getByRole('button', { name: /^Не, \d+ от \d+$/ }).click();
  await expect(page.getByRole('heading', { name: 'Готово с този раздел' })).toBeVisible();
}

/**
 * Taps a health answer right after the consent was given. The consent reaches filing through an event, a second or two
 * after identity recorded it; an answer sent before that is refused (403 `health_consent_required`) and the question
 * stays, so the tap is repeated, as a person would, until the question changes.
 */
async function pickOnceFilingHasTheConsent(page: Page, label: string): Promise<void> {
  const before = await heading(page).innerText();
  await expect(async () => {
    await option(page, label, 'button').click();
    await expect(heading(page)).not.toHaveText(before, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** Types the employer certificate by hand (the tile's "I don't have it"), as repeaters.spec does. */
async function typeEmployerCertificate(page: Page): Promise<void> {
  await page.goto('/documents');
  await page
    .getByRole('button', { name: /^Служебна бележка от работодател/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Нямам го' }).click();
  const values: Record<string, string> = {
    'Работодател (наименование/име)': 'Test Employer',
    'ЕИК/Служебен № от регистъра на НАП на работодателя': EIK,
    'ЕГН/ЛН/ЛНЧ': PERSON.egn,
    Година: '2026',
    'Облагаем доход (колона 5)': '24000',
    'Общ размер на удържания данък за доходите от трудови правоотношения (ред 20)': '2000',
  };
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('button', { name: 'Запази' }).click();
  await expect(page.getByRole('button', { name: 'Запази' })).toBeHidden();
}

const childField = (page: Page, index: number, name: string) =>
  page.getByTestId(`child-${index}-${name}`);

/** Your details of the account holder, with tax residence in Bulgaria. */
async function fillOwnDetails(page: Page): Promise<void> {
  await page.goto('/details');
  await expect(page.getByTestId('details-title')).toBeVisible();
  await page.getByTestId('details-firstName').fill('Тест');
  await page.getByTestId('details-lastName').fill('Тестов');
  await page.getByTestId('details-egn').fill(PERSON.egn);
  await page.getByTestId('details-address').fill('гр. София, ул. Тест 1');
  await page.getByTestId('details-iban').fill(PERSON.iban);
  await page.getByTestId('details-residence-BG').click();
}

/** Reviews, prepares and downloads the PDF of the prepared return; checks it is a PDF. */
async function prepareAndDownload(page: Page): Promise<Buffer> {
  await page.goto('/review');
  await expect(page.getByTestId('review-title')).toBeVisible();
  const acks = page.getByTestId(/^ack-/);
  for (let i = 0, n = await acks.count(); i < n; i += 1) await acks.nth(i).click();
  await page.getByTestId('review-prepare').click();
  await expect(page).toHaveURL(/\/prepared\?/);
  const url = new URL(page.url());
  const pdf = await page.request.get(
    `${BFF}/api/v1/cases/${url.searchParams.get('case')}/preparations/${url.searchParams.get('preparation')}/form.pdf`,
  );
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  const body = await pdf.body();
  expect(body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(body.length).toBeGreaterThan(2000);
  return body;
}

/** The 2005 sheet is there, pre-filled for the owner in person: both children, numbers whole, no "nothing entered" note. */
function expectSheet2005(pages: string[]): void {
  const sheet = sheetText(pages, '2005');
  expect(sheet, 'the PDF has the helper sheet of form 2005').not.toBeNull();
  expect(sheet).toContain('(чл. 22в, ал. 8 ЗДДФЛ)');
  expect(sheet).toContain('ПОМОЩЕН ЛИСТ');
  expect(sheet).not.toContain('Няма въведени данни за децата');
  expect(sheet).not.toContain('са променени след подготовката');
  for (const [i, first] of CHILD_FIRST_NAMES.entries()) {
    expect(sheet, `2005 sheet names child ${i + 1}`).toContain(first);
    expect(sheet, `2005 sheet shows the number of child ${i + 1} whole`).toContain(CHILD_EGNS[i]!);
  }
  expect(sheet).toContain(PERSON.egn);
  expect(sheet).not.toMatch(/\*{4,}/); // no masked number for the owner
}

/** Fills the open card of the child at `index`; `birthDate` only where the number is not an ЕГН. */
async function fillChild(page: Page, index: number, first: string, egn: string): Promise<void> {
  await childField(page, index, 'firstName').fill(first);
  await childField(page, index, 'lastName').fill('Тестов');
  await childField(page, index, 'personalId').fill(egn);
  await childField(page, index, 'residence-BG').click();
  await childField(page, index, 'role-parent').click();
  await childField(page, index, 'notInStateCare').click();
}

test('an employee enters two children on Your details and the prepared return carries the 2005 sheet', async ({
  page,
}) => {
  await answerAsEmployeeWithChildren(page, false);
  await typeEmployerCertificate(page);

  await fillOwnDetails(page);

  // the questionnaire says there are children: the section is there and asks for at least one
  await expect(page.getByRole('heading', { name: 'Деца' })).toBeVisible();
  await page.getByTestId('details-save').click();
  await expect(page.getByTestId('children-error')).toContainText('Добави поне едно дете');

  await page.getByTestId('children-add').click();
  await fillChild(page, 0, CHILD_FIRST_NAMES[0]!, CHILD_EGNS[0]!);
  await page.getByTestId('children-add').click();
  await fillChild(page, 1, CHILD_FIRST_NAMES[1]!, CHILD_EGNS[1]!);
  await expect(page.getByTestId('child-1-remove')).toHaveAccessibleName(
    'Премахни Дете 2: Иво Тестов',
  );

  await page.getByTestId('details-save').click();
  await expect(page).toHaveURL(/\/(finish|review)/);

  // stored: two children, numbers masked on the way back
  const id = (await interview(page)).case.id;
  const stored = await page.evaluate(
    async ({ base, caseId }) => {
      const res = await fetch(`${base}/api/v1/cases/${caseId}/details`, { credentials: 'include' });
      return res.json();
    },
    { base: BFF, caseId: id },
  );
  expect(stored.stored.taxResidence).toBe('BG');
  expect(stored.stored.children).toHaveLength(2);
  expect(stored.stored.children[0].personalId).toBe(`******${CHILD_EGNS[0]!.slice(-4)}`);
  expect(stored.stored.details['children.count']).toBe('2');

  // coming back shows the masked number; saving untouched keeps the stored one
  await page.goto('/details');
  await page.getByTestId('child-1-toggle').click();
  await expect(page.getByTestId('child-1-personalId')).toHaveValue(
    `******${CHILD_EGNS[1]!.slice(-4)}`,
  );
  await page.getByTestId('details-save').click();
  await expect(page).toHaveURL(/\/(finish|review)/);

  // prepared return: form 2005 pre-filled with both children, no 2006 sheet (no child with a disability)
  const pages = await pdfPagesText(await prepareAndDownload(page));
  expectSheet2005(pages);
  expect(sheetText(pages, '2006'), 'no 2006 sheet when no child is disabled').toBeNull();
});

test.describe('with the health-data consent', () => {
  test.use({ flags: { ...PINNED_FLAGS, 'consent.health_data': true } });

  test('with one disabled child the 2006 sheet lists only that child', async ({ page }) => {
    await answerAsEmployeeWithChildren(page, true, true);
    await typeEmployerCertificate(page);
    await fillOwnDetails(page);

    await page.getByTestId('children-add').click();
    await fillChild(page, 0, CHILD_FIRST_NAMES[0]!, CHILD_EGNS[0]!);
    await page.getByTestId('children-add').click();
    await fillChild(page, 1, CHILD_FIRST_NAMES[1]!, CHILD_EGNS[1]!);
    await childField(page, 1, 'disabled').click();
    await childField(page, 1, 'decisionNumber').fill('1234/2026');
    await childField(page, 1, 'decisionDate').fill('2026-02-10');
    await page.getByTestId('details-save').click();
    await expect(page).toHaveURL(/\/(finish|review)/);

    const pages = await pdfPagesText(await prepareAndDownload(page));
    expectSheet2005(pages);

    const sheet2006 = sheetText(pages, '2006');
    expect(sheet2006, 'the PDF has the helper sheet of form 2006').not.toBeNull();
    expect(sheet2006).toContain('(чл. 22г, ал. 7 ЗДДФЛ)');
    expect(sheet2006).toContain(CHILD_FIRST_NAMES[1]!);
    expect(sheet2006).toContain(CHILD_EGNS[1]!);
    expect(sheet2006).toContain('1234/2026');
    expect(sheet2006).not.toContain(CHILD_FIRST_NAMES[0]!);
    expect(sheet2006).not.toContain(CHILD_EGNS[0]!);
    expect(sheet2006!.match(/Част II\. Таблица \d/g)).toHaveLength(1);
  });
});
