import type { Page } from '@playwright/test';
import { bffCall } from './bffcall';
import { IS_CLUSTER } from './env';
import { expect, PINNED_FLAGS, test } from './fixtures';
import { codeTextedTo, ensureTextSink, postStop, syntheticNumber } from './text-sink';

/**
 * AF21 "Phone and texts" (/account/phone), both projects: add a number, enter the texted code, switch Viber on, stop
 * texts and allow them again; then a signed STOP from the vendor shows on the screen. The code is read from the
 * spec's own SMS sink (text-sink.ts); the run needs the flags and the provider settings of the README ("Phone and
 * texts"). Synthetic numbers only (+44 7700 900xxx).
 */
test.use({ flags: { ...PINNED_FLAGS, 'identity.phone_number': true } });

// The development-only value `dev-stack --e2e` gives notification-service (scripts/lib/dev-stack-env.mjs); the
// environment wins, and the cluster never gets a default.
const TEXT_EVENTS_SECRET =
  process.env.E2E_TEXT_EVENTS_SECRET ?? (IS_CLUSTER ? '' : 'e2e-text-events-secret');

test.beforeAll(async () => {
  test.skip(IS_CLUSTER, 'the SMS sink is on this machine; the cluster has no test text provider');
  await ensureTextSink();
});

/** Skips when identity-service runs with identity.phone_number off (the BFF relays its 404). */
async function skipUnlessPhoneOn(page: Page): Promise<void> {
  const status = (await bffCall(page, 'GET', '/api/v1/account/phone')).status;
  test.skip(
    status === 404,
    'identity.phone_number is off in identity-service (IDENTITY_FLAGS_ENABLED)',
  );
  expect(status).toBe(200);
}

/** The text settings as the server keeps them. */
async function textSettings(
  page: Page,
): Promise<{ viberOptIn: boolean; stopped: boolean; hasPhone: boolean }> {
  const reply = await bffCall(page, 'GET', '/api/v1/notifications/preferences/texts');
  expect(reply.status).toBe(200);
  return reply.body as { viberOptIn: boolean; stopped: boolean; hasPhone: boolean };
}

/** Opens "Phone and texts" from the account screen, the way a person gets there. */
async function openPhoneScreen(page: Page): Promise<void> {
  await page.goto('/account');
  await page.getByTestId('open-phone').click();
  await expect(page).toHaveURL(/\/account\/phone$/);
  await expect(page.getByTestId('phone-title')).toBeVisible();
}

/** Types the number and asks for a code; answers the recent-sign-in prompt with the password if it comes. */
async function sendCode(page: Page, typed: string, password: string): Promise<void> {
  await page.getByTestId('phone-number').fill(typed);
  await page.getByTestId('phone-send').click();
  const codeForm = page.getByTestId('phone-code-form');
  const prompt = page.getByTestId('reauth-prompt');
  await expect(codeForm.or(prompt)).toBeVisible();
  if (await prompt.isVisible()) {
    await page.getByTestId('reauth-password').fill(password);
    await page.getByTestId('reauth-confirm').click();
  }
  await expect(codeForm).toBeVisible();
}

test('phone and texts: add a number, confirm the texted code, Viber on, stop and allow texts', async ({
  page,
  user,
}) => {
  await skipUnlessPhoneOn(page);
  const number = syntheticNumber();
  await openPhoneScreen(page);

  // no number yet: Viber and "Stop texts" wait for a confirmed one
  await expect(page.getByTestId('phone-form')).toBeVisible();
  await expect(page.getByTestId('phone-viber')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('phone-viber-needs')).toBeVisible();
  await expect(page.getByTestId('phone-stop-needs')).toBeVisible();

  // the number as a person types it; the code comes by SMS (the sink)
  // test-quality: allow-clock only texts that arrive after this moment count
  const asked = Date.now();
  await sendCode(page, number.typed, user.password);
  await expect(page.getByTestId('phone-pending')).toContainText(number.e164.slice(-3));
  const code = await codeTextedTo(number.e164, asked);

  // a wrong code is refused, the right one confirms the number
  const wrong = code === '000000' ? '111111' : '000000';
  await page.getByTestId('phone-code').fill(wrong);
  await page.getByTestId('phone-confirm').click();
  await expect(
    page.getByText('Кодът не е верен или е изтекъл. Провери го или поискай нов.'),
  ).toBeVisible();
  await page.getByTestId('phone-code').fill(code);
  await page.getByTestId('phone-confirm').click();
  await expect(page.getByTestId('phone-verified')).toBeVisible();
  await expect(page.getByTestId('phone-verified-line')).toContainText(
    `${number.e164.slice(0, 4)} ••• ••• ${number.e164.slice(-3)}`,
  );
  expect((await bffCall(page, 'GET', '/api/v1/account/phone')).body).toMatchObject({
    number: number.e164,
    verified: true,
  });

  // Viber on: the switch says so, the server keeps it, and a reload shows it again
  await expect(page.getByTestId('phone-viber-needs')).toHaveCount(0);
  await page.getByTestId('phone-viber').click();
  await expect(page.getByTestId('phone-viber')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await textSettings(page)).viberOptIn).toBe(true);
  await page.reload();
  await expect(page.getByTestId('phone-viber')).toHaveAttribute('aria-checked', 'true');

  // stop texts, then allow them again
  await page.getByTestId('phone-stop').click();
  await expect(page.getByTestId('phone-stopped-note')).toBeVisible();
  await expect(page.getByTestId('phone-stop')).toHaveText('Разреши СМС-ите отново');
  expect((await textSettings(page)).stopped).toBe(true);
  await page.getByTestId('phone-stop').click();
  await expect(page.getByTestId('phone-stopped-note')).toHaveCount(0);
  await expect(page.getByTestId('phone-stop')).toHaveText('Спри СМС-ите');
  expect(await textSettings(page)).toMatchObject({
    viberOptIn: true,
    stopped: false,
    hasPhone: true,
  });
});

test('phone and texts: a signed STOP from the text vendor shows as stopped, and the person can allow texts again', async ({
  page,
  user,
}) => {
  test.skip(
    !TEXT_EVENTS_SECRET,
    'set E2E_TEXT_EVENTS_SECRET to the NOTIFICATION_TEXT_EVENTS_SECRET of the stack (a cluster has no default)',
  );
  await skipUnlessPhoneOn(page);
  const number = syntheticNumber();
  await openPhoneScreen(page);
  // test-quality: allow-clock only texts that arrive after this moment count
  const asked = Date.now();
  await sendCode(page, number.typed, user.password);
  await page.getByTestId('phone-code').fill(await codeTextedTo(number.e164, asked));
  await page.getByTestId('phone-confirm').click();
  await expect(page.getByTestId('phone-verified')).toBeVisible();

  // a forged STOP is refused; the signed one stops texts to the number
  expect(await postStop('not the secret', number.e164)).toBe(401);
  expect(await postStop(TEXT_EVENTS_SECRET, number.e164)).toBe(202);
  await page.reload();
  await expect(page.getByTestId('phone-stopped-note')).toBeVisible();
  expect((await textSettings(page)).stopped).toBe(true);

  // only the person switches texts on again
  await page.getByTestId('phone-stop').click();
  await expect(page.getByTestId('phone-stopped-note')).toHaveCount(0);
  expect((await textSettings(page)).stopped).toBe(false);
});
