/**
 * Screens kept out of screenshots, screen recordings and the recent-apps picture (MB11). The list is by route: the first
 * path segment. Everything under a listed segment is sensitive. A route that is in neither list fails the test
 * (`test/sensitiveScreens.test.ts`), so a new screen is classified when it is added.
 */

/** Tax data, documents, personal details, and the firm's client files. */
export const SENSITIVE_SEGMENTS = [
  '', // home: cases and tax years
  'account', // personal data, sessions, consents
  'accountant',
  'advance-tax', // the incomes and the tax typed in the calculator
  'approval',
  'approve',
  'calendar',
  'claim',
  'data-access',
  'delegations',
  'details',
  'documents',
  'finish',
  'firm', // client files, inbox, records
  'history',
  'interview',
  'obligations', // what the person files and pays, and the answers behind it
  'portal', // the client portal: documents, messages, proposals
  'prepared',
  'review',
] as const;

/** Sign-in and system screens with no personal or tax data. */
export const OPEN_SEGMENTS = [
  'account-deleted',
  'auth',
  'email', // the unsubscribe link page (U11): a mail category only, no personal data
  'forgot-password',
  'help', // public guidance
  'legal', // terms and privacy text
  'join-firm',
  'join-portal',
  'firms', // a firm's public page and sign-up: public, no personal data
  'reset-password',
  'sign-up',
  'support',
  'update-app',
  'updated-terms',
  'verify-email',
] as const;

export function firstSegment(pathname: string): string {
  return pathname.replace(/^\/+/, '').split(/[/?#]/)[0] ?? '';
}

/** True unless the route is one of the open ones: an unknown route counts as sensitive. */
export function isSensitivePath(pathname: string): boolean {
  const segment = firstSegment(pathname);
  return !(OPEN_SEGMENTS as readonly string[]).includes(segment);
}

/** Whether to block capture: the flag is on, the platform can, and the screen is sensitive. */
export function shouldBlockCapture(flagOn: boolean, available: boolean, pathname: string): boolean {
  return flagOn && available && isSensitivePath(pathname);
}
