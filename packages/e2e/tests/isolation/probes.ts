/* eslint-disable @typescript-eslint/no-explicit-any -- the BFF's JSON bodies are read field by field */
import { randomUUID } from 'node:crypto';

import { expect } from '../fixtures';
import { type Client, type Person, bff, expectRefused } from './world';

/** Every route that reads or writes one case or document: all of them refuse a case that is not the caller's. */
export async function probeCase(
  who: Person,
  other: Client,
  what: string,
  leaks: string[],
): Promise<void> {
  const { caseId, documentId } = other;
  const reads = [
    `/api/v1/cases/${caseId}`,
    `/api/v1/cases/${caseId}/documents`,
    `/api/v1/cases/${caseId}/documents/required`,
    `/api/v1/cases/${caseId}/documents/${documentId}`,
    `/api/v1/cases/${caseId}/documents/${documentId}/values`,
    `/api/v1/cases/${caseId}/proposals/${documentId}`,
    `/api/v1/cases/${caseId}/missing`,
    `/api/v1/cases/${caseId}/review`,
    `/api/v1/cases/${caseId}/details`,
    `/api/v1/cases/${caseId}/interview`,
    `/api/v1/cases/${caseId}/document-requests`,
    `/api/v1/cases/${caseId}/history`,
  ];
  for (const path of reads) {
    expectRefused(await bff(who.page, 'GET', path), `${what}: GET ${path}`, leaks);
  }
  const typed = await bff(
    who.page,
    'POST',
    `/api/v1/cases/${caseId}/documents/${randomUUID()}/manual`,
    {
      data: { docType: 'sb_45_1', fields: { employer_name: 'Not mine' } },
    },
  );
  expectRefused(typed, `${what}: type a document into the case`, leaks);
  expectRefused(
    await bff(who.page, 'DELETE', `/api/v1/cases/${caseId}/documents/${documentId}`),
    `${what}: delete the document`,
    leaks,
  );
  expectRefused(
    await bff(who.page, 'POST', `/api/v1/cases/${caseId}/send-to-client`, { ifMatch: '"1"' }),
    `${what}: send the case to its client`,
    leaks,
  );
}

/** Ids that never existed, and a real document id of another person under the caller's own case. */
export async function probeGuessedIds(
  who: Person,
  own: Client,
  other: Client,
  what: string,
): Promise<void> {
  const leaked = [other.marker, other.caseId, other.documentId];
  for (let i = 0; i < 3; i += 1) {
    const guessed = randomUUID();
    expectRefused(
      await bff(who.page, 'GET', `/api/v1/cases/${guessed}`),
      `${what}: guessed case`,
      leaked,
    );
    expectRefused(
      await bff(who.page, 'GET', `/api/v1/cases/${guessed}/documents`),
      `${what}: guessed case documents`,
      leaked,
    );
    expectRefused(
      await bff(who.page, 'GET', `/api/v1/cases/${own.caseId}/documents/${randomUUID()}`),
      `${what}: guessed document in the own case`,
      leaked,
    );
  }
  // the other person's document id behind the caller's own case id
  for (const tail of ['', '/values']) {
    expectRefused(
      await bff(
        who.page,
        'GET',
        `/api/v1/cases/${own.caseId}/documents/${other.documentId}${tail}`,
      ),
      `${what}: another person's document under the own case${tail}`,
      leaked,
    );
  }
  const own200 = await bff(who.page, 'GET', `/api/v1/cases/${own.caseId}`);
  expect(own200.status, `${what}: the own case is still there`).toBe(200);
}

export function secrets(c: Client): string[] {
  return [c.marker, c.caseId, c.documentId];
}

/** The ids of the cases a list holds. */
export function caseIds(reply: { status: number; body: any }): string[] {
  expect(reply.status).toBe(200);
  return (reply.body as { id: string }[]).map((c) => c.id);
}
