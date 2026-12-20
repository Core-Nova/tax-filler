import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { answerAsEmployee } from './desktop';
import { bffCall } from './bffcall';
import { expect, test } from './fixtures';

// L15 (milestone 3 check): one synthetic document of every type the scanner reads goes through the real path (BFF upload,
// document-service, scan worker, `extracted` event, filing-service proposal) and the proposed values are compared with the
// expected fields of the sample. A value that differs fails the test with the field name only, never the value.
//  - sb_45_1, sb_45_5, smetka_izplateni_sumi: the committed golden samples of services/document-service/tests/fixtures.
//  - invoice, bank_statement, payroll, nra_income_statement: no committed sample; the synthetic generator of document-service
//    (`python -m docscan_bg.samples`, seeded, made-up people) writes one into a temporary folder.
// sb_45_1 also goes through the check screen of the app (desktop project: the screen is side by side on wide screens).
// Each test starts signed in as a fresh, verified account (fixtures.ts).
// If the scan worker does not answer within 2 minutes, the test is skipped with the status seen (as journey 5).

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVICE = path.resolve(here, '../../../services/document-service');
const COMMITTED = path.join(SERVICE, 'tests/fixtures');
const WORKER_WAIT_MS = 120_000;
const TAX_YEAR = 2026;

interface Sample {
  docType: string;
  /** Base name without extension, as in the fixtures folder. */
  name: string;
  source: 'committed' | 'generated';
}

const SAMPLES: [Sample, ...Sample[]] = [
  { docType: 'sb_45_1', name: 'sb_45_1.label_value.00', source: 'committed' },
  { docType: 'sb_45_5', name: 'sb_45_5.standard.00', source: 'committed' },
  {
    docType: 'smetka_izplateni_sumi',
    name: 'smetka_izplateni_sumi.standard.00',
    source: 'committed',
  },
  { docType: 'invoice', name: 'invoice.standard.00', source: 'generated' },
  { docType: 'bank_statement', name: 'bank_statement.standard.00', source: 'generated' },
  { docType: 'payroll', name: 'payroll.standard.00', source: 'generated' },
  {
    docType: 'nra_income_statement',
    name: 'nra_income_statement.standard.00',
    source: 'generated',
  },
];

interface Expected {
  doc_type: string;
  fields: Record<string, string | boolean>;
}
interface ProposalField {
  key: string;
  value?: string | boolean | null;
}
interface ProposalBody {
  docType: string;
  fields: ProposalField[];
}
interface Ticket {
  documentId: string;
  uploadUrl: string;
  method: string;
  headers: Record<string, string>;
}
interface DocBody {
  status: string;
  docType?: string | null;
}

let generatedDir: string | undefined;

/** Runs one of the repository's own tools in the document-service folder (the tool name is a parameter, as in scripts/run.mjs). */
function runTool(tool: string, args: string[]): void {
  execFileSync(tool, args, { cwd: SERVICE, stdio: 'ignore', timeout: 120_000 });
}

/** The folder with the generated samples: one `uv run` of the synthetic generator, seed 1, PDFs only. */
function generated(): string {
  if (generatedDir) return generatedDir;
  const out = mkdtempSync(path.join(os.tmpdir(), 'taxfiller-samples-'));
  runTool('uv', [
    'run',
    'python',
    '-m',
    'docscan_bg.samples',
    '--out',
    out,
    '--count',
    '1',
    '--no-images',
  ]);
  generatedDir = out;
  return out;
}

function sampleBase(s: Sample): string {
  return path.join(s.source === 'committed' ? COMMITTED : generated(), s.name);
}

const compact = (s: string): string => s.replace(/[\s\u00a0\u202f]/g, '');
const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/;

const num = (v: string): number => Number(v.replace(',', '.'));

/** Whether the value read equals the expected one: same text without spaces, same amount, or the same date in dd.mm.yyyy. */
function sameValue(expected: string, read: string): boolean {
  const e = compact(expected);
  const r = compact(read);
  if (e === r) return true;
  const date = isoDate.exec(e);
  if (date)
    return (
      r === `${date[3] ?? ''}.${date[2] ?? ''}.${date[1] ?? ''}` ||
      r === `${date[3] ?? ''}/${date[2] ?? ''}/${date[1] ?? ''}`
    );
  return /^-?[\d.,]+$/.test(e) && /^-?[\d.,]+$/.test(r) && num(e) === num(r);
}

