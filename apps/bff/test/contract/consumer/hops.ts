// The firm hops (Q02): every call the BFF's route tests make to a firm service through `FakeFirmUpstream`, and every
// answer a test hands back, is checked against that service's contract file. Findings that are known are listed in
// hopBaseline.json with a reason; a finding that is not listed fails the test that caused it, and a listed finding that
// the test file no longer produces fails too, so the list can only shrink.
//
// What is checked of a request: the operation exists, the query parameter names and values, headers the operation does
// not list, the content type, and whether a body is sent where the operation has none. The record routes relay the
// browser's body and its `If-Match`/`Idempotency-Key` as they came, so body schemas and missing required headers are
// not judged here (a test that omits them tests the service's refusal). What is checked of an answer: the status is one
// the operation declares, the body fits that status's schema, and an answer with data has no field the contract does not
// name (a service never sends it, so a screen that reads it works in the tests only).
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, expect } from 'vitest';
import type { RecordCall } from '../../../src/clients/records.js';
import type { UpstreamResponse } from '../../../src/upstream.js';
import { contractFile } from '../serviceContract.js';

export interface HopBaselineEntry {
  key: string;
  /** The test file that produces it. */
  test: string;
  reason: string;
}

export const BASELINE_FILE = new URL('./hopBaseline.json', import.meta.url);

export function loadBaseline(): HopBaselineEntry[] {
  return (JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as { entries: HopBaselineEntry[] })
    .entries;
}

const baseline = loadBaseline();
const known = new Set(baseline.map((entry) => `${entry.test} ${entry.key}`));
const observedInFile = new Set<string>();
let thisTest: string[] = [];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const contractOf = (service: string) =>
  service === 'taxengine' ? 'tax-engine.yaml' : `${service}.yaml`;
const fileName = () => (expect.getState().testPath ?? '').split(/[\\/]/).pop() ?? '';

/** The headers the real client sends: the call's own, the token, and JSON unless the call names a content type. */
function wireHeaders(call: RecordCall): Record<string, string> {
  const headers: Record<string, string> = { authorization: 'Bearer token' };
  for (const [name, value] of Object.entries(call.headers)) headers[name.toLowerCase()] = value;
  if (call.body !== undefined && !headers['content-type'])
    headers['content-type'] = 'application/json';
  return headers;
}

const relayed = (issue: string) =>
  issue.startsWith('request body:') || issue.startsWith('required header');

/** The request body as the wire carries it: a raw upload as text, JSON otherwise, none when there is none. */
function bodyText(call: RecordCall): string | undefined {
  if (call.raw) return call.raw.toString('utf8');
  return call.body === undefined ? undefined : JSON.stringify(call.body);
}

/** The findings of one call and its explicit answer, as stable keys. */
export function hopFindings(
  service: string,
  call: RecordCall,
  answer?: UpstreamResponse,
): string[] {
  const contract = contractFile(contractOf(service));
  const url = new URL(call.path, 'http://service.invalid');
  const body = bodyText(call);
  const { operation, issues } = contract.requestIssues({
    method: call.method,
    url,
    headers: wireHeaders(call),
    body,
  });
  const where = `${contractOf(service)} ${call.method} ${operation?.template ?? url.pathname.replace(UUID, '{id}')}`;
  const found = issues
    .filter((i) => !relayed(i))
    .map((i) => `request ${where}: ${i.replace(UUID, '{id}')}`);
  if (operation && answer) {
    const declared = contract
      .declaredStatuses(operation)
      .some((s) => s === String(answer.status) || s === 'default');
    const wrong = contract.responseIssues(operation, answer.status, answer.body).length > 0;
    if (wrong)
      found.push(
        `answer ${where} ${String(answer.status)} ${declared ? 'body does not fit' : 'status not declared'}`,
      );
    // a field the service never sends: a screen that reads it works in the tests only
    if (declared && answer.status < 300)
      for (const field of contract.undeclaredFields(operation, answer.status, answer.body))
        found.push(`answer ${where} ${String(answer.status)} has no field ${field}`);
  }
  return found;
}

/** Called by the fake for every call: remembers the findings of the running test. */
export function observeHop(service: string, call: RecordCall, answer?: UpstreamResponse): void {
  for (const key of hopFindings(service, call, answer)) {
    thisTest.push(key);
    observedInFile.add(key);
  }
}

/** Registers the two checks in the test file that imports the harness. Call once, at module level. */
export function installHopChecks(): void {
  afterEach(() => {
    const test = fileName();
    const unlisted = [...new Set(thisTest)].filter((key) => !known.has(`${test} ${key}`));
    thisTest = [];
    expect(
      unlisted,
      `not in test/contract/consumer/hopBaseline.json (${test}): fix the BFF or list it with a reason`,
    ).toEqual([]);
  });
  afterAll(() => {
    const test = fileName();
    const stale = baseline
      .filter((e) => e.test === test && !observedInFile.has(e.key))
      .map((e) => e.key);
    expect(stale, `no longer produced by ${test}: remove from hopBaseline.json`).toEqual([]);
  });
}
