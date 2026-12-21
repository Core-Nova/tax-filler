import { expect, test } from './base';

import { NETWORK, inviteAccountant, signedInContext, verifiedAccountant } from './accountant-world';
import { pinFlags, registerUser, signIn } from './fixtures';
import { audit, reportFindings, type Finding } from './mobile-audit';

/**
 * MB20: the accountant-mode screens on a phone-size web page (375 x 812, the `mobile` project; skipped on desktop), checked
 * like the other phone walkthroughs (mobile-audit.ts, MB12): sideways scroll, text cut off by its own box and tap targets
 * under 44 px, photographed when MB_SHOTS names a folder; axe runs on every new screen through the base fixture. The
 * accountant is the page of the test (phone size); the taxpayer who invites them is a second browser (a desktop-size
 * window, only used to send the invitation). Screens: the invitation as it opens from the mailed link, the same screen once
 * accepted, the client list with the one client, and the workspaces. Needs the dev admin of `dev-admins.env` (staff verify
 * the accountant) and the stack of the accountant network (accountant-network.spec.ts). Synthetic data only.
 */
const SLOW = 600_000;
const LOADED = { timeout: 30_000 };

test.beforeEach(({ browserName: _browser }, info) => {
  test.skip(
    info.project.name !== 'mobile',
    'the phone walkthrough runs on the mobile project only',
  );
});

test('accountant on a phone: invitation, clients and workspaces fit and can be tapped', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(SLOW);
  const findings: Finding[] = [];
  const taxpayerUser = await registerUser(request);
  const accountantUser = await verifiedAccountant(request);
  const taxpayer = await signedInContext(browser, taxpayerUser.email);
  try {
    const code = await inviteAccountant(taxpayer.page, accountantUser.email);

    await pinFlags(page, NETWORK);
    await signIn(page, accountantUser.email);
    await page.goto(`/accountant/invitations/accept?code=${code}`);
    await expect(page.getByTestId('accept-title')).toBeVisible(LOADED);
    await expect(page.getByTestId('accept-submit')).toBeVisible();
    findings.push(await audit(page, 'accountant-01-accept'));

    await page.getByTestId('accept-submit').click();
    await expect(page.getByTestId('accept-done')).toBeVisible(LOADED);
    findings.push(await audit(page, 'accountant-02-accept-done'));

    await page.getByTestId('accept-to-clients').click();
    await expect(page).toHaveURL(/\/accountant\/clients/, LOADED);
    await expect(page.getByTestId(/^client-[0-9a-f-]{36}$/)).toHaveCount(1, LOADED);
    findings.push(await audit(page, 'accountant-03-clients'));

    await page.goto('/accountant/workspaces');
    await expect(page.getByTestId('aw-title')).toBeVisible(LOADED);
    await expect(page.getByTestId('aw-workspaces').or(page.getByTestId('aw-none'))).toBeVisible(
      LOADED,
    );
    findings.push(await audit(page, 'accountant-04-workspaces'));
  } finally {
    await taxpayer.context.close();
  }
  // '' is the code field: the invitation code from the link is longer than the field and scrolls inside it, as any
  // long value in a text box does; the audit reads a text box's own text as empty
  reportFindings(findings, 'findings-accountant', ['']);
});
