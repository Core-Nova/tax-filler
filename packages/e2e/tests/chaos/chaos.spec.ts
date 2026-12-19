import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { answerAsEmployee } from '../desktop';
import { PINNED_FLAGS, pinFlags, registerUser, signIn } from '../fixtures';
import { allOf, assertLocalVm, databaseFault, restoreAll, serviceDown, vm, withFault } from './vm';

// Q09: chaos checks against the local-vm cluster. A synthetic person answers the employee questions once; then, one fault
// at a time (each undone in `finally`, and again by scripts/run-chaos.mjs if the run is killed):
//   1. a service is down       document-service scaled to 0: the BFF answers 200 with `partial: true` and the documents
//                              page says "part of the list did not load" (testid documents-partial), not an error page.
//                              Optional (E2E_CHAOS_FIRM_TOKEN): insights-service down, the firm screen `today` answers
//                              `partial` with section names.
//   2. a slow database         every answer of PostgreSQL delayed (tc netem, scripts/vm-chaos-db.sh): the BFF answers
//                              within its budget (4 s per downstream call and its retries, apps/bff/SKILL.md) with a
//                              problem (504 upstream_timeout, 502 upstream_error) or the data; the documents page shows
//                              "Try again" (testids load-error, retry) and works after the delay is gone.
//   3. a queue backlog         the scan workers scaled to 0, a synthetic sample uploaded: the tile says "reading" (the
//                              document stays queued, not lost, not failed); the workers back, it becomes "check values".
// Runs only against https://taxfiller.localhost (assertLocalVm). Synthetic people and the repository's made-up sample only.
//   E2E_CHAOS_DB_DELAY_MS   delay of the slow database (default 3000)
//   E2E_CHAOS_BUDGET_MS     the longest a BFF answer may take under the slow database (default 9000: the 4 s deadline,
//                           the browser and the slow-start of the next call)
//   E2E_CHAOS_WORKERS       scan worker Deployments to stop (default "document-worker document-worker-bg")
//   E2E_CHAOS_FIRM_TOKEN    bearer token of a firm member (aud taxfiller-api): enables the firm screen check (1b)

const DB_DELAY_MS = Number(process.env.E2E_CHAOS_DB_DELAY_MS ?? '3000');
const BUDGET_MS = Number(process.env.E2E_CHAOS_BUDGET_MS ?? '9000');
const WORKERS = (process.env.E2E_CHAOS_WORKERS ?? 'document-worker document-worker-bg').split(' ');
const FIRM_TOKEN = process.env.E2E_CHAOS_FIRM_TOKEN;
const RECOVERY_MS = 120_000;
const REPORT = process.env.E2E_CHAOS_NOTES ?? 'chaos-results/notes.json';

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_PDF = path.resolve(
  here,
  '../../../../services/document-service/tests/fixtures/sb_45_1.label_value.00.pdf',
);
const TILE = 'tile-sb_45_1:0';
const STATES = {
  reading: /четем го|качва се|отнема повече от обикновено/,
  check: 'провери стойностите',
  failed: 'не успяхме да го прочетем',
};

interface DocumentsAnswer {
  required: unknown[];
  documents: { documentId: string; status: string }[];
  partial?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the BFF's JSON body is read field by field
interface Timed<B = any> {
  status: number;
  ms: number;
  body: B;
}

const notes: Record<string, unknown> = {};
let context: BrowserContext;
let page: Page;
let caseId = '';
/** Set when the environment cannot run the journey at all; every check then skips with this reason. */
let blocked = '';

function note(key: string, value: unknown): void {
  notes[key] = value;
  mkdirSync(path.dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, JSON.stringify(notes, null, 2));
}

async function timedGet(path_: string): Promise<Timed> {
  // test-quality: allow-clock measures the real response time of the service under fault
  const t0 = Date.now();
  const res = await page.request.get(path_, { timeout: 30_000, maxRedirects: 0 });
  const body = await res.json().catch(() => ({}));
  // test-quality: allow-clock measures the real response time of the service under fault
  return { status: res.status(), ms: Date.now() - t0, body };
}

async function documentsAnswer(): Promise<Timed<DocumentsAnswer>> {
  return timedGet(`/api/v1/cases/${caseId}/documents`);
}

/** A screen of the app that must never show: the framework's own error page or a blank body. */
async function expectNoErrorPage(): Promise<void> {
  const text = (await page.locator('body').innerText()).trim();
  expect(text.length, 'the page is blank').toBeGreaterThan(0);
  expect(text).not.toMatch(
    /Application error|Unhandled Runtime Error|Cannot GET|Bad Gateway|502|503/i,
  );
}

async function uploadSample(): Promise<void> {
  await page.goto('/documents');
  await page.getByTestId(TILE).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('capture-choose').click(),
  ]);
  await chooser.setFiles(SAMPLE_PDF);
}

