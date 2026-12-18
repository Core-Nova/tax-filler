import { type Page, expect, test } from '@playwright/test';

import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { type Account, uiSignIn } from '../firm/identity';
import {
  type Firm,
  type Practice,
  Caller,
  SVC,
  inboundMail,
  makeFirm,
  makePractice,
  must,
} from '../firm/world';
import { FIXED_NOW, fixClock, snap, volatileText } from './support';

/**
 * Q05: visual baselines of the firm's key screens, phone and desktop: Today, Inbox, a client page and the calendar of
 * a partner. The firm, the client group and one filed mail are made through the services' APIs (firm/world.ts),
 * synthetic data only. The meeting sits on a fixed day (the browser clock is fixed to the week of it), so the calendar
 * does not move with the real date. Names made per run (the firm's, ids, times) are masked.
 */
const SLOW = 600_000;
const LOADED = { timeout: 30_000 };
const MEETING_DAY = FIXED_NOW.toISOString().slice(0, 10);

interface World {
  firm: Firm;
  practice: Practice;
  item: { id: string };
  meetingId: string | null;
}
const worlds = new Map<string, Promise<World>>();

/** One firm per project, made once: the filed mail and one meeting on the fixed day. */
function worldOf(project: string): Promise<World> {
  let made = worlds.get(project);
  if (!made) {
    made = (async () => {
      const firm = await makeFirm();
      const practice = await makePractice(firm);
      const { item } = await inboundMail(firm, practice);
      const partner = new Caller(SVC.work, firm.members.partner.tokens.accessToken);
      const meeting = await partner.create('/v1/calendar/meetings', {
        title: 'Sample planning call',
        start: `${MEETING_DAY}T10:00:00Z`,
        end: `${MEETING_DAY}T11:00:00Z`,
        timeZone: 'Europe/Sofia',
        attendees: [{ accountId: firm.members.accountantA.userId, kind: 'member' }],
        reminders: [15],
      });
      const meetingId =
        meeting.status === 404 ? null : (must(meeting, 'meeting').body.id as string);
      return { firm, practice, item, meetingId };
    })();
    worlds.set(project, made);
  }
  return made;
}

const signInMember = (page: Page, account: Account) =>
  uiSignIn(page, account, LOGIN_START_URL, APP_ORIGIN_RE);

/** Everything on the firm screens that differs from run to run. */
const firmVolatile = (page: Page) => [
  volatileText(page),
  page.getByTestId('firm-name'),
  page.locator('[data-testid^="avatar"]'),
];

test.describe.configure({ mode: 'serial' });
test.describe('firm', { tag: '@visual' }, () => {
  test('Today, Inbox and a client page', async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    const { firm, practice, item } = await worldOf(testInfo.project.name);
    await fixClock(page);
    await signInMember(page, firm.members.accountantA.account);

    await page.goto(`${APP_URL}/firm`);
    await expect(page.getByTestId('today-list')).toBeVisible(LOADED);
    await snap(page, 'firm-today', firmVolatile(page));

    await page.goto(`${APP_URL}/firm/inbox`);
    await expect(page.getByTestId('inbox-items')).toBeVisible(LOADED);
    await page.getByText(/^Мои \(/).click();
    await expect(page.getByTestId(`row-${item.id}`)).toBeVisible(LOADED);
    await snap(page, 'firm-inbox', firmVolatile(page));

    await page.goto(`${APP_URL}/firm/clients/${practice.client.id}`);
    await expect(page.getByText('Семейство Тестови').first()).toBeVisible(LOADED);
    await snap(page, 'firm-client', firmVolatile(page));
  });

  test('the calendar week of the meeting', async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    const { firm, meetingId } = await worldOf(testInfo.project.name);
    test.skip(meetingId === null, 'the firm calendar flag is off in this stack');
    await fixClock(page);
    await signInMember(page, firm.members.accountantA.account);
    await page.goto(`${APP_URL}/firm/calendar`);
    await expect(page.getByTestId(`cal-item-${meetingId}`)).toBeVisible(LOADED);
    await snap(page, 'firm-calendar', firmVolatile(page));
  });
});
