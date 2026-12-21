import type { Page } from '@playwright/test';
import { expect, test } from '../base';

import { checkA11y } from '../a11y';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import {
  type FirmRecord,
  attachEvidence,
  makeAmlFile,
  makeClient,
  makeFirmFile,
  markConfidentialBehind,
  readRecord,
} from './files-world';
import { uiSignIn } from './identity';
import { type Firm, makeFirm } from './world';

/**
 * V30: the confidential-file controls of the firm documents screen (V26) in a real browser, web only. A partner marks a
 * file confidential after a confirmation (and may back out), sees the badge and the Share chip stay visible but off with
 * its reason, takes the mark away without being asked, attaches a file to the client's anti-money-laundering (AML) file
 * through the picker after a confirmation (then the mark cannot be taken away), and reads the 409 lines the screen has
 * for a mark that cannot go, a file that cannot be shared and a record that changed meanwhile. The service is read after
 * each step, so the screen is not the only witness. Everything is made through the services' APIs (files-world.ts and
 * world.ts), synthetic data only.
 *
 * The 409 lines need a screen that is out of date with the service: the file is changed behind the open page's back.
 * The service checks the version first, so for the two refusals that name a reason the request leaves with the current
 * version (the screen's copy is out of date, the request is not). The lines are matched in Bulgarian and in English.
 */
const SLOW = 900_000;
const LOADED = { timeout: 30_000 };

/** A text of the screen in both languages (the member's language decides which one the screen shows). */
const either = (bg: string, en: string) => new RegExp(`${bg}|${en}`);
const TEXT = {
  markAsks: either('контакта в портала', 'portal contact'),
  attachAsks: either('не може да се махне', 'cannot be removed'),
  badge: either('Поверителен', 'Confidential'),
  badgeEvidence: either('доказателство', 'evidence'),
  noShare: either('не се споделя', 'not shared with the client'),
  evidenceFixed: either('остава поверителен', 'stays confidential'),
  duplicate: either('вече е прикачен', 'already attached'),
  changed: either('Записът се промени', 'record changed'),
};

interface World {
  firm: Firm;
  client: FirmRecord;
  other: FirmRecord;
  aml: FirmRecord;
  files: Record<'mark' | 'evidence' | 'otherClient' | 'fixed' | 'staleMark' | 'share', FirmRecord>;
}

/** The firm, two client groups, one AML file for the first, and the files the steps work on. */
async function makeWorld(): Promise<World> {
  const firm = await makeFirm();
  const client = await makeClient(firm, 'Семейство Тестови А');
  const other = await makeClient(firm, 'Семейство Тестови Б');
  const aml = await makeAmlFile(firm, client);
  const files = {
    mark: await makeFirmFile(firm, client, 'mark.png'),
    evidence: await makeFirmFile(firm, client, 'evidence.png'),
    otherClient: await makeFirmFile(firm, other, 'other-client.png'),
    fixed: await makeFirmFile(firm, client, 'fixed.png'),
    staleMark: await makeFirmFile(firm, client, 'stale-mark.png'),
    share: await makeFirmFile(firm, client, 'share.png'),
  };
  // the last step starts from a file that already carries the firm's mark, so that the screen offers to take it away
  await markConfidentialBehind(firm, files.fixed);
  return { firm, client, other, aml, files };
}

const row = (page: Page, id: string) => page.getByTestId(`files-${id}`);

/** Opens the documents screen on a client group's files. */
async function openDocuments(page: Page, client: FirmRecord, first: FirmRecord): Promise<void> {
  await page.goto(`${APP_URL}/firm/documents`);
  await page.getByTestId(`doc-client-${client.id}`).click();
  await expect(row(page, first.id)).toBeVisible(LOADED);
}

const confidentialOn = async (w: World, file: FirmRecord) =>
  (await readRecord(w.firm, 'files', file.id)).data;

