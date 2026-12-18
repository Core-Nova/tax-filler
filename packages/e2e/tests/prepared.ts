import type { Page } from '@playwright/test';
import { bffCall } from './bffcall';
import { startInterview } from './helpers';
import {
  EMPLOYEE_INCOME,
  answerEmployeeWithChildren,
  caseOfYear,
  fillDetails,
  household,
  reviewAndPrepare,
  typeEmployerCertificate,
} from './journey';

/** The case of an employee return, read from the BFF: status, version and the decisions on it. */
export interface CaseJson {
  id: string;
  status: string;
  version: number;
  approvedAt: string | null;
  filedAt: string | null;
}

export const readCase = async (page: Page, id: string): Promise<CaseJson> =>
  (await bffCall(page, 'GET', `/api/v1/cases/${id}`)).body as CaseJson;

/**
 * A signed-in person walks the employee-with-children journey up to the prepared return (2026, euro, the typed
 * employer certificate, synthetic details). Returns the case id and the address of the prepared screen.
 */
export async function prepareEmployeeReturn(
  page: Page,
  salt: number,
): Promise<{ caseId: string; preparedUrl: string }> {
  const h = household(salt);
  await startInterview(page);
  await answerEmployeeWithChildren(page);
  const { id } = await caseOfYear(page, 2026);
  await typeEmployerCertificate(page, h, { year: 2026, ...EMPLOYEE_INCOME }, 'reload');
  await fillDetails(page, h, 'reload', true);
  await reviewAndPrepare(page, 'reload');
  return { caseId: id, preparedUrl: page.url() };
}

/** Sends the prepared return to the person themselves and approves it (the owner may do both in person). */
export async function approveOwnReturn(page: Page, caseId: string): Promise<CaseJson> {
  const prepared = await readCase(page, caseId);
  const sent = await bffCall(page, 'POST', `/api/v1/cases/${caseId}/send-to-client`, {
    ifMatch: `"${prepared.version}"`,
  });
  if (sent.status !== 200) throw new Error(`send-to-client answered ${sent.status}`);
  const waiting = await readCase(page, caseId);
  const approved = await bffCall(page, 'POST', `/api/v1/cases/${caseId}/approve`, {
    ifMatch: `"${waiting.version}"`,
  });
  if (approved.status !== 200) throw new Error(`approve answered ${approved.status}`);
  return readCase(page, caseId);
}
