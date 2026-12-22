/**
 * Pure helpers of the taxpayer's desktop frame (DM08): the sidebar entries, which one is current, and on which pages
 * and widths the frame is drawn. No React, no I/O.
 */
import { breakpoints } from '../../../theme/tokens';

export interface TaxpayerNavItem {
  /** Also the test id: `taxpayer-nav-<key>`. */
  key: string;
  href: string;
  /** Message key of the label (`taxpayer.nav.<key>`). */
  label: string;
}

const item = (key: string, href: string): TaxpayerNavItem => ({
  key,
  href,
  label: `taxpayer.nav.${key}`,
});

/** The return, in the order the person works through it, then the account and help. */
export const TAXPAYER_NAV: readonly TaxpayerNavItem[] = [
  item('home', '/'),
  item('questions', '/interview'),
  item('documents', '/documents'),
  item('details', '/details'),
  item('review', '/review'),
  item('prepared', '/prepared'),
  item('account', '/account'),
  item('help', '/help'),
];

/** The pages of the frame besides the sidebar's own: the history of returns and the finish steps. */
const OTHER_FRAMED = ['/history', '/finish', '/data-access'];

/** Full-screen pages under a framed address: the camera keeps the whole window. */
const NEVER_FRAMED = ['/documents/camera'];

/** True when `pathname` is `base` or a page under it. */
function under(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** The sidebar entry that is current: Home only on `/` itself, every other entry also for the pages under it. */
export function isCurrentNav(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : under(pathname, href);
}

/** Whether the taxpayer frame belongs on this page at all (the firm, the portal and the sign-in pages have their own). */
export function framesPath(pathname: string): boolean {
  if (NEVER_FRAMED.some((p) => under(pathname, p))) return false;
  if (pathname === '/') return true;
  return [...TAXPAYER_NAV.map((i) => i.href), ...OTHER_FRAMED]
    .filter((h) => h !== '/')
    .some((h) => under(pathname, h));
}

export interface FrameInput {
  width: number;
  os: string;
  pathname: string;
  signedIn: boolean;
  /** The bootstrap answer says this person is a firm member or a portal contact: their own areas, not this frame. */
  elsewhere: boolean;
}

/** The frame is drawn for a signed-in taxpayer on a framed page of the web from the desktop width, as the firm's is. */
export function showsTaxpayerFrame(input: FrameInput): boolean {
  if (input.os !== 'web' || input.width < breakpoints.desktop) return false;
  if (!input.signedIn || input.elsewhere) return false;
  return framesPath(input.pathname);
}
