import { bffCall } from './bffcall';
import { expect, test } from './fixtures';
import { preparedPdfText } from './journey';
import { approveOwnReturn, prepareEmployeeReturn, readCase } from './prepared';

// Journey 7 (testing skill): prepared, approved, then "I filed it" on the review screen. Case reaches `filed`, the PDF stays
// downloadable and the return is frozen. Paying and the guided filing steps are not built yet (no checkout in the BFF, no
// field for the NRA's incoming number), so those two parts of the journey are not asserted.
test(
  'approved return: marked filed on the review screen, locked, PDF still downloadable',
  { tag: '@pr' },
  async ({ page }) => {
    test.setTimeout(240_000);
    const { caseId, preparedUrl } = await prepareEmployeeReturn(page, 11);
    expect((await readCase(page, caseId)).status).toBe('prepared');
    await approveOwnReturn(page, caseId);
    expect((await readCase(page, caseId)).status).toBe('approved');

    // the "I have filed this return" panel is on the review screen (the correction section, PV20)
    await page.goto('/review');
    await expect(page.getByTestId('review-title')).toBeVisible();
    await page.getByTestId('correction-mark').click();
    await expect(page.getByTestId('correction-mark-confirm-text')).toBeVisible();
    await page.getByTestId('correction-mark-confirm').click();
    await expect(page.getByTestId('correction-filed')).toBeVisible();

    const filed = await readCase(page, caseId);
    expect(filed.status).toBe('filed');
    expect(filed.filedAt).toBeTruthy();

    // the prepared PDF is still there
    await page.goto(preparedUrl);
    await expect(page.getByTestId('prepared-title')).toBeVisible();
    expect((await preparedPdfText(page)).length).toBeGreaterThan(0);

    // frozen: an answer cannot be changed on a filed return
    const change = await bffCall(page, 'PUT', `/api/v1/cases/${caseId}/answers/S3`, {
      data: { value: 'no' },
      ifMatch: `"${filed.version}"`,
    });
    expect(change.status).toBeGreaterThanOrEqual(400);
    expect((await readCase(page, caseId)).status).toBe('filed');
  },
);
