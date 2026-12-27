import { expect, test } from '../base';

import { checkA11y } from '../a11y';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { pinFlags } from '../fixtures';
import { makeClient } from './files-world';
import { api, uiSignIn } from './identity';
import { Caller, SVC, eventually, idem, makeFirm, must } from './world';

/**
 * AX07 in a real browser, at desktop and phone size: a partner makes an automation rule in the settings, a colleague is
 * given a job, and the rule's notice is in that colleague's inbox with the link to the job. The rule belongs to
 * work-service and the notice to the catalogue of notification-service, so only a run through both shows that they agree.
 */
const LOADED = { timeout: 30_000 };
/** What the colleague is told: the rule's notice and the one every new job brings (AX11). */
const EXPECTED = ['work.automation', 'work.job.assigned'];

interface Notice {
  eventKey: string;
  path: string;
}

interface Rule {
  data: { trigger: { event: string } };
}

test('a rule made in the settings reaches the person who does the work', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const firm = await makeFirm();
  const { partner, accountantA } = firm.members;
  const client = await makeClient(firm, 'Семейство Тестови Правила');
  const work = new Caller(SVC.work, partner.tokens.accessToken);

  await pinFlags(page, { 'firm.workspace_frame': true });
  await uiSignIn(page, partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  await page.goto(`${APP_URL}/firm/settings/automations`);
  await page.getByTestId('rule-new').click(LOADED);
  await expect(page.getByTestId('rule-event-deadline.due_soon')).toBeVisible();
  await page.getByTestId('rule-name').fill('Напомни за новата задача');
  await page.getByTestId('rule-event-job.assigned').click();
  await checkA11y(page, `automation-rule-${testInfo.project.name}`);
  await page.getByTestId('rule-save').click();
  await expect(page.getByTestId('rule-form')).toHaveCount(0, LOADED);
  const rules = must(await work.get('/v1/automations'), 'rules').body as { items: Rule[] };
  expect(rules.items.map((r) => r.data.trigger.event)).toEqual(['job.assigned']);

  const job = must(
    await work.create('/v1/jobs', {
      title: 'Месечно ДДС',
      clientId: client.id,
      entityId: idem(),
      serviceKey: 'vat_monthly',
      preparerId: accountantA.userId,
    }),
    'job',
  ).body as { id: string };
  const notices = await eventually('the notices of the job and of the rule', async () => {
    const inbox = await api(
      SVC.bff,
      accountantA.tokens.accessToken,
      'GET',
      '/api/firm/v1/notifications/inbox',
    );
    const { items } = must(inbox, 'inbox').body as { items: Notice[] };
    const both = items.filter((n) => EXPECTED.includes(n.eventKey));
    return both.length === EXPECTED.length ? both : undefined;
  });
  expect(new Set(notices.map((n) => n.eventKey))).toEqual(new Set(EXPECTED));
  for (const notice of notices) expect(notice.path).toBe(`/firm/jobs/${job.id}`);
});
