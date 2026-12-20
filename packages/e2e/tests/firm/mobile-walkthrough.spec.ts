import type { Page } from '@playwright/test';
import { expect, test } from '../base';

import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { type Finding, audit, reportFindings } from '../mobile-audit';
import { type Account, uiSignIn } from './identity';
import { makeFirm, makePractice } from './world';

/**
 * MB12 / R12: the firm and the client portal on a phone-size web page (`mobile` project only). A partner opens the main
 * firm screens from Today to the Team list, a client's contact opens every portal tab; each screen is checked for sideways
 * scroll, cut-off text and tap targets under 44 px, and photographed when MB_SHOTS names a folder (../mobile-audit.ts).
 * The firm and its client group are made through the services' APIs (world.ts), synthetic data only.
 */
const SLOW = 900_000;
const LOADED = { timeout: 30_000 };

const FIRM_SCREENS: [string, string][] = [
  ['/firm', 'firm-01-today'],
  ['/firm/inbox', 'firm-02-inbox'],
  ['/firm/clients', 'firm-03-clients'],
  ['/firm/calendar', 'firm-04-calendar'],
  ['/firm/more', 'firm-05-more'],
  ['/firm/pipelines', 'firm-06-pipelines'],
  ['/firm/documents', 'firm-07-documents'],
  ['/firm/billing', 'firm-08-billing'],
  ['/firm/time', 'firm-09-time'],
  ['/firm/reports', 'firm-10-reports'],
  ['/firm/team', 'firm-11-team'],
  ['/firm/settings', 'firm-12-settings'],
];

const PORTAL_SCREENS: [string, string][] = [
  ['/portal', 'portal-01-home'],
  ['/portal/documents', 'portal-02-documents'],
  ['/portal/messages', 'portal-03-messages'],
  ['/portal/invoices', 'portal-04-invoices'],
  ['/portal/proposals', 'portal-05-proposals'],
  ['/portal/account', 'portal-06-account'],
  ['/portal/more', 'portal-07-more'],
];

const signIn = (page: Page, account: Account) =>
  uiSignIn(page, account, LOGIN_START_URL, APP_ORIGIN_RE);

test.beforeEach(({ browserName: _browser }, info) => {
  test.skip(
    info.project.name !== 'mobile',
    'the phone walkthrough runs on the mobile project only',
  );
});

test('firm partner and a client contact on a phone: every main screen fits and can be tapped', async ({
  page,
}) => {
  test.setTimeout(SLOW);
  const firm = await makeFirm();
  const practice = await makePractice(firm);
  const findings: Finding[] = [];

  await signIn(page, firm.members.partner.account);
  for (const [route, name] of FIRM_SCREENS) {
    await page.goto(`${APP_URL}${route}`);
    await expect(
      page.getByTestId('firm-title').or(page.getByTestId('today-list')).first(),
    ).toBeVisible(LOADED);
    findings.push(await audit(page, name));
  }

  await page.context().clearCookies();
  await signIn(page, practice.contact.account);
  await page.goto(APP_URL);
  await expect(page).toHaveURL(/\/portal$/, LOADED);
  for (const [route, name] of PORTAL_SCREENS) {
    await page.goto(`${APP_URL}${route}`);
    await expect(page.getByTestId('firm-title')).toBeVisible(LOADED);
    findings.push(await audit(page, name));
  }
  // MB13: the phone bar has five tabs (Proposals and Account sit under More), so no label is on a known-clipped list
  reportFindings(findings, 'findings-firm');
});