/** Polls the documents answer until it has no `partial` (the service is back, the BFF has recovered). */
async function waitUntilComplete(): Promise<void> {
  await expect
    .poll(async () => (await documentsAnswer()).body.partial === true, {
      timeout: RECOVERY_MS,
      intervals: [2000],
    })
    .toBe(false);
}

function firmToday() {
  return page.request.get('/api/firm/v1/today', {
    headers: { Authorization: `Bearer ${FIRM_TOKEN}` },
    timeout: 30_000,
  });
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, request }) => {
  assertLocalVm();
  const clean = restoreAll(); // a previous cut-short run may have left something down
  expect(clean.status, `restore before the run: ${clean.output}`).toBe(0);
  context = await browser.newContext();
  page = await context.newPage();
  const { email } = await registerUser(request);
  await pinFlags(page, PINNED_FLAGS);
  await signIn(page, email);
  const probe = await page.request.get('/api/v1/cases');
  if (probe.status() === 404) {
    blocked =
      'the deployed BFF answers 404 for GET /api/v1/cases (an image older than the repository): ' +
      'rebuild and roll out bff (scripts/docker-build-all.sh --push bff, then pnpm vm vm-k8s-apps.sh); nothing was broken';
    return;
  }
  await answerAsEmployee(page);
  const cases = await page.request.get('/api/v1/cases');
  expect(cases.status()).toBe(200);
  caseId = ((await cases.json()) as { id: string }[])[0]!.id;
  const baseline = await documentsAnswer();
  expect(baseline.status, 'documents answer before any fault').toBe(200);
  expect(baseline.body.partial, 'complete before any fault').toBeFalsy();
});

test.beforeEach(() => {
  test.skip(blocked !== '', blocked);
});

test.afterAll(async () => {
  const done = restoreAll(); // belt and braces: whatever a test left, it is undone here
  await context?.close();
  expect(done.status, `final restore: ${done.output}`).toBe(0);
});

test('1 a service down: partial answer, the page says which part, no error page', async () => {
  await withFault(serviceDown('document-service'), async () => {
    const answer = await documentsAnswer();
    note('serviceDown', { status: answer.status, ms: answer.ms, partial: answer.body.partial });
    expect(answer.status, 'the BFF still answers').toBe(200);
    expect(answer.body.partial, 'the documented degraded shape: partial true').toBe(true);
    expect(Array.isArray(answer.body.required), 'the half that is up is still there').toBe(true);
    expect(answer.ms).toBeLessThan(BUDGET_MS);

    await page.goto('/documents');
    await expect(page.getByTestId('documents-title')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('documents-partial')).toBeVisible();
    await expect(page.getByTestId('load-error')).toHaveCount(0);
    await expectNoErrorPage();
  });

  await waitUntilComplete();
  await page.reload();
  await expect(page.getByTestId('documents-title')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('documents-partial')).toHaveCount(0);
});

