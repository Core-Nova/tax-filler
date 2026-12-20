import { expect, test } from './base';
import { heading, startInterview } from './helpers';
import { audit, reportFindings, type Finding } from './mobile-audit';
import {
  EMPLOYEE_INCOME,
  answerEmployeeWithChildren,
  fillDetails,
  household,
  reviewAndPrepare,
  signUpAndSignIn,
  typeEmployerCertificate,
} from './journey';

/**
 * MB12: the taxpayer journey on a phone-size web page (375 x 812, the `mobile` project; skipped on desktop). Every main
 * screen is opened, then checked for sideways scroll, for text cut off by its own box and for tap targets under 44 px, and
 * photographed when MB_SHOTS names a folder (mobile-audit.ts). Synthetic data only. The report is
 * docs/testing/mobile-web-walkthrough-2026-12.md.
 */
test.beforeEach(({ browserName: _browser }, info) => {
  test.skip(
    info.project.name !== 'mobile',
    'the phone walkthrough runs on the mobile project only',
  );
});

test('taxpayer on a phone: every main screen fits and its controls can be tapped', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const h = household(7);
  const findings: Finding[] = [];

  await page.goto('/');
  await expect(page.getByTestId('welcome-title')).toBeVisible();
  findings.push(await audit(page, '01-welcome'));
  await signUpAndSignIn(page);
  findings.push(await audit(page, '02-home'));

  await startInterview(page);
  await expect(heading(page)).toContainText('2026');
  findings.push(await audit(page, '03-interview-first-question'));
  await answerEmployeeWithChildren(page);
  findings.push(await audit(page, '04-interview-done'));

  await typeEmployerCertificate(page, h, { year: 2026, ...EMPLOYEE_INCOME }, 'reload');
  findings.push(await audit(page, '05-documents'));
  await fillDetails(page, h, 'reload', true);
  await page.goto('/details');
  await expect(page.getByTestId('details-title')).toBeVisible();
  findings.push(await audit(page, '06-details'));
  await reviewAndPrepare(page, 'reload');
  findings.push(await audit(page, '07-prepared'));
  await page.goto('/review');
  await expect(page.getByTestId('review-title')).toBeVisible();
  findings.push(await audit(page, '08-review'));

  for (const [name, route] of [
    ['09-account', '/account'],
    ['10-account-security', '/account/security'],
    ['11-account-notifications', '/account/notifications'],
    ['12-account-phone', '/account/phone'],
    ['13-history', '/history'],
    ['14-help', '/help'],
    ['15-support', '/support'],
    ['16-data-access', '/data-access'],
  ] as const) {
    await page.goto(route);
    findings.push(await audit(page, name));
  }

  reportFindings(findings, 'findings-taxpayer');
});
