import { bffCall } from './bffcall';
import { expect, signIn, test } from './fixtures';
import { answerNothingAbroad, interview, pick, proceed, startInterview, tick } from './helpers';

// Journey 12 (testing skill): two editors on one case. The second writer holding an old version is refused with
// `case_changed`, and nothing the first one saved is lost; after reading again the second one can write.
test('two sessions of one person: the stale writer gets the conflict, no answer is lost', async ({
  page,
  user,
  browser,
}) => {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  const first = await interview(page);
  const caseId = first.case.id;

  // the same person on a second device
  const other = await browser.newContext();
  try {
    const second = await other.newPage();
    await signIn(second, user.email, user.password);
    const seen = await bffCall(second, 'GET', `/api/v1/cases/${caseId}`);
    expect(seen.status).toBe(200);
    const staleVersion = seen.body.version as number;

    // the first device writes: the version moves on
    const saved = await bffCall(page, 'PUT', `/api/v1/cases/${caseId}/answers/E1`, {
      data: { value: '2' },
      ifMatch: `"${staleVersion}"`,
    });
    expect(saved.status).toBe(200);

    // the second device still holds the old version: refused, with the stable code the screens map to text
    const refused = await bffCall(second, 'PUT', `/api/v1/cases/${caseId}/answers/E1`, {
      data: { value: '1' },
      ifMatch: `"${staleVersion}"`,
    });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('case_changed');

    // nothing was lost: the first device's answer stands, the refused one was not stored
    const after = await bffCall(second, 'GET', `/api/v1/cases/${caseId}/interview`);
    expect(after.body.answers.E1).toBe('2');
    expect(after.body.answers.S2).toBe('yes');

    // reading again gives the new version and the second device can write
    const retry = await bffCall(second, 'PUT', `/api/v1/cases/${caseId}/answers/E1`, {
      data: { value: '1' },
      ifMatch: `"${after.body.case.version}"`,
    });
    expect(retry.status).toBe(200);
    expect((await interview(page)).answers.E1).toBe('1');
  } finally {
    await other.close();
  }
});
