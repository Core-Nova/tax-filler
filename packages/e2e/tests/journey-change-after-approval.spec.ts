import { bffCall } from './bffcall';
import { expect, test } from './fixtures';
import { reviewAndPrepare } from './journey';
import { approveOwnReturn, prepareEmployeeReturn, readCase } from './prepared';

// Journey 13 (testing skill): a change after the approval voids it; filing is blocked until the return is prepared and
// approved again. Synthetic person; the owner sends the return to themselves and approves it in person.
test('a change after approval voids it: no filing until prepared and approved again', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { caseId } = await prepareEmployeeReturn(page, 13);
  const approved = await approveOwnReturn(page, caseId);
  expect(approved.status).toBe('approved');
  expect(approved.approvedAt).toBeTruthy();

  // the person changes an answer
  const change = await bffCall(page, 'PUT', `/api/v1/cases/${caseId}/answers/S3`, {
    data: { value: 'no' },
    ifMatch: `"${approved.version}"`,
  });
  expect(change.status).toBe(200);

  const voided = await readCase(page, caseId);
  expect(voided.status).toBe('in_progress');
  expect(voided.approvedAt).toBeNull();

  // filing is blocked, whatever the version sent
  const blocked = await bffCall(page, 'POST', `/api/v1/cases/${caseId}/mark-filed`, {
    ifMatch: `"${voided.version}"`,
  });
  expect(blocked.status).toBe(409);
  expect(blocked.body.code).toBe('illegal_transition');
  // so is approving: nothing is waiting for an approval
  const early = await bffCall(page, 'POST', `/api/v1/cases/${caseId}/approve`, {
    ifMatch: `"${voided.version}"`,
  });
  expect(early.status).toBe(409);

  // the screens do not offer the old approval either: the person has to prepare again
  await page.goto('/approval');
  await expect(page.getByTestId('approval-approve')).toBeHidden();

  // prepared again and approved again: the way is open
  await reviewAndPrepare(page, 'reload');
  const again = await approveOwnReturn(page, caseId);
  expect(again.status).toBe('approved');
  expect(again.approvedAt).toBeTruthy();
});