test('1b a non-core service down: the firm screen answers with partial sections', async () => {
  test.skip(!FIRM_TOKEN, 'set E2E_CHAOS_FIRM_TOKEN (firm member token) to check the firm screens');
  await withFault(serviceDown('insights-service'), async () => {
    const res = await firmToday();
    expect(res.status(), 'the screen answers instead of failing').toBe(200);
    const body = (await res.json()) as { partial?: string[] };
    note('firmPartial', body.partial);
    expect(
      Array.isArray(body.partial) && body.partial.length > 0,
      'sections named in partial',
    ).toBe(true);
  });
  await expect
    .poll(
      async () =>
        ((await (await firmToday()).json()) as { partial?: string[] }).partial?.length ?? 0,
      {
        timeout: RECOVERY_MS,
        intervals: [2000],
      },
    )
    .toBe(0);
});

test('2 a slow database: timeouts fire within the budget, the page offers Try again', async () => {
  const can = vm('vm-chaos-db.sh', ['check']);
  test.skip(can.status === 3, `this host cannot inject latency: ${can.output}`);
  expect(can.status, can.output).toBe(0);

  await withFault(databaseFault('slow', DB_DELAY_MS), async () => {
    const samples: { status: number; ms: number }[] = [];
    for (let i = 0; i < 4; i += 1) {
      const r = await timedGet(`/api/v1/cases/${caseId}/interview`);
      samples.push({ status: r.status, ms: r.ms });
      expect([200, 502, 504], `status ${r.status}`).toContain(r.status);
      expect(r.ms, `answer ${i} took ${r.ms} ms; the budget is ${BUDGET_MS}`).toBeLessThan(
        BUDGET_MS,
      );
      if (r.status !== 200) expect(['upstream_timeout', 'upstream_error']).toContain(r.body.code);
    }
    note('slowDatabase', { delayMs: DB_DELAY_MS, budgetMs: BUDGET_MS, samples });

    await page.goto('/documents');
    const failed = page.getByTestId('load-error');
    const ready = page.getByTestId('documents-title');
    await expect(failed.or(ready)).toBeVisible({ timeout: BUDGET_MS * 3 });
    await expectNoErrorPage();
    note(
      'slowDatabaseScreen',
      (await failed.count()) > 0 ? 'load-error with retry' : 'loaded in time',
    );
    if ((await failed.count()) > 0) await expect(page.getByTestId('retry')).toBeVisible();
  });

  // the delay is gone: the same screen works, through "Try again" when it was showing the error
  const retry = page.getByTestId('retry');
  if (await retry.isVisible()) await retry.click();
  else await page.goto('/documents');
  await expect(page.getByTestId('documents-title')).toBeVisible({ timeout: RECOVERY_MS });
});

test('3 a queue backlog: the upload waits as "reading", is not lost, completes when the workers return', async () => {
  const workers = allOf('scan workers down', WORKERS.map(serviceDown));
  await withFault(workers, async () => {
    await uploadSample();
    const state = page.getByTestId(`${TILE}-state`);
    await expect(state).toHaveText(STATES.reading, { timeout: 60_000 });

    // nothing reads it for a while: it must stay queued, not turn into "could not read"
    // test-quality: allow-sleep the claim is that nothing changes for 20 s while the workers are down: a fixed real-time wait is the test
    await page.waitForTimeout(20_000);
    await expect(state).not.toHaveText(STATES.failed);
    const queued = await documentsAnswer();
    note(
      'queueBacklog',
      queued.body.documents.map((d) => d.status),
    );
    expect(queued.body.documents.length, 'the upload is kept').toBeGreaterThanOrEqual(1);
    expect(queued.body.documents.map((d) => d.status)).not.toContain('failed');

    // and it survives a reload of the page
    await page.reload();
    await expect(page.getByTestId(`${TILE}-state`)).toHaveText(STATES.reading, { timeout: 60_000 });
  });

  // workers back: the same document is read, nothing is uploaded again
  await page.goto('/documents');
  await expect(page.getByTestId(`${TILE}-state`)).toHaveText(STATES.check, {
    timeout: RECOVERY_MS,
  });
  const done = await documentsAnswer();
  expect(done.body.documents.length).toBe(1);
});
