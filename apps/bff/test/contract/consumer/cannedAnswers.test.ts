// The canned upstream answers of the shared test harnesses, checked against the service contracts (Q02). A fixture the
// contract does not allow fails; one that is meant to be malformed or opaque says so here, with the reason, and fails
// when it turns out to be valid after all (so the mark does not outlive the reason).
import { describe, expect, it } from 'vitest';
import { caseBody, computation } from '../../finishHarness.js';
import { envelope, page } from '../../firmHarness.js';
import { contractFile } from '../serviceContract.js';

interface Canned {
  name: string;
  /** Contract file, `METHOD /template`, status of the answer. */
  contract: string;
  hit: string;
  status: number;
  body: unknown;
  /** Set when the fixture is meant not to fit the contract; the reason. */
  malformed?: string;
}

const prepared = { preparations: [] };
const CANNED: Canned[] = [
  {
    name: 'finishHarness caseBody(): getCase',
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}',
    status: 200,
    body: caseBody(),
  },
  {
    name: 'finishHarness: computation answer',
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/computation',
    status: 200,
    body: {
      caseVersion: 7,
      rulePackVersion: '1.0.0',
      computedAt: '2026-12-09T10:00:00Z',
      computation: computation(),
    },
  },
  {
    name: 'finishHarness: missing answer',
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/missing',
    status: 200,
    body: { case: caseBody(), currency: 'EUR', missing: [] },
  },
  {
    name: 'finishHarness: transition answer',
    contract: 'filing.yaml',
    hit: 'POST /v1/cases/{id}/transitions',
    status: 200,
    body: caseBody({ status: 'ready_for_review' }),
  },
  {
    name: 'finishHarness: preparations list',
    contract: 'submission.yaml',
    hit: 'GET /v1/preparations',
    status: 200,
    body: prepared,
  },
  {
    name: 'finishHarness computation(): the engine result itself',
    contract: 'tax-engine.yaml',
    hit: 'POST /v1/{country}/{year}/compute',
    status: 200,
    body: computation(),
    malformed:
      'cut down to the rows the review reads (incomes, reliefs, tax, steps); not a full engine result',
  },
  {
    name: 'taxpayer contract test: interview step',
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/interview',
    status: 200,
    body: { case: caseBody(), step: { done: false, progress: { answered: 3, total: 17 } } },
    malformed:
      'the step is cut down to done and progress: the test checks the BFF answer, not the engine step',
  },
  {
    name: 'appHarness noDocuments: list',
    contract: 'document.yaml',
    hit: 'GET /v1/documents',
    status: 200,
    body: { documents: [] },
  },
  {
    name: 'appHarness FakeFiling default `{ ok: true }` (any operation)',
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}',
    status: 200,
    body: { ok: true },
    malformed:
      'opaque on purpose: the route tests that use it check that the BFF passes an answer through unchanged',
  },
  {
    name: 'documentsHarness Fake default `{ ok: true }` (any operation)',
    contract: 'document.yaml',
    hit: 'GET /v1/documents/{documentId}',
    status: 200,
    body: { ok: true },
    malformed:
      'opaque on purpose: the route tests that use it check that the BFF passes an answer through unchanged',
  },
  {
    name: 'firmHarness envelope(): one job',
    contract: 'work.yaml',
    hit: 'GET /v1/jobs/{id}',
    status: 200,
    body: envelope('job', 'open'),
    malformed:
      '`data` is empty on purpose: the label and action tests only look at status and actions',
  },
  {
    name: 'firmHarness page(): a page of jobs',
    contract: 'work.yaml',
    hit: 'GET /v1/jobs',
    status: 200,
    body: page([envelope('job', 'open')]),
  },
];

function issuesOf(canned: Canned): string[] {
  const [method, template] = canned.hit.split(' ');
  return contractFile(canned.contract).responseIssues(
    { method: method!, template: template! },
    canned.status,
    canned.body,
  );
}

describe('canned answers of the shared harnesses', () => {
  const sound = CANNED.filter((c) => !c.malformed);
  const marked = CANNED.filter((c) => c.malformed);

  it.each(sound.map((c) => [c.name, c] as const))(
    '%s is an answer its contract allows',
    (_n, canned) => {
      expect(issuesOf(canned)).toEqual([]);
    },
  );

  it.each(marked.map((c) => [c.name, c] as const))(
    '%s is marked malformed and still is',
    (_n, canned) => {
      expect(issuesOf(canned), canned.malformed).not.toEqual([]);
    },
  );
});
