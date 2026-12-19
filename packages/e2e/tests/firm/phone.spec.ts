/* eslint-disable @typescript-eslint/no-explicit-any -- the services' JSON bodies are read field by field */
import type { Page } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { expect, test } from '../base';

import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { type Account, uiSignIn } from './identity';
import {
  type Firm,
  type Practice,
  Caller,
  SVC,
  inboundMail,
  makeFirm,
  makePractice,
  must,
} from './world';

/**
 * AF29: an accountant on a phone (375 x 812, the `mobile` project; the spec skips itself on the desktop project).
 * Today, then the Inbox item with its reply, then the calendar as an agenda with a meeting answered, and a screen that
 * stays on the web (ADR 0001) showing its "open on a computer" note. Synthetic data only, made through the services'
 * APIs (world.ts). Every screen is also checked for sideways scroll and for tap targets under 44 px.
 */
const SLOW = 600_000;
const LOADED = { timeout: 30_000 };
const MIN_TARGET = 44;

interface World {
  firm: Firm;
  practice: Practice;
  item: any;
  /** Absent while the firm calendar flag (`firm.calendar`) is off in the stack: the meeting call answers 404. */
  meetingId: string | null;
}
let world: Promise<World> | undefined;

/** The firm, its client group, one filed mail for accountant A and one meeting this week that accountant A is invited to. */
function worldOnce(): Promise<World> {
  world ??= (async () => {
    const firm = await makeFirm();
    const practice = await makePractice(firm);
    const { item } = await inboundMail(firm, practice);
    // test-quality: allow-clock the calendar day today, as the service shows it
    const day = new Date().toISOString().slice(0, 10);
    const partner = new Caller(SVC.work, firm.members.partner.tokens.accessToken);
    const made = await partner.create('/v1/calendar/meetings', {
      title: 'Sample planning call',
      start: `${day}T10:00:00Z`,
      end: `${day}T11:00:00Z`,
      timeZone: 'Europe/Sofia',
      attendees: [{ accountId: firm.members.accountantA.userId, kind: 'member' }],
      reminders: [15],
    });
    const meetingId = made.status === 404 ? null : (must(made, 'meeting').body.id as string);
    return { firm, practice, item, meetingId };
  })();
  return world;
}

const signInMember = (page: Page, account: Account) =>
  uiSignIn(page, account, LOGIN_START_URL, APP_ORIGIN_RE);

async function fitsThePhone(page: Page, what: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${what} scrolls sideways`).toBeLessThanOrEqual(1);
  const small = await page.evaluate((min) => {
    const found: string[] = [];
    for (const el of Array.from(
      document.querySelectorAll<HTMLElement>('button, [role="button"], [role="link"], a[href]'),
    )) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.height < min - 0.5 || box.width < min - 0.5) {
        found.push(
          `${el.getAttribute('data-testid') ?? el.textContent?.slice(0, 30)} ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
      }
    }
    return found;
  }, MIN_TARGET);
  expect(small, `${what}: tap targets under ${MIN_TARGET} px`).toEqual([]);
}

test.beforeEach(({ browserName: _browser }, info) => {
  test.skip(info.project.name !== 'mobile', 'the phone flows run on the mobile project only');
});

test(
  'Today, then an Inbox item: assigned to me, a reply to the client',
  { tag: '@smoke' },
  async ({ page }) => {
    test.setTimeout(SLOW);
    const { firm, item } = await worldOnce();
    await signInMember(page, firm.members.accountantA.account);

    await page.goto(`${APP_URL}/firm`);
    await expect(page.getByTestId('today-list')).toBeVisible(LOADED);
    await fitsThePhone(page, 'Today');

    await page
      .getByRole('tab', { name: /вход|inbox/i })
      .first()
      .click();
    // the Inbox opens on the "New" list; the item is assigned to accountant A, so it is under "Assigned to me"
    await expect(page.getByTestId('inbox-list-assigned-to-me')).toBeVisible(LOADED);
    await page.getByTestId('inbox-list-assigned-to-me').click();
    await expect(page.getByTestId('inbox-items')).toBeVisible(LOADED);
    await fitsThePhone(page, 'Inbox');

    // the row opens the item's record screen (Details tab), where the reply composer is
    await page.getByTestId(`row-${item.id}`).click();
    await expect(page.getByTestId('reply-composer')).toBeVisible(LOADED);
    await fitsThePhone(page, 'the Inbox item');

    const reply = `Благодарим, получихме фактурите ${randomInt(10_000)}.`;
    await page.getByTestId('reply-input').fill(reply);
    await page.getByTestId('reply-send').click();
    await expect(page.getByTestId('reply-input')).toHaveValue('', LOADED);
  },
);

test('the calendar opens as an agenda and a meeting is answered', async ({ page }) => {
  test.setTimeout(SLOW);
  const { firm, meetingId } = await worldOnce();
  test.skip(meetingId === null, 'the firm calendar flag is off in this stack');
  await signInMember(page, firm.members.accountantA.account);

  await page.goto(`${APP_URL}/firm/calendar`);
  await expect(page.getByTestId('cal-agenda')).toBeVisible(LOADED);
  await expect(page.getByTestId('cal-week')).toHaveCount(0);
  await fitsThePhone(page, 'the calendar agenda');

  await page.getByTestId(`cal-item-${meetingId}`).click();
  await expect(page.getByTestId('meeting-detail')).toBeVisible(LOADED);
  await fitsThePhone(page, 'the meeting');
  await page.getByTestId('meeting-answer-accepted').click();
  await expect(page.getByTestId('cal-agenda')).toBeVisible(LOADED);
});

test('a board stays on the web: the phone shows the note and the link to send', async ({
  page,
}) => {
  test.setTimeout(SLOW);
  const { firm } = await worldOnce();
  await signInMember(page, firm.members.partner.account);
  await page.goto(`${APP_URL}/firm/pipelines`);
  await expect(page.getByTestId('web-only-note')).toBeVisible(LOADED);
  await expect(page.getByTestId('web-only-url')).toContainText('/firm/pipelines');
  await fitsThePhone(page, 'the web-only note');
});