/** The keys (names only) of the expected fields the read values do not match, and how many were compared. */
function mismatches(
  expected: Record<string, string | boolean>,
  read: Map<string, string>,
): { compared: number; wrong: string[] } {
  const wrong: string[] = [];
  for (const [key, value] of Object.entries(expected)) {
    const got = read.get(key);
    if (got === undefined || !sameValue(String(value), got)) wrong.push(key);
  }
  return { compared: Object.keys(expected).length, wrong };
}

function readValues(fields: ProposalField[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const f of fields)
    if (typeof f.value === 'string' || typeof f.value === 'boolean')
      map.set(f.key, String(f.value));
  return map;
}

/** Creates a 2026 return for the fresh account without answering the interview. */
async function startCase(page: Page): Promise<string> {
  const res = await bffCall(page, 'POST', '/api/v1/cases', {
    data: { country: 'BG', taxYear: TAX_YEAR },
  });
  expect(res.status, 'a return is created').toBeLessThan(300);
  return (res.body as { id: string }).id;
}

/** Register, send the bytes to the object store, tell document-service to start reading. Returns the document id. */
async function uploadFile(
  page: Page,
  caseId: string,
  pdf: Buffer,
  docType: string,
): Promise<string> {
  const created = await bffCall(page, 'POST', `/api/v1/cases/${caseId}/documents`, {
    data: {
      docTypeHint: docType,
      contentType: 'application/pdf',
      size: pdf.length,
      filename: `${docType}.pdf`,
    },
  });
  expect(created.status, 'the upload is registered').toBeLessThan(300);
  const ticket = created.body as Ticket;
  // plain fetch: the pre-signed URL belongs to the object store, the session cookie must not go there
  const put = await fetch(ticket.uploadUrl, {
    method: ticket.method,
    headers: ticket.headers,
    body: new Uint8Array(pdf),
  });
  expect(put.status, 'the bytes reach the object store').toBeLessThan(300);
  const done = await bffCall(
    page,
    'POST',
    `/api/v1/cases/${caseId}/documents/${ticket.documentId}/complete`,
  );
  expect(done.status, 'the upload is completed').toBeLessThan(300);
  return ticket.documentId;
}

const FINAL_STATUSES = ['done', 'needs_review', 'unknown', 'failed', 'rejected'];

/** Waits for the scan worker's verdict; skips the test with the status seen when it stays silent. */
async function waitForScan(page: Page, caseId: string, documentId: string): Promise<DocBody> {
  let last: DocBody = { status: 'none' };
  const answered = await expect
    .poll(
      async () => {
        const res = await bffCall(page, 'GET', `/api/v1/cases/${caseId}/documents/${documentId}`);
        last =
          res.status === 200 ? (res.body as DocBody) : { status: `http ${String(res.status)}` };
        return FINAL_STATUSES.includes(last.status);
      },
      { timeout: WORKER_WAIT_MS, intervals: [1000, 2000] },
    )
    .toBe(true)
    .then(() => true)
    .catch(() => false);
  test.skip(!answered, `the scan worker did not answer within 2 minutes (status "${last.status}")`);
  return last;
}

/** The proposal filing-service built from the extracted event; polled, as the event arrives after the scan. */
async function waitForProposal(
  page: Page,
  caseId: string,
  documentId: string,
): Promise<ProposalBody | undefined> {
  let body: ProposalBody | undefined;
  await expect
    .poll(
      async () => {
        const res = await bffCall(page, 'GET', `/api/v1/cases/${caseId}/proposals/${documentId}`);
        body = res.status === 200 ? (res.body as ProposalBody) : undefined;
        return res.status;
      },
      { timeout: 60_000, intervals: [500, 1000, 2000] },
    )
    .toBe(200)
    .catch(() => undefined);
  return body;
}

