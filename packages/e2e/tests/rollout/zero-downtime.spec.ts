import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Page, Request } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { IS_CLUSTER } from '../env';
import { PINNED_FLAGS, pinFlags, registerUser, signIn } from '../fixtures';
import { heading } from '../helpers';

// Y15: zero-downtime deploy test. A synthetic user signs up, then keeps answering interview questions (saving each
// answer through the BFF) while the environment's Deployments are restarted one by one (scripts/vm-rollout-test.sh).
// Every answer that is not 2xx/3xx, every network error and every screen that does not respond is recorded with a
// timestamp. The spec fails when any was recorded.
//
// Tagged @rollout and in its own project/config (playwright.rollout.config.ts): the normal suite never runs it.
//   E2E_ROLLOUT_MINUTES   minimum run time in minutes (default 3)
//   E2E_ROLLOUT_MAX_MINUTES  upper bound when waiting for the stop file (default 45)
//   E2E_ROLLOUT_STOP_FILE  when set, the run continues until this file exists (the driver writes it), then ends
//   E2E_ROLLOUT_PROBES_ONLY=1  skip the questionnaire walk and only probe the API and the web app (for an environment whose
//                         questionnaire does not work, e.g. services of different ages); the report says so
//   E2E_ROLLOUT_ANONYMOUS=1  no sign-up and no sign-in (implies probes-only): probes the public paths only. For an environment
//                         where identity-service is down, so nobody can sign in; the report says `mode: anonymous-probes`
//   E2E_ROLLOUT_READY_FILE written once the walk has started (the runner starts the restarts then)
//   E2E_ROLLOUT_REPORT     where the json report goes (default rollout-results/report.json)

const MIN_MS = Number(process.env.E2E_ROLLOUT_MINUTES ?? '3') * 60_000;
const MAX_MS = Number(process.env.E2E_ROLLOUT_MAX_MINUTES ?? '45') * 60_000;
const STOP_FILE = process.env.E2E_ROLLOUT_STOP_FILE;
const ANONYMOUS = process.env.E2E_ROLLOUT_ANONYMOUS === '1';
const PROBES_ONLY = ANONYMOUS || process.env.E2E_ROLLOUT_PROBES_ONLY === '1';
const READY_FILE = process.env.E2E_ROLLOUT_READY_FILE;
const REPORT = process.env.E2E_ROLLOUT_REPORT ?? 'rollout-results/report.json';
const PROBE_EVERY_MS = 700; // Kong allows 300 requests a minute per signed-in person; the walk shares that budget

interface Incident {
  at: string;
  kind: 'http' | 'network' | 'ui' | 'probe';
  what: string;
}

// test-quality: allow-clock timestamps of probes against the live site, shown in the report
const now = () => new Date().toISOString();
// test-quality: allow-sleep probe pacing helper: the walk probes the live site at a fixed rate during a rollout
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Records every response on the app origin that is not 2xx/3xx, and every request that failed at the network level. */
function watchTraffic(
  page: Page,
  incidents: Incident[],
  counts: { requests: number; throttled: number },
): void {
  page.on('response', (res) => {
    counts.requests += 1;
    const status = res.status();
    if (status === 429)
      counts.throttled += 1; // our own rate limit (Kong), not an outage
    else if (status >= 400) {
      incidents.push({
        at: now(),
        kind: 'http',
        what: `${res.request().method()} ${new URL(res.url()).pathname} -> ${status}`,
      });
    }
  });
  page.on('requestfailed', (req: Request) => {
    const failure = req.failure()?.errorText ?? 'failed';
    if (/ERR_ABORTED/.test(failure)) return; // the app cancels its own requests when a screen changes
    incidents.push({
      at: now(),
      kind: 'network',
      what: `${req.method()} ${new URL(req.url()).pathname} ${failure}`,
    });
  });
  page.on('pageerror', (err) => {
    incidents.push({ at: now(), kind: 'ui', what: `page error: ${err.message.slice(0, 160)}` });
  });
}

/** One read every 700 ms through the session cookie, independent of what the screen is doing. */
async function probeLoop(
  page: Page,
  incidents: Incident[],
  counts: { probes: number; throttled: number },
  stop: () => boolean,
): Promise<void> {
  let caseId: string | undefined;
  const paths = ANONYMOUS
    ? ['/api/v1/flags', '/', '/api/v1/health']
    : PROBES_ONLY
      ? ['/api/v1/flags', '/api/v1/me', '/', '/api/v1/health']
      : ['/api/v1/flags', '/api/v1/me', '/api/v1/cases', '/'];
  let n = 0;
  while (!stop()) {
    const target =
      caseId && n % 4 === 3 ? `/api/v1/cases/${caseId}/interview` : paths[n % paths.length]!;
    n += 1;
    try {
      const res = await page.request.get(target, { timeout: 15_000, maxRedirects: 0 });
      counts.probes += 1;
      if (res.status() === 429) {
        counts.throttled += 1; // Kong's per-person limit, hit by the test itself: back off, it is not an outage
        // test-quality: allow-sleep backs off after Kong answered 429, which is a rate limit of the live gateway, not an outage
        await sleep(1500);
      } else if (res.status() >= 400) {
        const body = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 140);
        incidents.push({
          at: now(),
          kind: 'probe',
          what: `GET ${target} -> ${res.status()} ${body}`,
        });
      } else if (target === '/api/v1/cases' && !caseId) {
        const list = (await res.json()) as { id: string }[];
        caseId = list[0]?.id;
      }
    } catch (e) {
      incidents.push({
        at: now(),
        kind: 'probe',
        what: `GET ${target} ${(e as Error).message.split('\n')[0]!.slice(0, 120)}`,
      });
    }
    // test-quality: allow-sleep probe interval of the rollout walk
    await sleep(PROBE_EVERY_MS);
  }
}