/** Marking asks first and says what stops; "Cancel" leaves the file as it was; the confirmed mark shows and is saved. */
async function markAfterConfirmation(page: Page, w: World): Promise<void> {
  const id = w.files.mark.id;
  await expect(page.getByTestId(`file-share-${id}`)).not.toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId(`file-unmark-${id}`)).toHaveCount(0);

  await page.getByTestId(`file-mark-${id}`).click();
  const ask = page.getByTestId(`confirm-file-mark-${id}`);
  await expect(ask).toBeVisible();
  await expect(ask).toContainText(TEXT.markAsks);
  await checkA11y(page, 'firm documents: confirmation of the confidential mark');
  await page.getByTestId(`confirm-file-mark-${id}-no`).click();
  await expect(ask).toBeHidden();
  await expect(page.getByTestId(`file-mark-${id}`)).toBeVisible();
  expect((await confidentialOn(w, w.files.mark)).confidential).not.toBe(true);

  await page.getByTestId(`file-mark-${id}`).click();
  await page.getByTestId(`confirm-file-mark-${id}-yes`).click();
  await expect(page.getByTestId(`file-confidential-${id}`)).toContainText(TEXT.badge, LOADED);
  const saved = await confidentialOn(w, w.files.mark);
  expect(saved.confidential).toBe(true);
  expect(saved.shared).not.toBe(true);
}

/** On a confidential file Share stays on the row but is off, and the line beside it says why. */
async function shareIsOffWithItsReason(page: Page, file: FirmRecord): Promise<void> {
  await expect(page.getByTestId(`file-share-${file.id}`)).toBeVisible();
  await expect(page.getByTestId(`file-share-${file.id}`)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId(`file-share-reason-${file.id}`)).toContainText(TEXT.noShare);
}

/** Taking the firm's own mark away needs no question; the file is not shared again by it. */
async function unmarkWithoutAsking(page: Page, w: World): Promise<void> {
  const id = w.files.mark.id;
  await page.getByTestId(`file-unmark-${id}`).click();
  await expect(page.getByTestId(`confirm-file-unmark-${id}`)).toHaveCount(0);
  await expect(page.getByTestId(`file-confidential-${id}`)).toHaveCount(0, LOADED);
  await expect(page.getByTestId(`file-mark-${id}`)).toBeVisible();
  await expect(page.getByTestId(`file-share-reason-${id}`)).toHaveCount(0);
  const saved = await confidentialOn(w, w.files.mark);
  expect(saved.confidential).not.toBe(true);
  expect(saved.shared).not.toBe(true);
}

/** Opens the evidence picker of a file and picks the client's AML file and what the file is in it. */
async function pickEvidence(page: Page, file: FirmRecord, aml: FirmRecord): Promise<void> {
  await page.getByTestId(`file-evidence-${file.id}`).click();
  await expect(page.getByTestId(`evidence-${file.id}`)).toBeVisible();
  await expect(page.getByTestId(`evidence-aml-${file.id}-${aml.id}`)).toBeVisible(LOADED);
  await expect(page.getByTestId(`evidence-attach-${file.id}`)).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await page.getByTestId(`evidence-aml-${file.id}-${aml.id}`).click();
  await page.getByTestId(`evidence-kind-${file.id}-id_card`).click();
  await expect(page.getByTestId(`evidence-attach-${file.id}`)).not.toHaveAttribute(
    'aria-disabled',
    'true',
  );
}

/** Attaching asks first and says the mark cannot be taken away; afterwards the file is evidence and fixed. */
async function attachAfterConfirmation(page: Page, w: World): Promise<void> {
  const file = w.files.evidence;
  await expect(page.getByTestId(`file-evidence-${file.id}`)).toBeVisible();
  await pickEvidence(page, file, w.aml);
  await checkA11y(page, 'firm documents: the evidence picker');
  await page.getByTestId(`evidence-attach-${file.id}`).click();
  const ask = page.getByTestId(`confirm-evidence-attach-${file.id}`);
  await expect(ask).toContainText(TEXT.attachAsks);
  await page.getByTestId(`confirm-evidence-attach-${file.id}-yes`).click();

  await expect(page.getByTestId(`evidence-${file.id}`)).toBeHidden(LOADED);
  await expect(page.getByTestId(`file-confidential-${file.id}`)).toContainText(
    TEXT.badgeEvidence,
    LOADED,
  );
  await expect(page.getByTestId(`file-conf-fixed-${file.id}`)).toBeVisible();
  await expect(page.getByTestId(`file-unmark-${file.id}`)).toHaveCount(0);
  await expect(page.getByTestId(`file-mark-${file.id}`)).toHaveCount(0);
  await shareIsOffWithItsReason(page, file);
  const saved = await confidentialOn(w, file);
  expect(saved.confidential).toBe(true);
  expect(saved.confidentialReason).toBe('aml_evidence');
}

