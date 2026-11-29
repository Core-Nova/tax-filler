/**
 * Problem codes that mean the case is no longer reachable for this caller: it is gone or was never
 * theirs (`case_not_found`), or a delegate (an accountant acting for a client) lost the access it
 * acted under: the grant ended or was revoked (`grant_expired`), does not cover the case's tax year
 * (`grant_year_mismatch`) or no longer holds the permission (`permission_missing`). The owner never
 * gets the last three. Every one drops the remembered case and leaves the questionnaire for the
 * start screen (design document journey 10: the accountant's next action is refused and the UI
 * returns to the list).
 */
const CASE_ACCESS_LOST: ReadonlySet<string> = new Set([
  'case_not_found',
  'permission_missing',
  'grant_year_mismatch',
  'grant_expired',
]);

/** True when the code says the case can no longer be opened by this caller. */
export function isCaseAccessLost(code: string | undefined): boolean {
  return code !== undefined && CASE_ACCESS_LOST.has(code);
}