/**
 * One step of the interview: answers whatever the screen asks (first option, first tick, a number), or goes one question
 * back every fourth step so the walk never reaches the end. Returns what it did.
 */
async function step(page: Page, i: number): Promise<string> {
  const before = await heading(page).innerText({ timeout: 20_000 });
  const back = page.getByRole('link', { name: 'Назад' });
  if (i % 4 === 3 && (await back.count()) > 0) {
    await back.click();
    await expect(heading(page)).not.toHaveText(before, { timeout: 20_000 });
    return 'back';
  }
  const choice = page.getByRole('button', { name: /, \d+ от \d+$/ }).first();
  const tickBox = page.getByRole('checkbox', { name: /, \d+ от \d+$/ }).first();
  const cont = page.getByRole('button', { name: 'Продължи' });
  const box = page.getByRole('textbox').first();
  if (await choice.isVisible()) {
    await choice.click();
  } else if (await tickBox.isVisible()) {
    if ((await tickBox.getAttribute('aria-checked')) !== 'true') await tickBox.click();
    await cont.click();
  } else if (await box.isVisible()) {
    await box.fill('1000');
    await cont.click();
  } else {
    await cont.click();
  }
  await expect(heading(page)).not.toHaveText(before, { timeout: 20_000 });
  return 'answer';
}

function stopFileSeen(): boolean {
  return STOP_FILE !== undefined && existsSync(STOP_FILE);
}

/** True once the longest run has passed, or the shortest has and the driver asked to stop. */
function finished(t0: number): boolean {
  return (
    // test-quality: allow-clock the walk has a real maximum duration while the cluster rolls
    Date.now() - t0 >= MAX_MS ||
    // test-quality: allow-clock the walk has a real minimum duration before the driver may stop it
    (Date.now() - t0 >= MIN_MS && (STOP_FILE === undefined || stopFileSeen()))
  );
}

test.describe('@rollout zero downtime', () => {
  test.skip(!IS_CLUSTER, 'needs the cluster: E2E_TARGET=cluster');

  test('answering and saving never fails while the Deployments restart', async ({
    page,
    request,
  }) => {
    test.setTimeout(0);
    const incidents: Incident[] = [];
    const counts = { requests: 0, probes: 0, throttled: 0, answers: 0, backs: 0 };
    const startedAt = now();

    // sign-up through the BFF (the verification mail is read from Mailpit), sign-in through the identity form
    if (ANONYMOUS) {
      process.stdout.write('rollout: anonymous probes, no sign-in\n');
    } else {
      const { email } = await registerUser(request); // synthetic address @example.test
      await pinFlags(page, PINNED_FLAGS);
      await signIn(page, email);
      expect(email).toMatch(/@example\.test$/);
      process.stdout.write('rollout: signed up and signed in\n');
    }
    if (!PROBES_ONLY) watchTraffic(page, incidents, counts);

    if (!PROBES_ONLY) {
      // preflight: the environment must be able to open a questionnaire at all, or the run proves nothing
      const cases = await page.request.get('/api/v1/cases');
      expect(
        cases.status(),
        'GET /api/v1/cases must answer 200 before the rollout (else use E2E_ROLLOUT_PROBES_ONLY=1)',
      ).toBe(200);
      await page.goto('/');
      await page.getByRole('button', { name: /^(Започни|Продължи)$/ }).click();
      await expect(page.getByRole('progressbar')).toBeVisible();
    }

    if (READY_FILE) writeFileSync(READY_FILE, now());
    // test-quality: allow-clock start of the real-time measurement of the walk
    const t0 = Date.now();
    // probes-only: three loops (about 4 requests a second, under the limit of 5) side by side, since nothing else produces traffic
    const probing = Promise.all(
      Array.from({ length: PROBES_ONLY ? 3 : 1 }, () =>
        probeLoop(page, incidents, counts, () => finished(t0)),
      ),
    );

    for (let i = 0; !finished(t0) && !PROBES_ONLY; i += 1) {
      try {
        const did = await step(page, i);
        if (did === 'back') counts.backs += 1;
        else counts.answers += 1;
      } catch (e) {
        incidents.push({
          at: now(),
          kind: 'ui',
          what: `step ${i}: ${(e as Error).message.split('\n')[0]!.slice(0, 160)}`,
        });
        // a screen that does not answer: reload the way a person would, then carry on
        await page.reload().catch(() => undefined);
        await page
          .getByRole('progressbar')
          .waitFor({ timeout: 30_000 })
          .catch(() => undefined);
      }
      // test-quality: allow-sleep paces the steps of the walk against the live site
      await sleep(150);
    }
    await probing; // in probes-only mode this is the whole run

    const report = {
      startedAt,
      endedAt: now(),
      // test-quality: allow-clock real seconds the walk took, for the report
      seconds: Math.round((Date.now() - t0) / 1000),
      url: page.url(),
      mode: ANONYMOUS ? 'anonymous-probes' : PROBES_ONLY ? 'probes-only' : 'questionnaire',
      ...counts,
      incidents,
    };
    mkdirSync(path.dirname(REPORT), { recursive: true });
    writeFileSync(REPORT, JSON.stringify(report, null, 2));
    process.stdout.write(
      `rollout: ${report.seconds}s, ${counts.requests} app requests, ${counts.probes} probes (${counts.throttled} throttled), ` +
        `${counts.answers} answers, ${counts.backs} backs, ${incidents.length} incidents\n`,
    );
    for (const x of incidents) process.stdout.write(`  ${x.at} ${x.kind} ${x.what}\n`);
    expect(
      incidents,
      'no failed request, network error or stuck screen during the rollout',
    ).toEqual([]);
  });
});