/** The same file attached to the same AML file again: the service says so (409 `duplicate`). */
async function attachAgainIsRefused(page: Page, w: World): Promise<void> {
  const file = w.files.evidence;
  await pickEvidence(page, file, w.aml);
  await page.getByTestId(`evidence-attach-${file.id}`).click();
  await page.getByTestId(`confirm-evidence-attach-${file.id}-yes`).click();
  await expect(page.getByTestId('files-notice')).toContainText(TEXT.duplicate, LOADED);
}

/** A client without an AML file that takes evidence: the picker says so and attaching stays off. */
async function pickerWithoutAmlFile(page: Page, w: World): Promise<void> {
  const file = w.files.otherClient;
  await openDocuments(page, w.other, file);
  await page.getByTestId(`file-evidence-${file.id}`).click();
  await expect(page.getByTestId(`evidence-empty-${file.id}`)).toBeVisible(LOADED);
  await expect(page.getByTestId(`evidence-attach-${file.id}`)).toHaveAttribute(
    'aria-disabled',
    'true',
  );
}

/**
 * Lets the next write to `url` leave with the file's version as the service holds it now, whatever the screen's copy
 * says, so that the service's own reason (not the version check) is what answers.
 */
async function sendWithCurrentVersion(
  page: Page,
  w: World,
  file: FirmRecord,
  url: RegExp,
): Promise<void> {
  await page.route(url, async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.fallback();
    const now = await readRecord(w.firm, 'files', file.id);
    return route.continue({
      headers: { ...request.headers(), 'if-match': `"${String(now.version)}"` },
    });
  });
}

/** The three refusals the screen words: the mark that cannot go, a record that changed, a file that cannot be shared. */
async function refusalsAreWorded(page: Page, w: World): Promise<void> {
  const { fixed, staleMark, share } = w.files;
  await openDocuments(page, w.client, fixed);
  await expect(page.getByTestId(`file-unmark-${fixed.id}`)).toBeVisible();
  await expect(page.getByTestId(`file-mark-${staleMark.id}`)).toBeVisible();
  await expect(page.getByTestId(`file-share-${share.id}`)).not.toHaveAttribute(
    'aria-disabled',
    'true',
  );

  // behind the page's back: the first file becomes evidence, the other two get the firm's mark
  await attachEvidence(w.firm, await readRecord(w.firm, 'aml-files', w.aml.id), fixed);
  await markConfidentialBehind(w.firm, staleMark);
  await markConfidentialBehind(w.firm, share);

  await sendWithCurrentVersion(page, w, fixed, new RegExp(`/files/${fixed.id}/confidential$`));
  await page.getByTestId(`file-unmark-${fixed.id}`).click();
  await expect(page.getByTestId('files-notice')).toContainText(TEXT.evidenceFixed, LOADED);

  // the copy of the file is out of date and so is the request: the version check answers
  await page.getByTestId(`file-mark-${staleMark.id}`).click();
  await page.getByTestId(`confirm-file-mark-${staleMark.id}-yes`).click();
  await expect(page.getByTestId('files-notice')).toContainText(TEXT.changed, LOADED);

  await sendWithCurrentVersion(page, w, share, new RegExp(`/files/${share.id}$`));
  await page.getByTestId(`file-share-${share.id}`).click();
  await expect(page.getByTestId('files-notice')).toContainText(TEXT.noShare, LOADED);
  expect((await confidentialOn(w, share)).shared).not.toBe(true);
}

test.beforeEach(({ browserName: _browser }, info) => {
  test.skip(
    info.project.name !== 'desktop',
    'the firm documents screen is web only; its controls are the same at phone width (phone layout: firm/mobile-walkthrough.spec.ts)',
  );
});

test('confidential files: confirmations, the disabled Share chip, the evidence picker and the 409 lines', async ({
  page,
}) => {
  test.setTimeout(SLOW);
  const w = await makeWorld();
  await uiSignIn(page, w.firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  await openDocuments(page, w.client, w.files.mark);

  await test.step('mark confidential after a confirmation', () => markAfterConfirmation(page, w));
  await test.step('Share stays, off, with its reason', () =>
    shareIsOffWithItsReason(page, w.files.mark));
  await test.step('unmark without a question', () => unmarkWithoutAsking(page, w));
  await test.step('attach as evidence after a confirmation', () =>
    attachAfterConfirmation(page, w));
  await test.step('attaching twice is refused', () => attachAgainIsRefused(page, w));
  await test.step('no AML file that takes evidence', () => pickerWithoutAmlFile(page, w));
  await test.step('the 409 lines', () => refusalsAreWorded(page, w));
});