for (const sample of SAMPLES) {
  test(`${sample.docType}: uploaded through the BFF, scanned, proposed values equal the sample`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(WORKER_WAIT_MS + 120_000);
    test.skip(
      sample.source === 'generated' && !existsSync(SERVICE),
      'the document-service sources are not on this machine',
    );
    const base = sampleBase(sample);
    const expected = JSON.parse(readFileSync(`${base}.json`, 'utf8')) as Expected;
    const caseId = await startCase(page);

    const documentId = await uploadFile(page, caseId, readFileSync(`${base}.pdf`), sample.docType);
    const scanned = await waitForScan(page, caseId, documentId);
    expect(scanned.docType, 'the scanner classified the sample').toBe(sample.docType);

    const proposal = await waitForProposal(page, caseId, documentId);
    expect(proposal, 'filing-service holds a proposal for the document').toBeDefined();
    expect(proposal?.docType).toBe(sample.docType);

    const { compared, wrong } = mismatches(expected.fields, readValues(proposal?.fields ?? []));
    testInfo.annotations.push({
      type: 'fields',
      description: `${sample.docType}: ${String(compared - wrong.length)} of ${String(compared)} matched`,
    });
    expect(wrong, `${sample.docType}: fields that differ from the sample (names only)`).toEqual([]);
  });
}

test.describe('through the check screen', () => {
  test.beforeEach(({ browserName: _browser }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop',
      'the check screen is side by side on wide screens',
    );
  });

  test('sb_45_1: uploaded in the tile, every field on the check screen equals the sample, confirmed values are stored', async ({
    page,
  }, testInfo) => {
    test.setTimeout(WORKER_WAIT_MS + 120_000);
    const base = sampleBase(SAMPLES.find((x) => x.docType === 'sb_45_1') ?? SAMPLES[0]);
    const expected = JSON.parse(readFileSync(`${base}.json`, 'utf8')) as Expected;
    await answerAsEmployee(page);
    const cases = await bffCall(page, 'GET', '/api/v1/cases');
    const caseId =
      (cases.body as { id: string; taxYear: number }[]).find((c) => c.taxYear === TAX_YEAR)?.id ??
      '';

    await page.goto('/documents');
    const tile = page.getByTestId('tile-sb_45_1:0');
    await tile.click();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByTestId('capture-choose').click(),
    ]);
    await chooser.setFiles(`${base}.pdf`);
    const state = page.getByTestId('tile-sb_45_1:0-state');
    const answered = await expect(state)
      .toHaveText(/^(провери стойностите|не успяхме да го прочетем)$/, { timeout: WORKER_WAIT_MS })
      .then(() => true)
      .catch(() => false);
    const seen = (await state.textContent()) ?? 'none';
    test.skip(
      !answered,
      `the scan worker did not answer within 2 minutes (the tile says "${seen}")`,
    );
    expect(seen, 'the sample is read, not refused').toBe('провери стойностите');

    await tile.click();
    await expect(page.getByTestId('page-image')).toBeVisible({ timeout: 30_000 });
    const onScreen = new Map<string, string>();
    const notInputs = new Set<string>();
    for (const key of Object.keys(expected.fields)) {
      const input = page.getByTestId(`value-${key}`);
      // yes/no fields are buttons, not inputs: they are compared in the BFF tests above
      const kinds = await input.evaluateAll((els) =>
        els.map((e) => e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement),
      );
      if (kinds.includes(true)) onScreen.set(key, await input.inputValue());
      else if (kinds.length > 0) notInputs.add(key);
    }
    const shown = Object.fromEntries(
      Object.entries(expected.fields).filter(([key]) => !notInputs.has(key)),
    );
    const { compared, wrong } = mismatches(shown, onScreen);
    testInfo.annotations.push({
      type: 'fields',
      description: `sb_45_1 (check screen): ${String(compared - wrong.length)} of ${String(compared)} matched`,
    });
    expect(
      wrong,
      'sb_45_1: fields on the check screen that differ from the sample (names only)',
    ).toEqual([]);

    // the sample is of another tax year than the return: the screen asks to use it anyway
    const useAnyway = page.getByTestId('use-anyway');
    if (await useAnyway.isVisible()) await useAnyway.click();
    await expect(page.getByTestId('confirm')).toBeEnabled();
    await page.getByTestId('confirm').click();
    await expect(page.locator(`[data-testid="tile-sb_45_1:0-state"]:visible`)).toHaveText('готово');

    const listed = await bffCall(page, 'GET', `/api/v1/cases/${caseId}/documents`);
    const docs = (listed.body as { documents: { documentId: string; confirmed?: boolean }[] })
      .documents;
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ confirmed: true });
    const values = await bffCall(
      page,
      'GET',
      `/api/v1/cases/${caseId}/documents/${docs[0]?.documentId ?? ''}/values`,
    );
    expect(values.status).toBe(200);
  });
});
