import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { Synthetic } from '../../test-data/src/index';
import { BFF, expect, test } from './fixtures';
import {
  answerEmployerQuestions,
  answerNothingAbroad,
  pick,
  proceed,
  startInterview,
  tick,
} from './helpers';

/**
 * P04, the log audit. One journey with values nobody else uses (names, EGN, address, IBAN, amounts, an
 * e-mail address with a random tag): sign up, answers, a typed document, "Your details", the prepared return,
 * a password-reset request, the data export. Afterwards `scripts/log-audit.mjs` scans every service's log for
 * those markers and for EGN, IBAN, e-mail and card patterns, and the spec fails when it finds any (it prints
 * service, line and kind, never a value).
 *
 * The logs come from `pnpm dev:stack -- --logs` (folder `.dev-logs`, or `LOG_AUDIT_DIR`) or from a combined
 * stack output saved to a file (`LOG_AUDIT_FILE`, lines prefixed `[service] `). Without a log source the
 * journey still runs and writes the markers to `.dev-logs/audit-markers.json` for a later `node scripts/log-audit.mjs`;
 * with `LOG_AUDIT_REQUIRE=1` a missing log source fails the spec. Desktop project only.
 */
test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one journey is enough for the audit');
});

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../..');
const LOG_DIR = path.resolve(ROOT, process.env.LOG_AUDIT_DIR ?? '.dev-logs');
const LOG_FILE = process.env.LOG_AUDIT_FILE ? path.resolve(ROOT, process.env.LOG_AUDIT_FILE) : null;
const FLUSH_MS = 2500; // services write asynchronously; give the last lines time to reach the files

interface Marker {
  label: string;
  value: string;
}

/** A tag of lowercase letters, so it is valid inside a name and cannot occur by chance. */
function letters(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1)
    out += String.fromCharCode(97 + Math.floor(Math.random() * 26));
  return out;
}

function logSource(): { args: string[]; text: string } | null {
  if (LOG_FILE && existsSync(LOG_FILE)) return { args: ['--file', LOG_FILE], text: LOG_FILE };
  if (existsSync(LOG_DIR) && existsSync(path.join(LOG_DIR, 'identity.log'))) {
    return { args: ['--dir', LOG_DIR], text: LOG_DIR };
  }
  return null;
}

async function typeDocument(
  page: Page,
  tile: RegExp,
  values: Record<string, string>,
): Promise<void> {
  await page.goto('/documents');
  await page.getByRole('button', { name: tile }).first().click();
  await page.getByRole('button', { name: 'Нямам го' }).click();
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('button', { name: 'Запази' }).click();
  await expect(page.getByRole('button', { name: 'Запази' })).toBeHidden();
}

test('no personal or tax value from a full journey reaches a service log', async ({
  page,
  user,
}) => {
  test.setTimeout(240_000);
  const tag = letters(9);
  const synthetic = new Synthetic(randomInt(1_000_000_007));
  const person = synthetic.person();
  const income = `${20000 + Math.floor(Math.random() * 9000)}.${10 + Math.floor(Math.random() * 89)}`;
  const withheld = `${1000 + Math.floor(Math.random() * 900)}.${10 + Math.floor(Math.random() * 89)}`;
  const names = { first: `Ivo${tag}`, last: `Kolev${tag}`, employer: `Rabotodatel ${tag} OOD` };
  const address = `ul. Probna ${tag} 17, Sofia`;
  const markers: Marker[] = [
    { label: 'email', value: user.email },
    { label: 'first-name', value: names.first },
    { label: 'family-name', value: names.last },
    { label: 'employer-name', value: names.employer },
    { label: 'egn', value: person.egn },
    { label: 'address', value: address },
    { label: 'iban', value: person.iban },
    { label: 'income', value: income },
    { label: 'withheld-tax', value: withheld },
  ];
  mkdirSync(LOG_DIR, { recursive: true });
  const markerFile = path.join(LOG_DIR, 'audit-markers.json');
  // written first: if the journey stops half way, a later audit still knows the values
  writeFileSync(markerFile, JSON.stringify({ markers }, null, 2));

  // questionnaire: employee, no children, no reliefs
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page);
  await pick(page, 'Не'); // S4
  await pick(page, 'Не'); // S3
  for (let i = 0; i < 30; i += 1) {
    if (await page.getByRole('heading', { name: 'Готово с този раздел' }).isVisible()) break;
    await pick(page, 'Не');
  }

  await typeDocument(page, /^Служебна бележка от работодател/, {
    'Работодател (наименование/име)': names.employer,
    'ЕИК/Служебен № от регистъра на НАП на работодателя': synthetic.eik(),
    'ЕГН/ЛН/ЛНЧ': person.egn,
    Година: '2026',
    'Облагаем доход (колона 5)': income,
    'Общ размер на удържания данък за доходите от трудови правоотношения (ред 20)': withheld,
  });

  await page.goto('/details');
  await expect(page.getByTestId('details-title')).toBeVisible();
  await page.getByTestId('details-firstName').fill(names.first);
  await page.getByTestId('details-lastName').fill(names.last);
  await page.getByTestId('details-egn').fill(person.egn);
  await page.getByTestId('details-address').fill(address);
  await page.getByTestId('details-iban').fill(person.iban);
  await page.getByTestId('details-residence-BG').click();
  await page.getByTestId('details-save').click();
  await expect(page).toHaveURL(/\/(finish|review)/);

  await page.goto('/review');
  await expect(page.getByTestId('review-title')).toBeVisible();
  const acks = page.getByTestId(/^ack-/);
  for (let i = 0, n = await acks.count(); i < n; i += 1) await acks.nth(i).click();
  await page.getByTestId('review-prepare').click();
  await expect(page).toHaveURL(/\/prepared\?/);

  // a password-reset request names the address once more; the data export reads everything back
  const reset = await page.request.post(`${BFF}/api/v1/auth/password-reset/requests`, {
    data: { email: user.email },
  });
  expect(reset.status()).toBe(202);
  await page.goto('/');
  await page.getByRole('link', { name: 'Профил и поверителност' }).first().click();
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Свали моите данни' }).click(),
  ]);

  // the audit
  // test-quality: allow-sleep lets the services flush their logs before the audit reads them
  await page.waitForTimeout(FLUSH_MS);
  const source = logSource();
  if (!source) {
    expect(
      process.env.LOG_AUDIT_REQUIRE,
      `no service logs to scan (${LOG_DIR} has no identity.log, LOG_AUDIT_FILE not set); start the stack with "pnpm dev:stack -- --logs"`,
    ).toBeFalsy();
    test.info().annotations.push({
      type: 'log-audit',
      description: `no log source; markers saved to ${markerFile}, run: node scripts/log-audit.mjs --dir ${LOG_DIR}`,
    });
    return;
  }
  const run = spawnSync(
    process.execPath,
    [path.join(ROOT, 'scripts/log-audit.mjs'), ...source.args, '--markers', markerFile],
    { encoding: 'utf-8' },
  );
  const output = `${run.stdout}${run.stderr}`;
  // the report holds service, line and kind only; add it to the failure so a run shows what to fix
  expect(run.status, output).toBe(0);
});
